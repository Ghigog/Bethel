import { addDays, parseYmd, weekday } from "./dates";
import { msg, tr } from "./i18n";

/* Pure game rules, shared by server and tests. */

/** Examined work: the only thing a rank is earned by. */
export type Work = { vivas: number; modules: number; capstones: number };

export type RankDef = { name: string; need: Partial<Work>; hint: string };

/** The slow ladder. Each rung is reached by work defended before the Examiner, never by time or taps. */
export const RANKS: RankDef[] = [
  { name: msg("Novice"), need: {}, hint: msg("Where everyone begins.") },
  { name: msg("Student"), need: { vivas: 1 }, hint: msg("Pass your first Viva Voce.") },
  { name: msg("Scholar"), need: { modules: 1 }, hint: msg("Finish a module.") },
  { name: msg("Adept"), need: { modules: 3 }, hint: msg("Finish three modules.") },
  { name: msg("Lecturer"), need: { modules: 6 }, hint: msg("Finish six modules.") },
  { name: msg("Professor"), need: { capstones: 1 }, hint: msg("Defend a Capstone.") },
  { name: msg("Magister"), need: { capstones: 2 }, hint: msg("Defend two Capstones.") },
];

/** A rank as it is shown: the Professor of the ladder is not the professor of a course. */
export const rankName = (name: string) => (name === "Professor" ? tr("Professor~rank") : tr(name));

const WORK_LABEL: Record<keyof Work, [string, string]> = { vivas: [msg("Viva passed"), msg("Vivas passed")], modules: [msg("module finished"), msg("modules finished")], capstones: [msg("Capstone defended"), msg("Capstones defended")] };

function meets(w: Work, need: Partial<Work>): boolean {
  return (Object.keys(need) as (keyof Work)[]).every((k) => w[k] >= (need[k] || 0));
}

/** The rank your examined work has earned, and what the next rung asks for. */
export function rankFor(w: Work) {
  let index = 0;
  while (index + 1 < RANKS.length && meets(w, RANKS[index + 1].need)) index++;
  const nextDef = RANKS[index + 1] || null;
  let next: { name: string; hint: string; have: number; need: number; label: string; pct: number } | null = null;
  if (nextDef) {
    const k = (Object.keys(nextDef.need) as (keyof Work)[])[0];
    const need = nextDef.need[k] || 1;
    const have = Math.min(w[k], need);
    next = { name: nextDef.name, hint: nextDef.hint, have, need, label: WORK_LABEL[k][need === 1 ? 0 : 1], pct: Math.round((have / need) * 100) };
  }
  return { index, rank: RANKS[index].name, next };
}

/** Monday-based week key, so each week grants one free skipped day. */
function weekKey(d: string): string {
  const wd = (weekday(d) + 6) % 7;
  return addDays(d, -wd);
}

/**
 * Study streak with shields: one missed day per week is forgiven automatically.
 * Today not studied yet does not break anything.
 */
export function streak(activeDays: Set<string>, today: string): { days: number; shieldsUsed: number; alive: boolean } {
  let d = activeDays.has(today) ? today : addDays(today, -1);
  let days = 0;
  let shieldsUsed = 0;
  let pending = 0;
  const usedWeeks = new Set<string>();
  for (let i = 0; i < 1000; i++) {
    if (activeDays.has(d)) {
      days++;
      shieldsUsed += pending;
      pending = 0;
    } else {
      const wk = weekKey(d);
      if (usedWeeks.has(wk)) break;
      usedWeeks.add(wk);
      pending++;
    }
    d = addDays(d, -1);
  }
  return { days, shieldsUsed, alive: days > 0 };
}

/** Weeks in a row without your hours after which a rank lapses. */
export const LAPSE_AFTER_WEEKS = 2;

/**
 * Standing: have the hours been kept? A week is kept when you studied on all but one of your
 * study days (the same forgiven day as the streak). Two unkept weeks in a row and the rank
 * lapses; one kept week, the current one included, restores it. Nothing earned is ever removed.
 */
export function standing(activeDays: Set<string>, today: string, studyDays: number[]): { lapsed: boolean; unkeptWeeks: number; keptRun: number; bestKeptRun: number; need: number } {
  const need = Math.max(1, new Set(studyDays).size - 1);
  const sorted = [...activeDays].sort();
  if (!sorted.length) return { lapsed: false, unkeptWeeks: 0, keptRun: 0, bestKeptRun: 0, need };
  const perWeek = new Map<string, number>();
  for (const d of sorted) perWeek.set(weekKey(d), (perWeek.get(weekKey(d)) || 0) + 1);
  const first = weekKey(sorted[0]);
  const current = weekKey(today);
  let lapsed = false;
  let unkept = 0;
  let run = 0;
  let best = 0;
  for (let wk = first, i = 0; wk <= current && i < 2000; wk = addDays(wk, 7), i++) {
    const n = perWeek.get(wk) || 0;
    // the week you began in counts as kept: you cannot owe hours from before you arrived
    const kept = wk === first ? n > 0 : n >= need;
    if (kept) {
      lapsed = false;
      unkept = 0;
      run++;
      best = Math.max(best, run);
    } else if (wk !== current) {
      // the current week is still open: it can restore a rank, but it cannot count against you yet
      unkept++;
      run = 0;
      if (unkept >= LAPSE_AFTER_WEEKS) lapsed = true;
    }
  }
  return { lapsed, unkeptWeeks: unkept, keptRun: run, bestKeptRun: best, need };
}

export type Stamp = { date: string; letter: string; state: "ink" | "gold" | "rest" | "empty" | "today" | "todayDone" };

export function weekStamps(activeDays: Set<string>, goldDays: Set<string>, today: string, studyDays: number[]): Stamp[] {
  const letters = ["S", "M", "T", "W", "T", "F", "S"];
  const out: Stamp[] = [];
  for (let i = 6; i >= 0; i--) {
    const date = addDays(today, -i);
    const wd = parseYmd(date).getDay();
    let state: Stamp["state"];
    if (date === today) state = goldDays.has(date) ? "gold" : activeDays.has(date) ? "todayDone" : "today";
    else if (goldDays.has(date)) state = "gold";
    else if (activeDays.has(date)) state = "ink";
    else state = studyDays.includes(wd) ? "empty" : "rest";
    out.push({ date, letter: letters[wd], state });
  }
  return out;
}

export type SealDef = { id: string; name: string; hint: string; glyph: string };

/* Seals name virtues and examined work. None is given for starting something or for a tap. */
export const SEALS: SealDef[] = [
  { id: "first-lesson", name: msg("First Lesson"), hint: msg("Pass your first Viva Voce."), glyph: "I" },
  { id: "first-distinction", name: msg("First Distinction"), hint: msg("Earn a Pass with Distinction."), glyph: "★" },
  { id: "perseverance", name: msg("Perseverance"), hint: msg("Pass a Viva Voce after a Re-examine."), glyph: "↟" },
  { id: "conversion", name: msg("Conversion"), hint: msg("Resolve an earlier blind spot in a later Viva Voce."), glyph: "⟲" },
  { id: "module", name: msg("Module Master"), hint: msg("Finish a module, its Grand Challenge included."), glyph: "M" },
  { id: "streak-7", name: msg("Week of Study"), hint: msg("Keep a 7 day streak."), glyph: "7" },
  { id: "stability", name: msg("Stability"), hint: msg("Keep your hours four weeks in a row."), glyph: "▣" },
  { id: "mornings", name: msg("Early Riser"), hint: msg("Study before 9 am on five days."), glyph: "☀" },
  { id: "return", name: msg("Welcome Back"), hint: msg("Come back after a break and study."), glyph: "↺" },
  { id: "course", name: msg("Graduate"), hint: msg("Defend a course's Capstone."), glyph: "◎" },
];

/** Days away after which the app greets you as returning . */
export const RETURN_AFTER_DAYS = 3;
