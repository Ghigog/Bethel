import { dossierNames } from "./dossier";
import { generateJSON, streamMarkdown } from "./claude";
import { lessonStep, modelName, type Step } from "./models";
import { provider } from "./settings";
import { exampleLessonFile, exampleVivaFile, Phase, systemPrompt } from "./prompts";
import { parseDoc } from "./frontmatter";
import { splitExercises } from "../markdown";
import { toRoman } from "./roman";
import { allLessons, Course, fileExists, getCourse, getLesson, listCourses, listDir, readFile, removePath, renamePath, slugify, writeFile } from "./vault";
import { COURSES } from "./paths";
import { allEvents, record } from "./events";
import { examinerRecord, recordBlock, recordIsEmpty } from "./memory";
import { normaliseSpec, SPEC_SCHEMA } from "../board/spec";
import { writeSpec } from "./board";

const SYSTEM = (phase: Phase) => systemPrompt(phase);

/** The house standard: a finished lesson from the original vault (Civilization I.1), shipped with the app.
 *  Fixed on purpose, so a weak generated lesson can never become the model for the next one. */
export function exampleLesson(): { main: string; exercise: string | null; viva: string | null } {
  const { body } = parseDoc(exampleLessonFile());
  const { main, exercises } = splitExercises(body);
  return {
    main,
    exercise: exercises[0] ? `# ${exercises[0].title}\n\n${exercises[0].md}` : null,
    viva: exampleVivaFile(),
  };
}

/* ---------- ARCHITECTUS: draft a new course ---------- */

export const DEPTHS = {
  sampler: { label: "Sampler", modules: "3 to 4 modules", hint: "a taster, about 20 to 40 hours" },
  standard: { label: "Standard", modules: "8 to 10 modules", hint: "a full course, about 100 to 150 hours" },
  deep: { label: "Deep", modules: "10 to 12 modules", hint: "a deep programme, 150 hours or more" },
} as const;
export type Depth = keyof typeof DEPTHS;

export function cleanCourseName(subject: string): string {
  return subject.replace(/[\\/:*?"<>|#^[\]]/g, "").replace(/\s+/g, " ").replace(/^[. ]+/, "").slice(0, 60).trim();
}

/** ARCHITECTUS: the student names the course, and may say what they want to learn in it and name books or other material to build it on.
 *  Bethel keeps no books: the named material goes into the syllabus's Reading List and References, and the student
 *  gets hold of it themselves. */
export async function draftSyllabus(opts: { name: string; request: string; material: string; depth: Depth; weeklyHours: number; onModel?: (name: string) => void; onText: (t: string) => void }): Promise<Course> {
  const base = cleanCourseName(opts.name);
  if (!base) throw new Error("Give the course a name first.");
  const request = opts.request.trim();
  const material = opts.material.trim();
  const d = DEPTHS[opts.depth] || DEPTHS.standard;
  const text = await streamMarkdown({
    step: "syllabus",
    system: SYSTEM("architectus"),
    effort: "high",
    content: [
      { type: "text", text: `<course_name>\n${base}\n</course_name>` },
      ...(request ? [{ type: "text" as const, text: `<student_request>\n${request}\n</student_request>` }] : []),
      ...(material ? [{ type: "text" as const, text: `<named_material note="books, authors, editions or other material the student wants the course built on, in their own words">\n${material}\n</named_material>` }] : []),
      {
        type: "text",
        text:
          `Depth: ${d.label}, ${d.modules} (${d.hint}).\nThe student can study about ${opts.weeklyHours} hours a week.\n` +
          (material
            ? "Build the course around the named material first: put each item in the Reading List and cite it in the References of the modules it serves. Then choose whatever else the course needs yourself.\n"
            : "The student named no material. Choose the reading list yourself.\n") +
          `Write the Grand Syllabus now.`,
      },
    ],
    onModel: opts.onModel,
    onText: opts.onText,
  });
  const md = text.replace(/^```(?:markdown)?\s*\n?|\n?```\s*$/g, "").trim();
  // a name already on the shelf gets a number, so a new course never lands in an old one's folder
  let name = base;
  for (let n = 2; listCourses().some((c) => c.slug === slugify(name)) || fileExists(`${COURSES}/${name}`); n++) name = `${base} (${n})`;
  const dir = `${COURSES}/${name}`;
  writeFile(`${dir}/${name} Grand Syllabus.md`, `---\naliases:\ntags:\n  - course\n---\n\n${md.replace(/^#\s+.+?\s+Grand Syllabus\s*$/im, () => `# ${name} Grand Syllabus`)}\n`);
  record("created", { course: name });
  return getCourse(slugify(name))!;
}

/* ---------- PROTOCOLUS: unlock a module ---------- */

/** Pass 2 may look up passages in free public-domain libraries (see PUBLIC_DOMAIN_LIBRARIES). */
export const LOOKUP_NOTE =
  "You can search and read a few free libraries of public-domain texts (Perseus, Project Gutenberg, Wikisource and the like). " +
  "Before you write, look up the exact words of the passages you mean to quote from books old enough to be in the public domain, " +
  "and quote those word for word, naming the translation where it is one. Do all your looking up first and only then write the file, " +
  "with no notes about your searching in it. Look up only what you will quote, a few passages at most. " +
  "For a book that is not in those libraries, or a passage you could not find, keep to the rule: put what the book reports in your own words, without quotation marks, and name the book.";


const PLAN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["lessons"],
  properties: {
    lessons: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "hours", "tags", "focus", "brief"],
        properties: {
          title: { type: "string" },
          hours: { type: "number" },
          tags: { type: "array", items: { type: "string" } },
          focus: { type: "string" },
          brief: { type: "string", description: "The instructions the lesson's writer works from." },
        },
      },
    },
  },
};

/** `model` is the model at work on the stage; a "model" event corrects it once the model has answered. */
export type UnlockEvent = { type: "stage"; label: string; step: number; steps: number; model: string } | { type: "model"; model: string } | { type: "progress"; chars: number };

/** The app used to offer "Rewrite", which first set the module's lessons aside in "Module II (replaced …)". If one never
 *  finished (Claude failed, or the server stopped part way), the module was left with no folder at all. Put the newest set-aside lessons back,
 *  so the student's lessons and the progress attached to them return. A finished rewrite always leaves a module
 *  folder, so this never undoes one. Returns true if it put lessons back. */
export function restoreSetAside(slug: string, moduleNumber: number): boolean {
  const course = getCourse(slug);
  const mod = course?.modules.find((m) => m.number === moduleNumber);
  if (!course || !mod || mod.dir || mod.lessons.length) return false;
  const names = [`Module ${mod.numeral}`, `Module ${mod.number}`];
  const aside = listDir(course.dir)
    .filter((f) => names.some((n) => f.startsWith(`${n} (replaced `)))
    .map((f) => f.replace(/\)$/, ""))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .map((f) => `${f})`)
    .pop();
  if (!aside) return false;
  const back = `${course.dir}/${aside.replace(/ \(replaced .*\)$/, "")}`;
  if (fileExists(back)) return false;
  renamePath(`${course.dir}/${aside}`, back);
  return true;
}

/** PROTOCOLUS then EXERCITIUM, as in the vault: plan the Lesson Map, write each lesson file in full,
 *  then append Exercise I to each lesson. */
export async function unlockModule(slug: string, moduleNumber: number, onEvent: (e: UnlockEvent) => void = () => {}): Promise<string[]> {
  const course = getCourse(slug);
  if (!course) throw new Error("Course not found.");
  const mod = course.modules.find((m) => m.number === moduleNumber);
  if (!mod) throw new Error("Module not found in the syllabus.");
  // a module that has lessons is never written again: they and the progress on them are the student's
  if (mod.lessons.length) throw new Error("This module already has lessons.");
  return writeModule(slug, moduleNumber, onEvent);
}

/** What PROTOCOLUS is shown for every lesson of a module: the syllabus, the Examiner's record and the house example. */
export async function moduleContext(course: Course, mod: Course["modules"][number]) {
  const syllabus = course.syllabusPath ? readFile(course.syllabusPath) : "";
  const ex = exampleLesson();
  const modName = `Module ${mod.numeral}: ${mod.title}${mod.subtitle ? ` (${mod.subtitle})` : ""}`;
  // what the Examiner learned about this student so far: VIVA VOCE says to use it for the next Module
  const memory = examinerRecord(course, allEvents());
  const remember = recordIsEmpty(memory)
    ? ""
    : " The examiner_record holds the Examiner's notes on this student. As VIVA VOCE directs, use its timing audits to set each Temporal Weight by the student's real pace, and where a lesson touches an open blind spot, build its review into that lesson.";
  const context = [
    { type: "text" as const, text: `<grand_syllabus>\n${syllabus}\n</grand_syllabus>` },
    ...(remember ? [{ type: "text" as const, text: recordBlock(memory) }] : []),
    { type: "text" as const, text: `<example_lesson note="a finished lesson from the Civilization course; match its depth and richness, not its content. It was written before two changes, so follow the instructions over it where they differ: it has a Scholar's Library section (new lessons have none: the books are quoted as evidence inside the sections), and its sections are not yet written as Point, Evidence, Explain">\n${ex.main}\n</example_lesson>` },
  ];
  return { context, remember, modName };
}

/** Pass 3: the Lab board plan for one lesson. Null when Claude gives none; the board then opens blank. */
export async function planBoard(body: string, kept: string[], onProgress: () => void, onModel?: (name: string) => void) {
  try {
    const plan = await generateJSON<{ sections: unknown[] }>({
      step: "board",
      system: SYSTEM("protocolus"),
      effort: "medium",
      maxTokens: 24000,
      schema: SPEC_SCHEMA as unknown as Record<string, unknown>,
      onProgress,
      onModel,
      content: [
        { type: "text", text: `<lesson>\n${body}\n</lesson>` },
        ...(kept.length ? [{ type: "text" as const, text: `<dossier note="names under which earlier Labs of this course keep the student's work; a section may bring one in by setting bring to its exact name">\n${kept.map((k) => `- ${k}`).join("\n")}\n</dossier>` }] : []),
        { type: "text", text: `Pass 3. Give the board plan for this lesson's Lab Protocol now.` },
      ],
    });
    const spec = normaliseSpec(plan);
    for (const s of spec.sections) if (s.keep && !kept.includes(s.keep)) kept.push(s.keep);
    return spec.sections.length ? spec : null;
  } catch {
    return null;
  }
}

async function writeModule(slug: string, moduleNumber: number, onEvent: (e: UnlockEvent) => void): Promise<string[]> {
  const course = getCourse(slug)!;
  const mod = course.modules.find((m) => m.number === moduleNumber)!;
  if (mod.lessons.length) throw new Error("This module already has lessons.");
  const { context, remember, modName } = await moduleContext(course, mod);
  // what earlier Labs of this course keep in the student's Dossier, and what this module's Labs add as they are planned
  const kept = dossierNames(course);
  let chars = 0;
  const tick = (n: number) => onEvent({ type: "progress", chars: (chars += n) });

  const stage = (by: Step, label: string, step: number, steps: number) => onEvent({ type: "stage", label, step, steps, model: modelName(by, provider()) });
  const onModel = (model: string) => onEvent({ type: "model", model });

  stage("lessonMap", "Laying out the lessons", 0, 1);
  const plan = await generateJSON<{ lessons: { title: string; hours: number; tags: string[]; focus: string; brief?: string }[] }>({
    step: "lessonMap",
    system: SYSTEM("protocolus"),
    effort: "high",
    maxTokens: 32000,
    schema: PLAN_SCHEMA,
    onProgress: () => tick(1),
    onModel,
    content: [...context, { type: "text", text: `Pass 1. The student wishes to tackle ${modName}. Give the Lesson Map plan now.${remember}` }],
  });
  const L = plan.lessons;
  if (!L.length) throw new Error("Claude didn't plan any lessons. Try again.");
  const steps = 1 + L.length * 3;
  const mapText = L.map((l, i) => `${i + 1}. ${l.title} (${l.hours} h): ${l.focus}`).join("\n");

  // lessons are written into a side folder the course map doesn't read, then moved into place
  // together, so a half-written module never shows up as "open"
  const dir = `${course.dir}/Module ${mod.numeral}`;
  const staging = `${dir} (writing)`;
  removePath(staging);
  const written: string[] = [];
  for (let i = 0; i < L.length; i++) {
    const l = L[i];
    const by = lessonStep(i === L.length - 1);
    stage(by, `Writing Lesson ${i + 1}: ${l.title}`, 1 + i * 2, steps);
    const md = await streamMarkdown({
      step: by,
      system: SYSTEM("protocolus"),
      effort: "high",
      content: [
        ...context,
        { type: "text", text: `<lesson_map module="${modName}">\n${mapText}\n</lesson_map>` },
        ...(l.brief?.trim() ? [{ type: "text" as const, text: `<lesson_brief lesson="${i + 1}">\n${l.brief.trim()}\n</lesson_brief>` }] : []),
        { type: "text", text: `Pass 2. Write the complete file for Lesson ${i + 1} of ${L.length}: "${l.title}".${i === 0 ? " It is the first lesson." : ""}${i === L.length - 1 ? " It is the last lesson." : ""}${remember}\n\n${LOOKUP_NOTE}` },
      ],
      lookup: true,
      onModel,
      onText: (t) => tick(t.length),
    });
    const body = md.replace(/^```(?:markdown)?\s*\n?|\n?```\s*$/g, "").replace(/^---\n[\s\S]*?\n---\n/, "").trim();
    const title = l.title.replace(/[\\/:*?"<>|#^[\]]/g, "").replace(/^Lesson\s+[IVXLC\d]+\s*[:.\-–]\s*/i, "").trim().slice(0, 90) || `Lesson ${i + 1}`;
    const tags = ["lesson", ...l.tags.map((t) => slugify(t)).filter(Boolean)].slice(0, 6);
    const fm = `---\naliases:\ntags:\n${tags.map((t) => `  - ${t}`).join("\n")}\nimage:\ntotal time (hrs): ${Math.max(0.5, Math.round(l.hours * 2) / 2)}\ndeadline:\ncompleted: false\nboard: true\n---\n\n`;
    writeFile(`${staging}/Lesson ${i + 1} - ${title}.md`, fm + body + "\n");
    written.push(`${dir}/Lesson ${i + 1} - ${title}.md`);
    // the Lab's board: which sections it has. A lesson whose plan fails still has a board, a blank one.
    stage("board", `Laying out the Lab board for Lesson ${i + 1}`, 2 + i * 2, steps);
    const spec = await planBoard(body, kept, () => tick(1), onModel);
    if (spec) writeSpec(`${staging}/Lesson ${i + 1} - ${title}.md`, spec);
  }
  if (fileExists(dir)) {
    // the module folder already holds other files (a reading list, say): move the lessons in beside them
    for (const f of listDir(staging)) renamePath(`${staging}/${f}`, `${dir}/${f}`);
    removePath(staging);
  } else renamePath(staging, dir);

  // EXERCITIUM: Exercise I for each lesson, appended to its file
  const fresh = getCourse(slug)!.modules.find((m) => m.number === moduleNumber)!;
  for (let i = 0; i < fresh.lessons.length; i++) {
    const lesson = fresh.lessons[i];
    stage("exercise", `Writing Exercise I for Lesson ${i + 1}`, 1 + L.length * 2 + i, steps);
    await writeExercise(lesson.id, "", (t) => tick(t.length), onModel);
  }
  return written;
}

/* ---------- EXERCITIUM: write the next exercise ---------- */

export async function writeExercise(lessonId: string, focus: string, onText: (t: string) => void, onModel?: (name: string) => void): Promise<string> {
  const found = getLesson(lessonId);
  if (!found) throw new Error("Lesson not found.");
  const { lesson, course } = found;
  const text = readFile(lesson.path);
  const numeral = toRoman(lesson.exerciseCount + 1);
  const ex = exampleLesson();
  const md = await streamMarkdown({
    step: "exercise",
    system: SYSTEM("exercitium"),
    effort: "high",
    content: [
      ...(ex?.exercise ? [{ type: "text" as const, text: `<example_exercise note="house style to match, from another lesson">\n${ex.exercise}\n</example_exercise>` }] : []),
      { type: "text", text: `<lesson course="${course.name}">\n${parseDoc(text).body}\n</lesson>` },
      { type: "text", text: `Write Exercise ${numeral} for this lesson now.${lesson.board ? " This lesson has a Lab board." : ""}${focus ? `\nThe student asks you to focus on: ${focus}` : ""}` },
    ],
    onModel,
    onText,
  });
  const clean = md.replace(/^```(?:markdown)?\s*\n?|\n?```\s*$/g, "").replace(/^\s*---\s*\n/, "").trim();
  // re-read in case the file changed while we were writing
  const current = readFile(lesson.path).trimEnd();
  writeFile(lesson.path, `${current}\n\n---\n\n${clean}\n`);
  return clean;
}

