import fs from "node:fs";
import { generateJSON } from "./claude";
import { parseDoc } from "./frontmatter";
import { getJob, professorKey, startJob } from "./jobs";
import { getSettings } from "./settings";
import { safeVaultPath } from "./paths";
import { professorPrompt } from "./prompts";
import { countFor } from "./usage";
import { type Course, getCourse, listCourses, readFile } from "./vault";
import { type Face, HATS, EYES, NOSES, MOUTHS, COLOURS, type Kind, ownFace, pickVoice, type Professor, readProfessor, VOICES } from "../professor";
import { tr } from "../i18n";

/* The professor of a course, kept in its folder as "Professor.json". Appointed once, by one short call to Claude. */

const FILE = "Professor.json";
type Place = Pick<Course, "dir">;

export function professorOf(course: Place): Professor | null {
  try {
    return readProfessor(JSON.parse(fs.readFileSync(safeVaultPath(`${course.dir}/${FILE}`), "utf8")));
  } catch {
    return null; // none yet
  }
}

function keep(course: Place, p: Professor) {
  const full = safeVaultPath(`${course.dir}/${FILE}`);
  const tmp = `${full}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(p, null, 1), "utf8");
  fs.renameSync(tmp, full);
}

const text = (description: string) => ({ type: "string", description });
const part = (of: readonly string[]) => ({ type: "string", enum: [...of] });
const face = { eyes: part(EYES), nose: part(NOSES), mouth: part(MOUTHS), hat: part(HATS), colour: part(Object.keys(COLOURS)) };
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["name", "about", "manner", "hello", "kind", "face"],
  properties: {
    name: text("A title and two names."),
    about: text("One sentence, at most 25 words."),
    manner: text("90 to 150 words on how they think, explain and speak."),
    hello: text("Two or three short spoken sentences."),
    kind: part(["woman", "man"]),
    face: { type: "object", additionalProperties: false, required: Object.keys(face), properties: face },
  },
};

const going = new Map<string, Promise<Professor>>();

/** The course's professor, appointed now if it has none (or, with `another`, someone else in their place). */
export function meetProfessor(course: Course, o: { another?: boolean; onModel?: (name: string) => void } = {}): Promise<Professor> {
  const has = professorOf(course);
  if (has && !o.another) return Promise.resolve(has);
  const now = going.get(course.slug);
  if (now) return now;
  const p = appoint(course, has, o.onModel).finally(() => going.delete(course.slug));
  going.set(course.slug, p);
  return p;
}

async function appoint(course: Course, before: Professor | null, onModel?: (name: string) => void): Promise<Professor> {
  const syllabus = course.syllabusPath ? parseDoc(readFile(course.syllabusPath)).body : "";
  const others = [...listCourses().filter((c) => c.slug !== course.slug).map((c) => ({ course: c.name, p: professorOf(c) })), { course: `${course.name} (the student asked for someone else)`, p: before }].flatMap((x) => (x.p ? [{ course: x.course, p: x.p }] : []));
  const known = others.map(({ course, p }) => `<professor name="${p.name}" course="${course}" voice="${VOICES[p.voice].kind}" face="${Object.values(p.face).join(", ")}">\n${p.about}\n${p.manner}\n</professor>`).join("\n");
  const { language } = getSettings();
  const r = await generateJSON<Record<string, unknown> & { kind?: Kind; face?: Face }>({
    step: "professor",
    system: professorPrompt(language),
    effort: "medium",
    maxTokens: 6000,
    schema: SCHEMA,
    onModel,
    content: [
      { type: "text", text: `<syllabus course="${course.name}">\n${syllabus.slice(0, 40000)}\n</syllabus>` },
      { type: "text", text: `<other_professors>\n${known || "None yet: this is the first."}\n</other_professors>` },
      { type: "text", text: "Appoint this course's professor now." },
    ],
  });
  const p = readProfessor({ ...r, language, voice: pickVoice(r.kind === "man" ? "man" : "woman", others.map((o) => o.p.voice)) });
  if (!p) throw new Error(tr("The professor could not be appointed. Try again."));
  p.face = ownFace(p.face, others.map((o) => o.p.face));
  keep(course, p);
  return p;
}

/** Appoint the professor in the background. Does nothing if that is under way already. */
export function startProfessor(slug: string, another = false) {
  const course = getCourse(slug);
  const key = professorKey(slug);
  if (!course || getJob(key)?.status === "running" || (professorOf(course) && !another)) return;
  startJob(key, async (send) => {
    await countFor(slug, () => meetProfessor(course, { another, onModel: (model) => send({ type: "model", model }) }));
  });
}

/** Someone else may be asked for until the professor has given a lecture of their own: after that they are the one the student knows. */
export function mayReplace(course: Course): boolean {
  return !course.modules.some((m) => m.dir && fs.readdirSync(safeVaultPath(m.dir)).some((f) => f.endsWith(".lecture.json") && spokenBy(`${m.dir}/${f}`)));
}
function spokenBy(rel: string): boolean {
  try {
    return JSON.parse(readFile(rel)).version === 2;
  } catch {
    return false;
  }
}

/** Who is speaking, for the calls that write a professor's words. */
export function professorBlock(p: Professor | null): string {
  return p
    ? `<professor name="${p.name}">\n${p.about}\n\n${p.manner}\n</professor>`
    : `<professor name="(not yet appointed)">\nA master of this subject, unnamed: exact, generous and dry, who explains with things the student can picture and never wastes a sentence.\n</professor>`;
}
