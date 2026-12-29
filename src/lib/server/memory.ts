import { GameEvent } from "./events";
import { parseVivaNote } from "../vivanote";
import { Course, readFile } from "./vault";

/* The Examiner's memory. VIVA VOCE tells the Examiner to point the student at a blind spot
   "before moving to the next Module" and to use the timing audit "to adjust the timing for the
   next Module". So what was written in earlier Viva Voce notes is carried into the next Viva
   and the next unlock. The notes in the vault are the source, so notes from Obsidian count too. */

export type BlindSpot = { lesson: string; from: string; title: string; body: string };
export type TimingAudit = { lesson: string; from: string; hours: number; note: string };
export type ExaminerRecord = { open: BlindSpot[]; timing: TimingAudit[]; pace: number | null };

const MAX_OPEN = 4;
const MAX_TIMING = 4;

export function resolvedLessons(events: GameEvent[]): Set<string> {
  const out = new Set<string>();
  for (const e of events) {
    if (e.type !== "viva" || !Array.isArray(e.meta?.resolved)) continue;
    for (const id of e.meta!.resolved as unknown[]) out.add(String(id));
  }
  return out;
}

/** The student's real time against the estimates in this course: the median of the last few audits. */
export function pace(events: GameEvent[], course: string): number | null {
  const r = events
    .filter((e) => e.type === "viva" && e.course === course && typeof e.meta?.timeRatio === "number" && (e.meta.timeRatio as number) > 0)
    .map((e) => Math.min(3, Math.max(0.4, e.meta!.timeRatio as number)))
    .slice(-5)
    .sort((a, b) => a - b);
  if (!r.length) return null;
  const mid = Math.floor(r.length / 2);
  return +(r.length % 2 ? r[mid] : (r[mid - 1] + r[mid]) / 2).toFixed(2);
}

export function examinerRecord(course: Course, events: GameEvent[], maxOpen = MAX_OPEN): ExaminerRecord {
  const resolved = resolvedLessons(events);
  const open: BlindSpot[] = [];
  const timing: TimingAudit[] = [];
  for (const m of course.modules) {
    for (const l of m.lessons) {
      if (!l.vivaPath) continue;
      let note;
      try {
        note = parseVivaNote(readFile(l.vivaPath));
      } catch {
        continue;
      }
      const from = `Module ${m.numeral}, Lesson ${l.number}: ${l.title}`;
      if (note.blindBody && !resolved.has(l.id)) open.push({ lesson: l.id, from, title: note.blindTitle || "Blind spot", body: note.blindBody });
      if (note.timingNote) timing.push({ lesson: l.id, from, hours: l.hours, note: note.timingNote });
    }
  }
  return { open: open.slice(-maxOpen), timing: timing.slice(-MAX_TIMING), pace: pace(events, course.name) };
}

export function recordIsEmpty(r: ExaminerRecord): boolean {
  return !r.open.length && !r.timing.length && r.pace === null;
}

function paceLine(p: number | null): string {
  if (p === null) return "";
  if (p > 1.1) return `Real pace: the work has taken about ${p} times the estimates.`;
  if (p < 0.9) return `Real pace: the work has taken about ${p} times the estimates (faster than planned).`;
  return "Real pace: close to the estimates.";
}

/** The record as a block for a prompt. */
export function recordBlock(r: ExaminerRecord): string {
  const parts: string[] = [];
  if (r.open.length)
    parts.push("Open blind spots:\n" + r.open.map((b) => `<blind_spot lesson="${b.lesson}" from="${b.from}">\n**${b.title}**\n${b.body}\n</blind_spot>`).join("\n"));
  if (r.timing.length) parts.push("Timing audits:\n" + r.timing.map((t) => `- ${t.from} (estimate ${t.hours} h): ${t.note}`).join("\n"));
  const p = paceLine(r.pace);
  if (p) parts.push(p);
  return `<examiner_record note="From the Examiner's own Viva Voce notes on this student, earlier in this course.">\n${parts.join("\n\n")}\n</examiner_record>`;
}
