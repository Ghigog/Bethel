import Anthropic from "@anthropic-ai/sdk";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { generateJSON, prompt } from "./claude";
import { getDb } from "./db";
import { allEvents, nowTs, record } from "./events";
import { examinerRecord, type Fault, faultsBlock, openFaults, recordBlock } from "./memory";
import { parseDoc } from "./frontmatter";
import { safeName, safeVaultPath } from "./paths";
import { CAPSTONE_NOTE, Course, getCourse, getLesson, isLastLesson, Lesson, Module, moduleFinished, readFile, updateLessonField, Verdict, writeFile } from "./vault";
import { countFor } from "./usage";
import { capstoneId, modulesComplete } from "./plan";
import { CLOSING_QUESTION, lessonReflections } from "./reflections";
import { boardToDo, clearMarks, labEvidence, type LabEvidence, readBoard, readMarks, readSpec, writeMarks } from "./board";
import { writeAhead } from "./ahead";
import { exampleLesson } from "./generate";
import { systemPrompt } from "./prompts";
import { professorBlock, professorOf } from "./professor";
import { shortName } from "../professor";
import { nestHeadings } from "../compose";
import { boardText } from "../board/extract";
import { cleanMarks, cleanTally, type Mark, markPlace, MARKS_SCHEMA, type Pen, TALLY_SCHEMA, type TallyRow } from "../board/marks";
import type { BoardSpec } from "../board/spec";
import { itemsSoFar } from "../viva/partial";
import { tr } from "../i18n";

/* The Examination Hall. A Viva Voce is a typed conversation:
   critique and questions first, then one answer at a time with inline feedback
   (and at most one follow-up per question), then the verdict, which follows the last answer by itself.
   The result is written to the vault in the same shape as the Obsidian notes. */

export type Mood = "impressed" | "satisfied" | "unconvinced";

export type VivaQuestion = {
  title: string;
  text: string;
  kind: "stress" | "probe";
  turns: { ask: string; answer: string; feedback: string; mood: Mood }[];
  followUp: string | null; // pending follow-up to answer
};

export type VivaState = {
  lessonId: string; // a lesson id, or "<course>/capstone" for a Capstone Defence
  kind?: "lesson" | "capstone";
  evidence: string;
  /** who examines: "Professor Crook". Absent in examinations from before the courses had professors */
  examiner?: string;
  /** the work was done on the lesson's board, and read from there */
  onBoard?: boolean;
  /** the Examiner's marks on that board, and one line on each section (lessons with a planned board only) */
  marks?: Mark[];
  tally?: TallyRow[];
  /** the student chose to hand the board in with work still to do */
  unfinished?: boolean;
  attachments: { name: string; rel: string; type: string }[];
  opening: string;
  precision: string;
  deviation: string;
  blindSpot: { title: string; body: string };
  questions: VivaQuestion[];
  current: number; // index into questions; == questions.length means every answer is in and the verdict is due
  verdict: Verdict | null;
  summary: string | null;
  closing: string | null;
  /** Open blind spots from earlier Vivas that the Examiner was shown at the start. */
  carried?: { lesson: string; from: string; title: string }[];
  /** Those of them this examination showed to be resolved. */
  resolved?: { lesson: string; from: string; title: string }[];
  /** Open faults from earlier Vivas that the Examiner was shown at the start, and those this examination showed to be put right. */
  faults?: Fault[];
  putRight?: Fault[];
  history: Anthropic.Beta.Messages.BetaMessageParam[];
};

export type VivaRow = { id: string; status: "open" | "done"; state: VivaState };

const MAX_FOLLOWUPS = 2;

const OPEN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["opening", "precision", "deviation", "questions", "probe", "blindSpotTitle", "blindSpot"],
  properties: {
    opening: { type: "string", description: "One or two short spoken sentences to open the exam, in the examiner's voice." },
    precision: { type: "string", description: "Markdown. Where the execution was technically sound." },
    deviation: { type: "string", description: "Markdown. Where the student diverged from the protocol; creative insight or fundamental error." },
    questions: {
      type: "array",
      description: "Exactly three stress-test questions, each to be answered in words here in the Viva, never by changing the board.",
      items: { type: "object", additionalProperties: false, required: ["title", "text"], properties: { title: { type: "string" }, text: { type: "string" } } },
    },
    probe: { type: "string", description: "The Socratic probe on the lesson's Practical Logic, to be answered in words here in the Viva, never by changing the board." },
    blindSpotTitle: { type: "string" },
    blindSpot: { type: "string", description: "Markdown. The blind spot and exactly what to review once the Viva is over. Any task in it is said to be for after the Viva." },
  },
};

/** What the opening asks for. Only a lesson with a board is asked to mark one, and marks it before anything else. */
function openSchema(marking: boolean): Record<string, unknown> {
  if (!marking) return OPEN_SCHEMA;
  return {
    ...OPEN_SCHEMA,
    required: ["marks", "tally", ...OPEN_SCHEMA.required],
    properties: {
      marks: MARKS_SCHEMA,
      tally: TALLY_SCHEMA,
      ...OPEN_SCHEMA.properties,
      opening: { type: "string", description: "Two to four spoken sentences, in the examiner's voice: what marking the board found, the good first, then what is wrong or missing." },
    },
  };
}

const GRADE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["feedback", "mood", "followUp"],
  properties: {
    feedback: { type: "string", description: "One to three sentences of inline examiner feedback on this answer. Never asks for a change to the board." },
    mood: { type: "string", enum: ["impressed", "satisfied", "unconvinced"] },
    followUp: { type: "string", description: "A short follow-up question if the answer is thin and a follow-up is allowed, to be answered in words here and never by changing the board; else an empty string." },
  },
};

const CLOSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["verdict", "summary", "closing", "resolved", "putRight"],
  properties: {
    resolved: {
      type: "array",
      description: "The lesson attribute of each open blind spot in your examiner_record that this examination showed the student has now resolved. Empty if none, or if there was no record.",
      items: { type: "string" },
    },
    putRight: {
      type: "array",
      description: "The id of each fault in your open_faults that the student's work or answers in this examination showed to be put right. A fault that was not tested stays open. Empty if none.",
      items: { type: "string" },
    },
    verdict: { type: "string", enum: ["Pass with Distinction", "Pass", "Re-examine"] },
    summary: { type: "string", description: "One or two sentences: the qualitative reason for the mark." },
    closing: { type: "string", description: "One short spoken line to end the exam, in character." },
  },
};

/** What is being examined: a lesson, or a course's Final Capstone. */
export type Subject = { kind: "lesson"; course: Course; module: Module; lesson: Lesson } | { kind: "capstone"; course: Course };

export function vivaSubject(id: string): Subject | null {
  const m = id.match(/^(.+)\/capstone$/);
  if (m) {
    const course = getCourse(m[1]);
    return course && course.capstone ? { kind: "capstone", course } : null;
  }
  const found = getLesson(id);
  return found ? { kind: "lesson", ...found } : null;
}

function system(course: Course) {
  return `${systemPrompt("viva")}\n\n${professorBlock(professorOf(course))}`;
}

function save(id: string, state: VivaState, status: "open" | "done") {
  const now = nowTs();
  getDb()
    .prepare(`INSERT INTO viva_sessions (id, lesson, state, status, created, updated) VALUES (?, ?, ?, ?, ?, ?)
              ON CONFLICT(id) DO UPDATE SET state = excluded.state, status = excluded.status, updated = excluded.updated`)
    .run(id, state.lessonId, JSON.stringify(state), status, now, now);
}

export function getViva(id: string): VivaRow | null {
  const r = getDb().prepare(`SELECT id, status, state FROM viva_sessions WHERE id = ?`).get(id) as { id: string; status: "open" | "done"; state: string } | undefined;
  return r ? { id: r.id, status: r.status, state: JSON.parse(r.state) } : null;
}

export function openVivaFor(lessonId: string): VivaRow | null {
  const r = getDb().prepare(`SELECT id FROM viva_sessions WHERE lesson = ? AND status = 'open' ORDER BY updated DESC LIMIT 1`).get(lessonId) as { id: string } | undefined;
  return r ? getViva(r.id) : null;
}

export function abandonViva(id: string) {
  const row = getViva(id);
  if (row?.status !== "open") return;
  getDb().prepare(`DELETE FROM viva_sessions WHERE id = ? AND status = 'open'`).run(id);
  // its marks go with it, unless another examination has marked the board since; the marks of the last examination
  // that was finished come back, since its verdict still stands
  const sub = vivaSubject(row.state.lessonId);
  if (sub?.kind !== "lesson" || readMarks(sub.lesson)?.viva !== id) return;
  const last = getDb().prepare(`SELECT id, state, updated FROM viva_sessions WHERE lesson = ? AND status = 'done' ORDER BY updated DESC, rowid DESC LIMIT 1`).get(row.state.lessonId) as { id: string; state: string; updated: string | number } | undefined;
  const was = last ? (JSON.parse(last.state) as VivaState) : null;
  if (last && was?.marks?.length) writeMarks(sub.lesson, { version: 1, viva: last.id, at: new Date(last.updated).toISOString(), verdict: was.verdict, marks: was.marks, tally: was.tally || [] });
  else clearMarks(sub.lesson);
}

/** What the student sees: never the hidden conversation history. */
export function publicState(row: VivaRow) {
  const { history: _h, faults: _f, ...rest } = row.state;
  return { id: row.id, status: row.status, ...rest };
}

function attachmentBlocks(atts: VivaState["attachments"]): Anthropic.Beta.Messages.BetaContentBlockParam[] {
  const out: Anthropic.Beta.Messages.BetaContentBlockParam[] = [];
  for (const a of atts) {
    const full = safeVaultPath(a.rel);
    if (!fs.existsSync(full)) continue;
    const data = fs.readFileSync(full);
    if (a.type === "application/pdf") out.push({ type: "document", title: a.name, source: { type: "base64", media_type: "application/pdf", data: data.toString("base64") } });
    else if (/^image\/(png|jpeg|gif|webp)$/.test(a.type))
      out.push({ type: "image", source: { type: "base64", media_type: a.type as "image/png" | "image/jpeg" | "image/gif" | "image/webp", data: data.toString("base64") } });
    else if (/^text\//.test(a.type) || /\.(md|txt)$/i.test(a.name)) out.push({ type: "document", title: a.name, source: { type: "text", media_type: "text/plain", data: data.toString("utf8") } });
  }
  return out;
}

/** Store evidence files next to the course, in the vault, so they export with it. */
export function saveEvidence(course: string, files: { name: string; type: string; data: Buffer }[]): VivaState["attachments"] {
  const dir = `07_Evidence/${safeName(course)}`;
  fs.mkdirSync(safeVaultPath(dir), { recursive: true });
  return files.map((f) => {
    const name = `${Date.now()}-${safeName(f.name)}`;
    fs.writeFileSync(safeVaultPath(`${dir}/${name}`), f.data);
    return { name: f.name, rel: `${dir}/${name}`, type: f.type };
  });
}

/** One examination of a lesson at a time. A page reloaded while the Examiner is still reading, a second tab or a "Try again"
 *  after a dropped connection gets the examination already open or on its way, never a second one. */
const starting = new Map<string, Promise<VivaRow>>();
/** `onMark` is told of each mark as the Examiner finishes writing it, before the rest of his opening exists. The marks kept
 *  in the end are the finished answer's: the same ones in the same order, unless he had to be asked a second time. */
export type StartOptions = { unfinished?: boolean; onMark?: (index: number, mark: Mark) => void };
export function startViva(lessonId: string, evidence: string, attachments: VivaState["attachments"], options: StartOptions = {}): Promise<VivaRow> {
  const open = openVivaFor(lessonId);
  if (open) return Promise.resolve(open);
  const going = starting.get(lessonId);
  if (going) return going;
  const p = countFor(lessonId, () => beginViva(lessonId, evidence, attachments, options)).finally(() => starting.delete(lessonId));
  starting.set(lessonId, p);
  return p;
}

/** Watches the opening as it is written and hands over each mark once it is whole. */
function live(plan: BoardSpec, onMark: NonNullable<StartOptions["onMark"]>) {
  let text = "";
  let told = 0;
  return {
    onPiece(piece: string) {
      text += piece;
      if (!piece.includes("}")) return;
      const marks = cleanMarks(itemsSoFar(text, "marks"), plan);
      for (; told < marks.length; told++) onMark(told, marks[told]);
    },
    again() {
      text = "";
      told = 0;
    },
  };
}

async function beginViva(lessonId: string, evidence: string, attachments: VivaState["attachments"], options: StartOptions): Promise<VivaRow> {
  const sub = vivaSubject(lessonId);
  if (!sub) throw new Error(tr("Lesson not found."));
  const { course } = sub;
  const cap = sub.kind === "capstone";
  if (cap && !modulesComplete(course)) throw new Error(tr("The Capstone opens when every module is finished."));
  // the professor who has taught the course examines it
  const by = professorOf(course);
  const ex = exampleLesson();
  // a Capstone Defence looks back over the whole course, so it is shown every open blind spot
  const memory = examinerRecord(course, allEvents(), cap ? 12 : undefined);
  const faults = openFaults(course, allEvents(), cap ? 16 : undefined);
  let subject: string;
  let begin: string;
  let lab: LabEvidence | null = null;
  let plan: BoardSpec | null = null; // the board's sections, when there is a board to mark
  let unfinished = false;
  if (cap) {
    const challenges = course.modules.map((m) => `<grand_challenge module="${m.numeral}" title="${m.title}">\n${m.challenge || "(none written)"}\n</grand_challenge>`).join("\n");
    subject = `<final_capstone course="${course.name}">\n${course.capstone}\n</final_capstone>\n${challenges}`;
    begin =
      "Begin the Viva Voce. This is the Capstone Defence, the final examination of the whole course: the student has finished every module and now defends the Final Capstone. " +
      "Judge the work against the Capstone as the syllabus defines it. Each stress-test question should make the student bring at least two modules together, and the Socratic probe should reach for the idea that runs through the course. " +
      "Write the critique, the three stress-test questions, the Socratic probe and the blind spot.";
  } else {
    const { lesson, module } = sub;
    const last = isLastLesson(module, lesson);
    subject =
      `<lesson course="${course.name}" module="${lesson.numeral}" number="${lesson.number}" estimate_hours="${lesson.hours}">\n${parseDoc(readFile(lesson.path)).body}\n</lesson>` +
      (last && module.challenge ? `\n<grand_challenge module="${module.numeral}" title="${module.title}">\n${module.challenge}\n</grand_challenge>` : "");
    // what the student wrote after each session is part of the evidence: someone is listening
    const said = lessonReflections(lesson);
    if (said.length)
      subject += `\n<student_reflections question="${CLOSING_QUESTION}" note="Written by the student after study sessions on this lesson. Part of the evidence of work: weigh the work against what they say they learned and where they say they fell short.">\n${said.map((r) => `- ${r.date}, ${r.after === "read" ? "after reading" : "after the exercise"}: ${r.text}`).join("\n")}\n</student_reflections>`;
    // the Lab board: what the student wrote, timed, pinned and drew there is the heart of the evidence
    const spec = lesson.board ? readSpec(lesson) : null;
    lab = lesson.board ? labEvidence(lesson) : null;
    // a board handed in without ever being touched is still a board to mark
    if (!lab && options.unfinished && spec && readBoard(lesson) === null) lab = { text: boardText(spec, {}), images: [] };
    if (lab) plan = spec;
    if (lab?.text)
      subject += `\n<lab_board note="The student did this lesson's Lab on a whiteboard inside the app. This is everything they put on it, section by section, read off the board by the app: their own words exactly, stopwatch times as recorded, pins with coordinates. A picture of the whole board follows, then its maps and drawings one by one and every photograph they added. Judge the Lab from this; an empty section is work not done. Work the lesson or exercise asks for that no section here has a place for was never put to the student: that is the board's fault, not theirs.">\n${lab.text}\n</lab_board>`;
    begin =
      (plan
        ? "Begin the Viva Voce: mark the student's board, with its tally, then write the opening, the critique, the three stress-test questions, the Socratic probe and the blind spot."
        : "Begin the Viva Voce: write the critique, the three stress-test questions, the Socratic probe and the blind spot.") +
      (last && module.challenge
        ? " This is the last lesson of the module, where its Grand Challenge is met. Judge the evidence against the grand_challenge from the syllabus as well as the lesson's own protocol: a pass here says the Challenge has been solved."
        : "");
    const missing = lesson.board && options.unfinished ? boardToDo(lesson) : [];
    if (missing.length) {
      unfinished = true;
      begin +=
        "\n\nThe student was told that this board is not finished and chose to hand it in as it is. What is missing, as the app counts it:\n" +
        missing.map((t) => `- ${t.id ? "Section " : ""}${t.title}: ${t.what.join(", ")}`).join("\n") +
        (plan ? "\nEvery section in this list must get its own red mark that says what is missing there." : "") +
        "\n\n";
    }
  }
  if (memory.open.length)
    begin += cap
      ? " Your examiner_record lists the blind spots you named during the course that are still open. Use your questions to find out which of them the Capstone work has put right."
      : " Your examiner_record lists blind spots you named earlier that are still open. Where this lesson's work touches one, use one of your questions to test whether the student has dealt with it. Do not re-examine earlier lessons otherwise.";
  if (faults.length)
    begin += cap
      ? " Your open_faults are what earlier Vivas found wrong and nothing has put right since. Where the Capstone rests on one of them, test it."
      : " Your open_faults are what earlier Vivas found wrong and nothing has put right since. Look for them in this work. Where this lesson leans on the same idea or skill, test the most serious one inside one of your questions, in this lesson's own terms and without repeating the old question; if you are already testing a blind spot, one question may do for both. If this work shows the same fault again, say so, make it the blindSpot, and set a review that deals with it for good.";
  const first: Anthropic.Beta.Messages.BetaContentBlockParam[] = [
    ...(ex?.viva ? [{ type: "text" as const, text: `<example_viva note="a finished Viva Voce from another lesson; match its rigour, not its content">\n${ex.viva}\n</example_viva>` }] : []),
    { type: "text", text: subject },
    ...(memory.open.length ? [{ type: "text" as const, text: recordBlock(memory) }] : []),
    ...(faults.length ? [{ type: "text" as const, text: faultsBlock(faults) }] : []),
    ...(lab?.images || []).flatMap((im) => [{ type: "text" as const, text: `${im.name}:` }, { type: "image" as const, source: { type: "base64" as const, media_type: im.type, data: im.data } }]),
    ...attachmentBlocks(attachments),
    { type: "text", text: `<evidence_of_work>\n${evidence || (lab ? "(The student wrote no summary; their work is on the Lab board above.)" : "(The student attached files instead of writing a summary.)")}\n</evidence_of_work>\n\n${begin}` },
  ];
  const r = await generateJSON<{ marks?: unknown; tally?: unknown; opening: string; precision: string; deviation: string; questions: { title: string; text: string }[]; probe: string; blindSpotTitle: string; blindSpot: string }>({
    step: "viva",
    system: system(course),
    content: first,
    schema: openSchema(!!plan),
    effort: "high",
    maxTokens: 24000,
    ...(plan && options.onMark ? live(plan, options.onMark) : {}),
  });
  const questions: VivaQuestion[] = [
    ...r.questions.slice(0, 3).map((q) => ({ title: q.title.replace(/[:.]\s*$/, ""), text: q.text, kind: "stress" as const, turns: [], followUp: null })),
    { title: "Socratic Probe (Practical Logic)", text: r.probe, kind: "probe", turns: [], followUp: null },
  ];
  const state: VivaState = {
    lessonId,
    kind: sub.kind,
    evidence,
    ...(by ? { examiner: shortName(by) } : {}),
    onBoard: !!lab,
    ...(plan ? { marks: cleanMarks(r.marks, plan), tally: cleanTally(r.tally, plan) } : {}),
    ...(unfinished ? { unfinished } : {}),
    attachments,
    opening: r.opening,
    precision: r.precision,
    deviation: r.deviation,
    blindSpot: { title: r.blindSpotTitle, body: r.blindSpot },
    questions,
    current: 0,
    verdict: null,
    summary: null,
    closing: null,
    carried: memory.open.map((b) => ({ lesson: b.lesson, from: b.from, title: b.title })),
    resolved: [],
    faults,
    putRight: [],
    history: [
      { role: "user", content: first },
      { role: "assistant", content: [{ type: "text", text: JSON.stringify(r) }] },
    ],
  };
  const id = crypto.randomUUID();
  save(id, state, "open");
  if (plan && sub.kind === "lesson") writeMarks(sub.lesson, { version: 1, viva: id, at: new Date().toISOString(), verdict: null, marks: state.marks!, tally: state.tally! });
  return { id, status: "open", state };
}

/** Grade one answer. The last one is followed by the verdict at once: `onGraded` is told in between, with the feedback on it.
 *  If the verdict fails the answers are kept, and calling this again, with no answer, asks for the verdict alone. */
export async function answerViva(id: string, answer = "", onGraded?: (row: VivaRow) => void): Promise<VivaRow> {
  const row = getViva(id);
  if (!row) throw new Error(tr("This Viva Voce has expired. Start it again."));
  if (row.status === "done") return row;
  const course = vivaSubject(row.state.lessonId)?.course;
  if (!course) throw new Error(tr("Lesson not found."));
  const s = row.state;
  if (s.current < s.questions.length) {
    const text = answer.trim();
    if (!text) throw new Error(tr("Type an answer first."));
    const q = s.questions[s.current];
    const ask = q.followUp || q.text;
    const followUpsSoFar = s.questions.reduce((a, x) => a + Math.max(0, x.turns.length - 1), 0);
    const allow = !q.followUp && q.turns.length === 0 && followUpsSoFar < MAX_FOLLOWUPS;
    const user = `Question ${s.current + 1}${q.followUp ? " (follow-up)" : ""}: ${ask}\n\nThe student's answer:\n${text}\n\nGrade this answer. ${allow ? "If it is thin or misses the mechanism, you may ask one short follow-up." : "No follow-up this time: leave followUp empty."}`;
    const g = await countFor(s.lessonId, () => generateJSON<{ feedback: string; mood: Mood; followUp: string }>({
      step: "viva",
      system: system(course),
      history: s.history,
      content: [{ type: "text", text: user }],
      schema: GRADE_SCHEMA,
      effort: "medium",
      maxTokens: 8000,
    }));
    s.history.push({ role: "user", content: [{ type: "text", text: user }] }, { role: "assistant", content: [{ type: "text", text: JSON.stringify(g) }] });
    q.turns.push({ ask, answer: text, feedback: g.feedback, mood: g.mood });
    q.followUp = allow && g.followUp.trim() ? g.followUp.trim() : null;
    if (!q.followUp) s.current++;
    save(id, s, "open");
    if (s.current < s.questions.length) return { id, status: "open", state: s };
    onGraded?.({ id, status: "open", state: s });
  }
  return conclude(id);
}

/** One verdict to an examination: a page reloaded while the Examiner is weighing it up gets the verdict on its way. */
const concluding = new Map<string, Promise<VivaRow>>();
function conclude(id: string): Promise<VivaRow> {
  const going = concluding.get(id);
  if (going) return going;
  const p = giveVerdict(id).finally(() => concluding.delete(id));
  concluding.set(id, p);
  return p;
}

async function giveVerdict(id: string): Promise<VivaRow> {
  const row = getViva(id);
  if (!row) throw new Error(tr("This Viva Voce has expired. Start it again."));
  if (row.status === "done") return row;
  const s = row.state;
  const course = vivaSubject(s.lessonId)?.course;
  if (!course) throw new Error(tr("Lesson not found."));
  const user = `That was the last answer. Now give the Final Verdict for the whole examination.${(s.carried || []).length ? " Say also which open blind spots from your examiner_record, if any, the student has now shown to be resolved." : ""}${(s.faults || []).length ? " Say too which of your open_faults, if any, this examination showed to be put right." : ""}`;
  const c = await countFor(s.lessonId, () => generateJSON<{ verdict: Verdict; summary: string; closing: string; resolved?: string[]; putRight?: string[] }>({
    step: "viva",
    system: system(course),
    history: s.history,
    content: [{ type: "text", text: user }],
    schema: CLOSE_SCHEMA,
    effort: "high",
    maxTokens: 8000,
  }));
  if (!getViva(id)) throw new Error(tr("This Viva Voce was started over.")); // while the verdict was being weighed
  s.history.push({ role: "user", content: [{ type: "text", text: user }] }, { role: "assistant", content: [{ type: "text", text: JSON.stringify(c) }] });
  s.verdict = c.verdict;
  s.summary = c.summary;
  s.closing = c.closing;
  // only blind spots the Examiner was actually shown can be resolved
  const named = new Set((c.resolved || []).map(String));
  s.resolved = (s.carried || []).filter((b) => named.has(b.lesson));
  const fixed = new Set((c.putRight || []).map(String));
  s.putRight = (s.faults || []).filter((f) => fixed.has(f.id));
  finishViva(id, s);
  save(id, s, "done");
  return { id, status: "done", state: s };
}

function indent(text: string, tabs: number): string {
  const pad = "\t".repeat(tabs);
  return text.trim().split(/\r?\n/).map((l, i) => (i === 0 ? l : l.trim() ? pad + "  " + l : "")).join("\n");
}

const PEN_SIGN: Record<Pen, string> = { green: "✓", red: "✗", blue: "·" };

/** The Examiner's marks as a section of the note, in board order, so that they outlast the board. Empty without marks. */
function marksMarkdown(s: VivaState, spec: BoardSpec | null): string {
  if (!s.marks?.length) return "";
  const at = (m: Mark) => (m.section ? parseInt(m.section.slice(1), 10) : Infinity); // remarks on the whole board come last
  const where = (m: Mark) => markPlace(m, spec?.sections.find((x) => x.id === m.section));
  const title = (m: Mark) => (m.section ? spec?.sections.find((x) => x.id === m.section)?.title || `Section ${at(m)}` : "The board");
  const lines = [...s.marks]
    .sort((a, b) => (at(a) === at(b) ? 0 : at(a) - at(b)))
    .map((m) => `- ${PEN_SIGN[m.pen]} **${title(m)}**${where(m)}${m.text ? `: ${m.text}` : ""}`);
  const tally = s.tally?.length ? `> [!abstract] What the board shows\n${s.tally.map((t) => `> - ${PEN_SIGN[t.pen]} **${t.title}:** ${t.finding}`).join("\n")}\n\n` : "";
  return `---\n\n# On the Board\n\n${tally}${lines.join("\n")}\n\n`;
}

/** Render the Viva Voce note in the vault's own shape (see 01_Templates/Viva Voce Template.md).
 *  `spec` is the board's plan, which names the sections the marks are on. */
export function vivaMarkdown(s: VivaState, spec: BoardSpec | null = null): string {
  const who = s.examiner || "Examiner";
  const qs = s.questions
    .map((q, i) => {
      const lines = [`${i + 1}. **${q.title}:** ${indent(q.text, 1)}`];
      q.turns.forEach((t, k) => {
        if (k === 0) {
          lines.push(`\t1. ${indent(nestHeadings(t.answer), 2)}`);
          lines.push(`\t\t- ==**${who}:** ${t.feedback.replace(/\s*\n\s*/g, " ")}==`);
        } else {
          lines.push(`\t2. **Follow-up:** ${indent(t.ask, 2)}`);
          lines.push(`\t\t1. ${indent(nestHeadings(t.answer), 3)}`);
          lines.push(`\t\t\t- ==**${who}:** ${t.feedback.replace(/\s*\n\s*/g, " ")}==`);
        }
      });
      return lines.join("\n");
    })
    .join("\n\n");
  const quote = (t: string) => t.trim().split(/\r?\n/).map((l) => `> ${l}`).join("\n");
  return `# Final Verdict

> [!quote] ${s.verdict}
> *${(s.summary || "").replace(/\s*\n\s*/g, " ")}*

---

# Academic Critique

### Precision

${s.precision.trim()}

### Deviation

${s.deviation.trim()}

${marksMarkdown(s, spec)}---

# Questions

> [!warning] Stress-Test Questions
> These questions are designed to force manipulation of variables in your mental model.

${qs}

---

# Blind Spot

> [!tip] Review Before Moving On
> **${s.blindSpot.title}**

${s.blindSpot.body.trim()}
${(s.resolved || []).length ? `\n---\n\n# Earlier Blind Spots\n\n> [!success] Resolved in this examination\n${s.resolved!.map((b) => `> - **${b.title}** (${b.from})`).join("\n")}\n` : ""}${(s.putRight || []).length ? `\n---\n\n# Earlier Faults\n\n> [!success] Put right in this examination\n${s.putRight!.map((f) => `> - **${f.title}** (${f.from})`).join("\n")}\n` : ""}
---

> [!abstract]- Evidence of Work
${quote(s.evidence || (s.onBoard ? "The exercise, on its board beside the lesson." : "(attached files)"))}${s.attachments.length ? `\n>\n${s.attachments.map((a) => `> - ${a.name}`).join("\n")}` : ""}
`;
}

/** Write a note, keeping any earlier attempt beside it instead of overwriting it. */
function writeNote(dir: string, base: string, md: string) {
  const rel = `${dir}/${base}.md`;
  try {
    const prev = readFile(rel);
    let n = 1;
    while (fs.existsSync(safeVaultPath(`${dir}/${base} (attempt ${n}).md`))) n++;
    writeFile(`${dir}/${base} (attempt ${n}).md`, prev);
  } catch {
    /* first attempt */
  }
  writeFile(rel, md);
}

/** Write the note and check the lesson off on a pass. Rank and seals follow from the recorded verdict. */
function finishViva(id: string, s: VivaState) {
  const sub = vivaSubject(s.lessonId);
  if (!sub) return;
  const meta = { verdict: s.verdict, ...((s.resolved || []).length ? { resolved: s.resolved!.map((b) => b.lesson) } : {}), ...((s.putRight || []).length ? { putRight: s.putRight!.map((f) => f.id) } : {}) };
  if (sub.kind === "capstone") {
    // the Capstone Defence: the course is complete only when this is passed
    writeNote(sub.course.dir, CAPSTONE_NOTE.replace(/\.md$/, ""), vivaMarkdown(s));
    record("capstone", { course: sub.course.name, lesson: s.lessonId, meta });
    return;
  }
  const { lesson, course, module } = sub;
  writeNote(path.posix.dirname(lesson.path), `Lesson ${lesson.number} - Viva Voce`, vivaMarkdown(s, readSpec(lesson)));
  const marks = readMarks(lesson);
  if (marks?.viva === id) writeMarks(lesson, { ...marks, verdict: s.verdict });
  record("viva", { course: course.name, lesson: lesson.id, meta });
  if (s.verdict === "Re-examine") return;
  updateLessonField(lesson, "completed", true);
  const fresh = getCourse(course.slug)!;
  const mod = fresh.modules.find((m) => m.number === module.number)!;
  // one more lesson passed: write the next one of the outline, to stay ahead of the student
  writeAhead(course.slug, module.number);
  if (moduleFinished(mod)) {
    record("module", { course: course.name, meta: { module: mod.number } });
    if (modulesComplete(fresh)) {
      record("course", { course: course.name });
      // a syllabus that defines no Capstone has nothing left to defend: the last module completes it
      if (!fresh.capstone) record("capstone", { course: course.name, lesson: capstoneId(fresh.slug), meta: { verdict: s.verdict, noCapstone: true } });
    }
  }
}
