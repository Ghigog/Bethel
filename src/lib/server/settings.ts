import { getDb } from "./db";
import { type Language, readLanguage } from "../language";
import { languageFrom } from "../i18n";

/* Bethel's own words on the server follow the setting. Read afresh each time: it is one small table. */
languageFrom(() => {
  try {
    return JSON.parse((getDb().prepare(`SELECT value FROM settings WHERE key = 'language'`).get() as { value: string } | undefined)?.value ?? `"en"`);
  } catch {
    return "en";
  }
});

export type Settings = {
  studyDays: number[]; // 0 = Sunday
  weeklyHours: number;
  /** When a study day's session starts, in minutes after midnight. Only shown on the Study calendar; the plan counts days, not hours of the day. */
  studyStart: number;
  provider: "cli" | "api";
  activeCourses: string[]; // course folder names, in rotation order; empty = all
  laidDown: string[]; // paused courses (folder names; the old name is kept so saved settings still load): kept whole, out of the plan, resumable
  name: string;
  /** Where the student lives, in their own words ("Nairobi, Kenya"), so courses fit their seasons, sky and climate. Empty = not said. */
  place: string;
  /** What Bethel teaches in from now on. What is already written keeps the language it was written in. */
  language: Language;
  onboarded: boolean;
};

const DEFAULTS: Settings = {
  studyDays: [1, 3, 6],
  weeklyHours: 4,
  studyStart: 16 * 60,
  provider: "api",
  activeCourses: [],
  laidDown: [],
  name: "Dylan",
  place: "",
  language: "en",
  onboarded: false,
};

/** A place as typed, on one line and safe to put inside a prompt block. */
export function cleanPlace(place: unknown): string {
  return typeof place === "string" ? place.replace(/[<>\s]+/g, " ").trim().slice(0, 80).trim() : "";
}

export function getSettings(): Settings {
  const rows = getDb().prepare(`SELECT key, value FROM settings WHERE key NOT LIKE 'secret:%'`).all() as {
    key: string;
    value: string;
  }[];
  const s: Record<string, unknown> = { ...DEFAULTS };
  for (const r of rows) {
    try {
      s[r.key] = JSON.parse(r.value);
    } catch {
      /* ignore */
    }
  }
  s.language = readLanguage(s.language);
  return s as Settings;
}

export function saveSettings(patch: Partial<Settings>) {
  const stmt = getDb().prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`);
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in DEFAULTS)) continue;
    stmt.run(k, JSON.stringify(v));
  }
}

export function getSecret(name: string): string | null {
  const r = getDb().prepare(`SELECT value FROM settings WHERE key = ?`).get(`secret:${name}`) as { value: string } | undefined;
  return r ? r.value : null;
}

export function setSecret(name: string, value: string | null) {
  if (value === null) getDb().prepare(`DELETE FROM settings WHERE key = ?`).run(`secret:${name}`);
  else
    getDb()
      .prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
      .run(`secret:${name}`, value);
}

/** The key saved in Settings wins; BETHEL_ANTHROPIC_API_KEY (or ANTHROPIC_API_KEY) is the fallback. */
export function apiKey(): string | null {
  return getSecret("anthropic_api_key") || process.env.BETHEL_ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY || null;
}

/** The Claude plan token (from `claude setup-token`) saved in Settings, which Claude Code signs in with. */
export function planToken(): string | null {
  return getSecret("claude_plan_token");
}

/** Where Claude calls go: an API key (default, works hosted) or the Claude Code CLI on this computer. */
export function provider(): "cli" | "api" {
  return getSettings().provider === "cli" ? "cli" : "api";
}
