import fs from "node:fs";
import { generateJSON } from "./claude";
import { parseDoc } from "./frontmatter";
import { safeVaultPath } from "./paths";
import { lecturePrompt } from "./prompts";
import { type Lesson, readFile } from "./vault";
import { lessonPages, splitExercises } from "../markdown";
import { type Lecture, LECTURE_SCHEMA, normaliseLecture, plainLesson, tokens } from "../lecture/lecture";
import { review } from "../lecture/review";

/* The lecture that opens a lesson: the teacher at the whiteboard. Kept beside the lesson as "Lesson N - Title.lecture.json".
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
    const { kept, sound } = review(l, [{ title: "", text: l.lines.map((x) => x.text).join(" ") }]);
    return sound ? kept : null;
  } catch {
    return null; // none yet, or not readable
  }
}

export function writeLecture(lessonPath: string, l: Lecture) {
  const full = pathOf(lessonPath);
  const tmp = `${full}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(l, null, 1), "utf8");
  fs.renameSync(tmp, full);
}

type Report = { onProgress?: () => void; onModel?: (name: string) => void };

/** Have Claude plan the lecture, read it over, and hand it back once with what is wrong. What still cannot be used is
 *  left out. Throws if there is nothing to give. */
export async function planLecture(sections: { title: string; text: string }[], r: Report = {}): Promise<Lecture> {
  const lesson = sections.map((s) => `<section title="${s.title}">\n${s.text}\n</section>`).join("\n\n");
  const ask = (more: string) =>
    generateJSON<unknown>({
      step: "lecture",
      system: lecturePrompt(),
      effort: "high",
      maxTokens: 48000,
      schema: LECTURE_SCHEMA,
      onProgress: r.onProgress,
      onModel: r.onModel,
      content: [{ type: "text", text: `<lesson>\n${lesson}\n</lesson>` }, { type: "text", text: more }],
    });
  const first = normaliseLecture(await ask("Plan the lecture for this lesson now."));
  const a = review(first, sections);
  if (!a.faults.length) return a.kept;
  let b: typeof a | null = null;
  try {
    const again = await ask(
      `Here is a plan for this lesson's lecture:\n\n<plan>\n${JSON.stringify(first)}\n</plan>\n\nThe app read it over and found:\n\n${a.faults.slice(0, 40).map((f) => `- ${f}`).join("\n")}\n\nGive the whole plan again with these put right. Change nothing that is not part of a fault, and make sure that moving one thing does not put it over another.`,
    );
    b = review(normaliseLecture(again), sections);
  } catch (e) {
    // the first plan may still do
    if (!a.sound) throw e;
  }
  const best = b?.sound && (b.faults.length <= a.faults.length || !a.sound) ? b : a;
  if (!best.sound) throw new Error("Claude's plan for the lecture could not be used. Try again.");
  return best.kept;
}

/** Plan the lecture of a lesson that has none, when the student asks for it. */
export async function prepareLecture(lesson: Lesson, r: Report = {}): Promise<void> {
  const sections = lectureSections(parseDoc(readFile(lesson.path)).body);
  if (!sections.length) throw new Error("This lesson is too short for a lecture.");
  writeLecture(lesson.path, await planLecture(sections, r));
}
