import { type Mark, markPlace } from "../board/marks";
import { readSpec } from "./board";
import { getDb } from "./db";
import { GameEvent } from "./events";
import { parseVivaNote } from "../vivanote";
import { Course, Lesson, readFile } from "./vault";

/* The Examiner's memory. VIVA VOCE tells the Examiner to point the student at a blind spot
   "before moving to the next Module". So what was written in earlier Viva Voce notes is carried into
   the next Viva and the next lessons. The notes in the vault are the source, so notes from Obsidian
   count too. The timing audits in older notes are the student's own word for it and are never read.

   Beside the blind spots go the faults: what the last Viva of each lesson marked red on the board (a missed
   KPI among them) and the answers that did not convince. They are for the Examiner alone, to test again.
   They never reach whoever writes the lessons: results decide what is examined, not how the course is taught. */

export type BlindSpot = { lesson: string; from: string; title: string; body: string };
export type ExaminerRecord = { open: BlindSpot[] };

const MAX_OPEN = 4;

/** Lessons whose blind spot a later Viva showed to be resolved. Sitting a lesson's own Viva again names a new one, which is open. */
export function resolvedLessons(events: GameEvent[]): Set<string> {
  const out = new Set<string>();
  for (const e of events) {
    if (e.type !== "viva") continue;
    if (Array.isArray(e.meta?.resolved)) for (const id of e.meta!.resolved as unknown[]) out.add(String(id));
    if (e.lesson) out.delete(e.lesson);
  }
  return out;
}

/** Something a Viva found wrong. `id` names it for as long as that Viva is the lesson's last. */
export type Fault = { id: string; lesson: string; from: string; title: string; text: string };

const MAX_FAULTS = 8;

/** What the last finished Viva of a lesson found wrong: its red marks, then the answers that did not convince. */
function faultsOf(lesson: Lesson, from: string): Fault[] {
  const r = getDb().prepare(`SELECT id, state FROM viva_sessions WHERE lesson = ? AND status = 'done' ORDER BY updated DESC, rowid DESC LIMIT 1`).get(lesson.id) as { id: string; state: string } | undefined;
  if (!r) return [];
  const s = JSON.parse(r.state) as { marks?: Mark[]; questions?: { title: string; text: string; turns: { ask: string; answer: string; feedback: string; mood: string }[] }[] };
  const sections = s.marks?.length ? readSpec(lesson)?.sections || [] : [];
  const out: Omit<Fault, "id">[] = [];
  for (const m of s.marks || []) {
    if (m.pen !== "red" || !m.text) continue;
    const sec = sections.find((x) => x.id === m.section);
    const title = `${sec?.title || "The board"}${m.where === "item" ? markPlace(m, sec) : ""}`;
    out.push({ lesson: lesson.id, from, title, text: `${m.where === "done" ? "Against its KPI: " : ""}${m.text}` });
  }
  for (const q of s.questions || []) {
    const last = q.turns[q.turns.length - 1];
    if (last?.mood === "unconvinced") out.push({ lesson: lesson.id, from, title: q.title, text: `Asked: ${last.ask}\nJudged: ${last.feedback}` });
  }
  return out.map((f, i) => ({ ...f, id: `${r.id.slice(0, 8)}-${i + 1}` }));
}

/** Faults no later Viva has shown to be put right, the latest `max` of them, oldest first. */
export function openFaults(course: Course, events: GameEvent[], max = MAX_FAULTS): Fault[] {
  const right = new Set(events.flatMap((e) => (e.type === "viva" && Array.isArray(e.meta?.putRight) ? (e.meta!.putRight as unknown[]).map(String) : [])));
  return course.modules
    .flatMap((m) => m.lessons.flatMap((l) => faultsOf(l, `Module ${m.numeral}, Lesson ${l.number}: ${l.title}`)))
    .filter((f) => !right.has(f.id))
    .slice(-max);
}

/** The faults as a block for the Examiner's prompt. Not for the lesson writer. */
export function faultsBlock(faults: Fault[]): string {
  return `<open_faults note="What your earlier Vivas in this course found wrong in this student's work and answers, and no later one has shown to be put right.">\n${faults.map((f) => `<fault id="${f.id}" from="${f.from}">\n**${f.title}**\n${f.text}\n</fault>`).join("\n")}\n</open_faults>`;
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
