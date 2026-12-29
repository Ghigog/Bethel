import { GameEvent } from "./events";
import { parseVivaNote } from "../vivanote";
import { Course, fileExists, readFile } from "./vault";

/* The Examiner's memory. VIVA VOCE tells the Examiner to point the student at a blind spot
   "before moving to the next Module" and to use the timing audit "to adjust the timing for the
   next Module". So what was written in earlier Viva Voce notes is carried into the next Viva
   and the next unlock. The Viva's last question also asks how the lesson went and what the student
   thinks of the course: that answer, in their own words, goes to whoever writes the lessons that
   come after it, in the same module too. The notes in the vault are the source, so notes from Obsidian count too. */

export type BlindSpot = { lesson: string; from: string; title: string; body: string };
export type TimingAudit = { lesson: string; from: string; hours: number; note: string };
export type Feedback = { from: string; text: string };
export type ExaminerRecord = { open: BlindSpot[]; timing: TimingAudit[]; pace: number | null; /** the student's own answers to the last question of each Viva, oldest first */ feedback: Feedback[] };

const MAX_OPEN = 4;
const MAX_TIMING = 4;
const MAX_FEEDBACK = 8; // a wish such as "shorter readings" should outlast a few lessons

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

/** What the student answered to the last question in earlier attempts at the same Viva, oldest first. */
function earlierAnswers(vivaPath: string): (string | null)[] {
  const out: (string | null)[] = [];
  const at = (n: number) => vivaPath.replace(/\.md$/, ` (attempt ${n}).md`);
  for (let n = 1; fileExists(at(n)); n++) {
    try {
      out.push(parseVivaNote(readFile(at(n))).timingAnswer);
    } catch {
      /* a note that can't be read says nothing */
    }
  }
  return out;
}

export function examinerRecord(course: Course, events: GameEvent[], maxOpen = MAX_OPEN): ExaminerRecord {
  const resolved = resolvedLessons(events);
  const open: BlindSpot[] = [];
  const timing: TimingAudit[] = [];
  const feedback: Feedback[] = [];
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
      // a lesson examined twice has the first answer in the note kept from that attempt
      for (const text of [...earlierAnswers(l.vivaPath), note.timingAnswer]) if (text) feedback.push({ from, text });
      if (note.blindBody && !resolved.has(l.id)) open.push({ lesson: l.id, from, title: note.blindTitle || "Blind spot", body: note.blindBody });
      if (note.timingNote) timing.push({ lesson: l.id, from, hours: l.hours, note: note.timingNote });
    }
  }
  return { open: open.slice(-maxOpen), timing: timing.slice(-MAX_TIMING), pace: pace(events, course.name), feedback: feedback.slice(-MAX_FEEDBACK) };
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

/** The student's feedback on the course as a block for whoever writes the next lesson or exercise. Empty without any. */
export function feedbackBlock(r: ExaminerRecord): string {
  if (!r.feedback.length) return "";
  return `<student_feedback note="The student's own answers to the last question of each Viva Voce in this course, oldest first: how long the lesson took, whether the tools or the theory held them up, and what they think of the course.">\n${r.feedback.map((f) => `<answer from="${f.from}">\n${f.text}\n</answer>`).join("\n")}\n</student_feedback>`;
}

/** What the writer is to do with it. */
export const USE_FEEDBACK =
  " The student_feedback holds what this student said about the course after earlier lessons. Let it shape what you write now: " +
  "where the tools held them up, choose simpler or more familiar ones and explain their use; where the theory did, take the hard idea in smaller steps with a plainer example; " +
  "where a lesson ran well over its hours, ask for less work rather than hurried work; and follow any other wish about how the course is written. Where two answers disagree, the later one counts. " +
  "It changes how the course is taught, never what it covers: keep to the syllabus and do not lower the standard the work must meet. Do not mention the feedback in what you write.";
