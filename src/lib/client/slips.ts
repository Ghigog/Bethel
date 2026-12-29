"use client";
import { SLIPS_MAX, withoutSecrets, type Slip } from "../report";

/* What has gone wrong lately in this tab, so that a report can carry it. Kept for the session, because the first thing
   anyone does after an error is reload. It stays in the browser unless a report is sent. */

const KEY = "bethel:slips";
const RECENT_MS = 30 * 60 * 1000;

function read(): Slip[] {
  try {
    const all = JSON.parse(sessionStorage.getItem(KEY) || "[]") as Slip[];
    return Array.isArray(all) ? all : [];
  } catch {
    return [];
  }
}

/** Remember an error. Never throws. */
export function noteSlip(e: unknown, from: string) {
  const err = e as { name?: string; message?: string } | null;
  if (err?.name === "AbortError") return; // stopped on purpose
  const text = withoutSecrets(String(err?.message || e || "").trim()).slice(0, 600);
  // (the browser's own grumble about a slow layout, which no one sees and nothing comes of)
  if (!text || text.startsWith("ResizeObserver loop")) return;
  try {
    const all = read();
    const last = all.at(-1);
    if (last?.text === text && last.from === from) all.pop(); // the same again: only its latest time matters
    all.push({ at: new Date().toISOString(), text, from });
    sessionStorage.setItem(KEY, JSON.stringify(all.slice(-SLIPS_MAX)));
  } catch {
    /* storage is full or refused */
  }
}

/** What went wrong in the last half hour, with any error message still showing on the page, latest last. */
export function recentSlips(): Slip[] {
  const kept = read().filter((s) => Date.now() - Date.parse(s.at) < RECENT_MS);
  const showing = [...document.querySelectorAll<HTMLElement>(".note.err")]
    .filter((n) => n.getClientRects().length)
    .map((n) => withoutSecrets((n.textContent || "").trim()).slice(0, 600))
    .filter((t) => t && !kept.some((s) => t.includes(s.text)))
    .map((text) => ({ at: new Date().toISOString(), text, from: "on screen" }));
  return [...kept, ...showing].slice(-SLIPS_MAX);
}

/** Listen for errors nothing caught. */
export function watchSlips(): () => void {
  const error = (e: ErrorEvent) => noteSlip(e.error || e.message, window.location.pathname);
  const refused = (e: PromiseRejectionEvent) => noteSlip(e.reason, window.location.pathname);
  window.addEventListener("error", error);
  window.addEventListener("unhandledrejection", refused);
  return () => {
    window.removeEventListener("error", error);
    window.removeEventListener("unhandledrejection", refused);
  };
}
