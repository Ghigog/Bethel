import { GameEvent } from "./events";
import { parseVivaNote } from "../vivanote";
import { Course, readFile } from "./vault";

/* The Examiner's memory. VIVA VOCE tells the Examiner to point the student at a blind spot
   "before moving to the next Module". So what was written in earlier Viva Voce notes is carried into
   the next Viva and the next lessons. The notes in the vault are the source, so notes from Obsidian
   count too. The timing audits in older notes are the student's own word for it and are never read. */

export type BlindSpot = { lesson: string; from: string; title: string; body: string };
export type ExaminerRecord = { open: BlindSpot[] };

const MAX_OPEN = 4;

export function resolvedLessons(events: GameEvent[]): Set<string> {
  const out = new Set<string>();
  for (const e of events) {
    if (e.type !== "viva" || !Array.isArray(e.meta?.resolved)) continue;
    for (const id of e.meta!.resolved as unknown[]) out.add(String(id));
  }
  return out;
}

export function examinerRecord(course: Course, events: GameEvent[], maxOpen = MAX_OPEN): ExaminerRecord {
  const resolved = resolvedLessons(events);
  const open: BlindSpot[] = [];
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
    }
  }
  return { open: open.slice(-maxOpen) };
}

/** The record as a block for a prompt. */
export function recordBlock(r: ExaminerRecord): string {
  const spots = r.open.map((b) => `<blind_spot lesson="${b.lesson}" from="${b.from}">\n**${b.title}**\n${b.body}\n</blind_spot>`).join("\n");
  return `<examiner_record note="From the Examiner's own Viva Voce notes on this student, earlier in this course.">\nOpen blind spots:\n${spots}\n</examiner_record>`;
}
