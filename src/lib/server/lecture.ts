import fs from "node:fs";
import path from "node:path";
import { generateJSON } from "./claude";
import { parseDoc } from "./frontmatter";
import { safeVaultPath } from "./paths";
import { lecturePrompt } from "./prompts";
import { type Course, getCourse, type Lesson, readFile } from "./vault";
import { lessonPages, splitExercises } from "../markdown";
import { type Lecture, LECTURE_SCHEMA, normaliseLecture, plainLesson, sentences, tokens } from "../lecture/lecture";
import { review } from "../lecture/review";
import type { Professor } from "../professor";
import { type Language, readLanguage } from "../language";
import { countFor } from "./usage";
import { meetProfessor, professorBlock, professorOf } from "./professor";
import { tr } from "../i18n";

/* The lecture that opens a lesson: the professor at the whiteboard. Kept beside the lesson as "Lesson N - Title.lecture.json".
   The voice is made in the student's browser, so the server holds only what is said and drawn. */

const pathOf = (lessonPath: string) => safeVaultPath(lessonPath.replace(/\.md$/i, "") + ".lecture.json");

/** The parts of a lesson a lecture is given from, as plain sentences. Empty when there is too little to teach from. */
export function lectureSections(body: string): { title: string; text: string }[] {
  const { pages } = lessonPages(splitExercises(body).main, { onBoard: true });
  const main = pages.filter((p) => /theoretical anchor|practical logic/i.test(p.title));
  const out = (main.length ? main : pages.filter((p) => !/scholar|synaptic|friction/i.test(p.title))).map((p) => ({ title: p.title, text: plainLesson(p.md) })).filter((s) => s.text);
  return out.reduce((n, s) => n + tokens(s.text).length, 0) >= 150 ? out : [];
}

export function readLecture(lesson: Pick<Lesson, "path">): Lecture | null {
  try {
    const l = normaliseLecture(JSON.parse(fs.readFileSync(pathOf(lesson.path), "utf8")));
    // the lesson may have been edited since: only what can still be drawn is given, whatever the file holds
    const { kept, sound } = review(l, [{ title: "", text: l.lines.flatMap((x) => [x.text, ...(x.from || [])]).join(" ") }]);
    if (!sound) return null;
    const by = professorOf({ dir: path.posix.dirname(path.posix.dirname(lesson.path)) });
    return by ? { ...kept, by } : kept;
  } catch {
    return null; // none yet, or not readable
  }
}

export function writeLecture(lessonPath: string, l: Lecture) {
  const full = pathOf(lessonPath);
  const tmp = `${full}.${process.pid}.tmp`;
  const { by: _, ...own } = l; // the professor has a file of their own
  fs.writeFileSync(tmp, JSON.stringify(own, null, 1), "utf8");
  fs.renameSync(tmp, full);
}

type Report = { onProgress?: () => void; onModel?: (name: string) => void };

/** Have Claude plan the lecture, read it over, and hand it back once with what is wrong. What still cannot be used is
 *  left out. Throws if there is nothing to give. */
export async function planLecture(sections: { title: string; text: string }[], by: Professor | null, r: Report = {}, language: Language = "en"): Promise<Lecture> {
  const all: string[] = [];
  const lesson = sections.map((s) => `<section title="${s.title}">\n${sentences(s.text).map((x) => `[${all.push(x)}] ${x}`).join("\n")}\n</section>`).join("\n\n");
  // Claude names the lesson's sentences by number; the file keeps the sentences themselves
  const read = (raw: unknown): Lecture => {
    const o = (raw && typeof raw === "object" ? raw : {}) as { lines?: unknown };
    const lines = (Array.isArray(o.lines) ? o.lines : []).map((l) => ({ ...l, from: (Array.isArray(l?.from) ? l.from : []).flatMap((n: unknown) => all[Number(n) - 1] || []) }));
    return { ...normaliseLecture({ ...o, version: 2, language, lines }), ...(by ? { by } : {}) };
  };
  const ask = (more: string) =>
    generateJSON<unknown>({
      step: "lecture",
      system: lecturePrompt(language),
      effort: "high",
      maxTokens: 48000,
      schema: LECTURE_SCHEMA,
      onProgress: r.onProgress,
      onModel: r.onModel,
      content: [{ type: "text", text: professorBlock(by) }, { type: "text", text: `<lesson>\n${lesson}\n</lesson>` }, { type: "text", text: more }],
    });
  const raw = await ask("Plan the lecture for this lesson now.");
  const a = review(read(raw), sections);
  if (!a.faults.length) return a.kept;
  let b: typeof a | null = null;
  try {
    const again = await ask(
      `Here is a plan for this lesson's lecture:\n\n<plan>\n${JSON.stringify(raw)}\n</plan>\n\nThe app read it over and found:\n\n${a.faults.slice(0, 40).map((f) => `- ${f}`).join("\n")}\n\nGive the whole plan again with these put right. Change nothing that is not part of a fault, and make sure that moving one thing does not put it over another.`,
    );
    b = review(read(again), sections);
  } catch (e) {
    // the first plan may still do
    if (!a.sound) throw e;
  }
  const best = b?.sound && (b.faults.length <= a.faults.length || !a.sound) ? b : a;
  if (!best.sound) throw new Error(tr("Claude's plan for the lecture could not be used. Try again."));
  return best.kept;
}

/** The course's professor, for writing their words; null, and the lecture is given all the same, if none can be appointed. */
export async function speakerOf(course: Course, onModel?: (name: string) => void): Promise<Professor | null> {
  return meetProfessor(course, { onModel }).catch((e) => (console.error(`No professor for ${course.name}:`, (e as Error).message), null));
}

/** Whose voice a lesson's lecture will need, and in what language, so that it can be fetched while the lecture is planned. */
export function voiceFor(lesson: Lesson): { by: Professor | null; language: Language } {
  return { by: professorOf({ dir: path.posix.dirname(path.posix.dirname(lesson.path)) }), language: readLanguage(parseDoc(readFile(lesson.path)).data.language) };
}

/** Plan the lecture of a lesson that has none, when the student asks for it. */
export async function prepareLecture(lesson: Lesson, r: Report = {}): Promise<void> {
  const { data, body } = parseDoc(readFile(lesson.path));
  const sections = lectureSections(body);
  if (!sections.length) throw new Error(tr("This lesson is too short for a lecture."));
  const course = getCourse(lesson.id.split("/")[0]);
  writeLecture(lesson.path, await countFor(lesson.id, async () => planLecture(sections, course && (await speakerOf(course)), r, readLanguage(data.language))));
}
