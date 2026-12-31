import fs from "node:fs";
import path from "node:path";
import { dataDir } from "./paths";
import { friendlyError, NoKeyError } from "./claude";
import { tr } from "../i18n";

/**
 * Long Claude work (unlocking a module, drafting a course) that keeps running on the server once started,
 * whether or not anyone is watching. Pages read a job's state; the browser can attach to
 * its live events and detach again without stopping it.
 */
export type JobState = {
  key: string;
  status: "running" | "done" | "error" | "interrupted";
  started: string;
  ended?: string;
  stage: { label: string; step: number; steps: number };
  model?: string; // the model at work, such as "Opus 5.6"
  chars: number;
  stageChars: number; // chars when the current stage began, so the bar can creep within a stage
  result?: Record<string, unknown>;
  text?: string; // what a job that streams its writing has written so far; kept in memory only
  error?: string;
  nokey?: boolean;
};

type Live = { state: JobState; listeners: Set<(e: Record<string, unknown>) => void> };

// survives Next's module reloads in dev; one process serves the app in production
const g = globalThis as unknown as { __bethelJobs?: Map<string, Live> };
const live = (g.__bethelJobs ??= new Map());

/** How long a finished job's outcome stays on show (so "it's done" or "it failed" is seen on return). */
const KEEP_MS = 6 * 60 * 60 * 1000;

function file() {
  return path.join(dataDir(), "jobs.json");
}

function readSaved(): Record<string, JobState> {
  try {
    return JSON.parse(fs.readFileSync(file(), "utf8"));
  } catch {
    return {};
  }
}

function save(state: JobState) {
  const all = readSaved();
  all[state.key] = { ...state, text: undefined };
  const now = Date.now();
  for (const [k, s] of Object.entries(all)) if (s.ended && now - Date.parse(s.ended) > KEEP_MS) delete all[k];
  try {
    fs.writeFileSync(file(), JSON.stringify(all, null, 2));
  } catch {
    /* outcome still lives in memory */
  }
}

/** The job's state, or null if there's none worth showing. A "running" job left over from before a restart reads as interrupted. */
export function getJob(key: string): JobState | null {
  const l = live.get(key);
  if (l) return l.state;
  const s = readSaved()[key];
  if (!s) return null;
  if (s.status === "running") return { ...s, status: "interrupted", error: tr("The server restarted while this was being written, so it stopped part way. Start it again.") };
  if (s.ended && Date.now() - Date.parse(s.ended) > KEEP_MS) return null;
  return s;
}

/** Forget a finished job (once its outcome has been seen, or before starting again). */
export function clearJob(key: string) {
  const l = live.get(key);
  if (l?.state.status === "running") return;
  live.delete(key);
  const all = readSaved();
  if (all[key]) {
    delete all[key];
    try {
      fs.writeFileSync(file(), JSON.stringify(all, null, 2));
    } catch {}
  }
}

/** Start a job unless one with this key is already running. Returns its state either way. */
export function startJob(key: string, work: (send: (e: Record<string, unknown>) => void) => Promise<Record<string, unknown> | void>): JobState {
  const existing = live.get(key);
  if (existing?.state.status === "running") return existing.state;
  const state: JobState = { key, status: "running", started: new Date().toISOString(), stage: { label: tr("Starting"), step: 0, steps: 1 }, chars: 0, stageChars: 0 };
  const job: Live = { state, listeners: new Set() };
  live.set(key, job);
  save(state);
  const emit = (e: Record<string, unknown>) => {
    for (const fn of job.listeners) {
      try {
        fn(e);
      } catch {}
    }
  };
  const send = (e: Record<string, unknown>) => {
    if (e.type === "text") state.text = (state.text || "") + String(e.text);
    if (e.type === "progress") state.chars = Number(e.chars) || 0;
    if ((e.type === "stage" || e.type === "model") && e.model) state.model = String(e.model);
    if (e.type === "stage") {
      state.stage = { label: String(e.label), step: Number(e.step) || 0, steps: Number(e.steps) || 1 };
      state.stageChars = state.chars;
      save(state);
    }
    emit(e);
  };
  void (async () => {
    try {
      const result = (await work(send)) || {};
      state.status = "done";
      state.result = result;
    } catch (e) {
      state.status = "error";
      state.nokey = e instanceof NoKeyError;
      state.error = state.nokey ? tr("Claude is not set up yet. Add your API key in Settings.") : friendlyError(e);
    }
    state.ended = new Date().toISOString();
    delete state.text;
    save(state);
    emit(state.status === "done" ? { type: "done", ...state.result } : { type: "error", message: state.error, nokey: state.nokey });
    job.listeners.clear();
  })();
  return state;
}

/** Stream a job's events as NDJSON: a snapshot first, then live events until it ends. Closing the stream leaves the job running. */
export function watchJob(key: string): Response {
  const enc = new TextEncoder();
  let off = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const write = (e: Record<string, unknown>) => {
        try {
          controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
        } catch {}
      };
      const close = () => {
        off();
        try {
          controller.close();
        } catch {}
      };
      const s = getJob(key);
      if (!s) {
        write({ type: "error", message: tr("Nothing is being written right now.") });
        return close();
      }
      write({ type: "snapshot", ...s });
      if (s.status === "done") {
        write({ type: "done", ...s.result });
        return close();
      }
      if (s.status !== "running") {
        write({ type: "error", message: s.error, nokey: s.nokey });
        return close();
      }
      const job = live.get(key)!;
      const beat = setInterval(() => write({ type: "tick" }), 8000);
      const fn = (e: Record<string, unknown>) => {
        write(e);
        if (e.type === "done" || e.type === "error") close();
      };
      job.listeners.add(fn);
      off = () => {
        clearInterval(beat);
        job.listeners.delete(fn);
      };
    },
    cancel() {
      off(); // the browser left; the work carries on
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}

export const unlockKey = (slug: string, module: number) => `unlock:${slug}:${module}`;

export const professorKey = (slug: string) => `professor:${slug}`;
export const aheadKey = (slug: string, module: number) => `ahead:${slug}:${module}`;

/** Every unlock still running, for showing "being written" across the app. */
export function runningUnlocks(): { slug: string; module: number; label: string }[] {
  return [...live.values()]
    .filter((l) => l.state.status === "running" && l.state.key.startsWith("unlock:"))
    .map((l) => {
      const [, slug, n] = l.state.key.split(":");
      return { slug, module: Number(n), label: l.state.stage.label };
    });
}
