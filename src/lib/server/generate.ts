import { dossierNames } from "./dossier";
import { generateJSON, streamMarkdown } from "./claude";
import { countFor } from "./usage";
import { lessonStep, modelName, type Step } from "./models";
import { getSettings, provider } from "./settings";
import { type Language, readLanguage } from "../language";
import { exampleLessonFile, exampleVivaFile, Phase, systemPrompt } from "./prompts";
import { parseDoc } from "./frontmatter";
import { splitExercises } from "../markdown";
import { toRoman } from "./roman";
import { allLessons, Course, fileExists, getCourse, getLesson, listCourses, listDir, Module, readFile, readOutline, removePath, renamePath, slugify, writeFile, writeOutline } from "./vault";
import { COURSES } from "./paths";
import { allEvents, record } from "./events";
import { examinerRecord, recordBlock } from "./memory";
import { addSections, type BoardSpec, normaliseSpec, SPEC_SCHEMA } from "../board/spec";
import { writeSpec } from "./board";
import { lectureSections, planLecture, speakerOf, writeLecture } from "./lecture";
import { msg, tr } from "../i18n";

const SYSTEM = (phase: Phase, language?: Language) => systemPrompt(phase, language);

/** The house standard: a finished lesson from the original vault (Civilization I.1), shipped with the app.
 *  Fixed on purpose, so a weak generated lesson can never become the model for the next one. */
export function exampleLesson(): { main: string; exercise: string | null; viva: string | null } {
  const { body } = parseDoc(exampleLessonFile());
  const { main, exercises } = splitExercises(body);
  return {
    main,
    exercise: exercises[0] ? `# ${exercises[0].title}\n\n${exercises[0].md}` : null,
    // Bethel holds no timing audit, so the example, which ends with one, is shown without it
    viva: exampleVivaFile().replace(/\n---\s*\n+# Reflective Timing Audit[\s\S]*$/, "").trim(),
  };
}

/* ---------- ARCHITECTUS: draft a new course ---------- */

export const DEPTHS = {
  sampler: { label: msg("Sampler"), modules: "3 to 4 modules", hint: msg("a taster, about 20 to 40 hours") },
  standard: { label: msg("Standard"), modules: "8 to 10 modules", hint: msg("a full course, about 100 to 150 hours") },
  deep: { label: msg("Deep"), modules: "10 to 12 modules", hint: msg("a deep programme, 150 hours or more") },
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
  if (!base) throw new Error(tr("Give the course a name first."));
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

/** Open a module: plan its Lesson Map, then write the first lesson. The rest are written as the student reaches them
 *  (see ahead.ts). If Claude stops part way, the outline is kept and the next try goes on from it. */
export async function unlockModule(slug: string, moduleNumber: number, onEvent: (e: UnlockEvent) => void = () => {}): Promise<string> {
  const course = getCourse(slug);
  if (!course) throw new Error(tr("Course not found."));
  const mod = course.modules.find((m) => m.number === moduleNumber);
  if (!mod) throw new Error(tr("Module not found in the syllabus."));
  // a module that has lessons is never written again: they and the progress on them are the student's
  if (mod.lessons.length) throw new Error(tr("This module already has lessons."));
  const r = reporter(onEvent);
  if (!mod.planned.length) {
    r.stage("lessonMap", tr("Laying out the lessons"), 0, 5);
    await countFor(`${slug}/${toRoman(mod.number).toLowerCase()}`, () => outlineModule(course, mod, r));
  }
  return (await nextLesson(slug, moduleNumber, r, 1, 5))!;
}

/** What PROTOCOLUS is shown for every lesson of a module: the syllabus, the Examiner's record and the house example. */
export async function moduleContext(course: Course, mod: Course["modules"][number]) {
  const syllabus = course.syllabusPath ? readFile(course.syllabusPath) : "";
  const ex = exampleLesson();
  const modName = `Module ${mod.numeral}: ${mod.title}${mod.subtitle ? ` (${mod.subtitle})` : ""}`;
  // what the Examiner learned about this student so far: VIVA VOCE says to use it for the next Module
  const memory = examinerRecord(course, allEvents());
  const remember = memory.open.length ? " The examiner_record holds the Examiner's notes on this student. Where a lesson touches an open blind spot, build its review into that lesson." : "";
  // for one lesson of an outline: its hours are already set, but blind spots found since then can still be reviewed in it
  const review = memory.open.length ? " The examiner_record holds the Examiner's notes on this student. Where this lesson touches an open blind spot, build its review into the lesson. Keep the Temporal Weight the lesson_map gives it." : "";
  const context = [
    { type: "text" as const, text: `<grand_syllabus>\n${syllabus}\n</grand_syllabus>` },
    ...(remember ? [{ type: "text" as const, text: recordBlock(memory) }] : []),
    { type: "text" as const, text: `<example_lesson note="a finished lesson from the Civilization course; match its depth and richness, not its content. It was written before one change, so follow the instructions over it there: it has a Scholar's Library section, and new lessons have none, because their books are quoted inside the argument. Its Lab Protocol is written out in full, where a new lesson leaves only notes for the exercise writer">\n${ex.main}\n</example_lesson>` },
  ];
  return { context, remember, review, modName };
}

/** Pass 3: the Lab board plan for one lesson, laid out from its exercise (or, for a lesson that has none, from its
 *  Lab Protocol). Null when Claude gives none. */
export async function planBoard(body: string, exercise: string, kept: string[], onProgress: () => void, onModel?: (name: string) => void, language?: Language) {
  try {
    const plan = await generateJSON<{ sections: unknown[] }>({
      step: "board",
      system: SYSTEM("protocolus", language),
      effort: "medium",
      maxTokens: 24000,
      schema: SPEC_SCHEMA as unknown as Record<string, unknown>,
      onProgress,
      onModel,
      content: [
        { type: "text", text: `<lesson>\n${body}\n</lesson>` },
        ...(exercise ? [{ type: "text" as const, text: `<exercise>\n${exercise}\n</exercise>` }] : []),
        ...(kept.length ? [{ type: "text" as const, text: `<dossier note="names under which earlier Labs of this course keep the student's work; a section may bring one in by setting bring to its exact name">\n${kept.map((k) => `- ${k}`).join("\n")}\n</dossier>` }] : []),
        { type: "text", text: `Pass 3. Give the board plan for this lesson's ${exercise ? "exercise" : "Lab Protocol"} now.` },
      ],
    });
    const laid = normaliseSpec(plan);
    if (!laid.sections.length) return null;
    const spec = await completeBoard(laid, body, exercise, onProgress, onModel, language);
    // only a plan laid out from the exercise carries it out, so only then is the exercise pinned beside it as notes
    if (!exercise) delete spec.notes;
    for (const s of spec.sections) if (s.keep && !kept.includes(s.keep)) kept.push(s.keep);
    return spec;
  } catch {
    return null;
  }
}

const CHECK_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["required", "add"],
  properties: {
    required: {
      type: "array",
      description: "Every piece of work the lesson and its exercise require of the student, one by one.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["work", "section"],
        properties: { work: { type: "string" }, section: { type: "number", description: "The number of the section that has a place to do it, or 0 if none has." } },
      },
    },
    add: {
      type: "array",
      description: "A new section for each piece of required work that has no place yet. Empty when nothing is missing.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["after", "section"],
        properties: { after: { type: "number", description: "The number of the section it comes after, or 0 to come first." }, section: SPEC_SCHEMA.properties.sections.items },
      },
    },
  },
};

/** Pass 4: hold the laid-out board against the lesson's notes and its exercise, and add a section for any required work
 *  that has no place on it. It is shown the board as Bethel will lay it out, so it also catches what a pass before it, or
 *  the tidying of the plan, let fall. A board that was added to is checked once more. A check that fails leaves the board as it is:
 *  the Examiner is told not to hold a missing place against the student. */
async function completeBoard(spec: BoardSpec, body: string, exercise: string, onProgress: () => void, onModel?: (name: string) => void, language?: Language): Promise<BoardSpec> {
  for (let round = 0; round < 2; round++) {
    try {
      const board = spec.sections.map((s, i) => {
        const { id: _id, given: _given, startPins: _pins, feed, ...rest } = s;
        const used = Object.entries(rest).filter(([, v]) => (Array.isArray(v) ? v.length : v));
        return JSON.stringify({ number: i + 1, ...Object.fromEntries(used), ...(feed ? { filledFromSection: Number(feed.slice(1)) } : {}) });
      });
      const found = await generateJSON<{ required?: { work: string; section: number }[]; add?: { after: number; section: unknown }[] }>({
        step: "board",
        system: SYSTEM("protocolus", language),
        effort: "medium",
        maxTokens: 24000,
        schema: CHECK_SCHEMA as unknown as Record<string, unknown>,
        onProgress,
        onModel,
        content: [
          { type: "text", text: `<lesson>\n${body}\n</lesson>` },
          ...(exercise ? [{ type: "text" as const, text: `<exercise>\n${exercise}\n</exercise>` }] : []),
          { type: "text", text: `<board note="the sections as the student will find them, one to a line; a field left out is empty">\n${board.join("\n")}\n</board>` },
          { type: "text", text: "Pass 4. Check this board against everything the lesson and its exercise require, and give what is missing now." },
        ],
      });
      const homeless = (found.required || []).filter((r) => !(r.section >= 1 && r.section <= spec.sections.length));
      const more = addSections(spec, found.add || []);
      if (more === spec && !homeless.length) return spec;
      spec = more;
    } catch (e) {
      console.error("The board could not be checked against its lesson:", (e as Error).message);
    }
  }
  return spec;
}

/** Reports a run of writing: its stages, the model at work on each, and the characters written so far. */
function reporter(onEvent: (e: UnlockEvent) => void) {
  let chars = 0;
  return {
    tick: (n: number) => onEvent({ type: "progress", chars: (chars += n) }),
    stage: (by: Step, label: string, step: number, steps: number) => onEvent({ type: "stage", label, step, steps, model: modelName(by, provider()) }),
    onModel: (model: string) => onEvent({ type: "model", model }),
  };
}
type Reporter = ReturnType<typeof reporter>;

/** Pass 1: the module's outline, saved beside its lessons. Each lesson is written from it later. */
async function outlineModule(course: Course, mod: Module, r: Reporter) {
  const { context, remember, modName } = await moduleContext(course, mod);
  const plan = await generateJSON<{ lessons: { title: string; hours: number; tags: string[]; focus: string; brief?: string }[] }>({
    step: "lessonMap",
    system: SYSTEM("protocolus"),
    effort: "high",
    maxTokens: 32000,
    schema: PLAN_SCHEMA,
    onProgress: () => r.tick(1),
    onModel: r.onModel,
    content: [...context, { type: "text", text: `Pass 1. The student wishes to tackle ${modName}. Give the Lesson Map plan now.${remember}` }],
  });
  if (!plan.lessons.length) throw new Error(tr("Claude didn't plan any lessons. Try again."));
  writeOutline(
    mod.dir || `${course.dir}/Module ${mod.numeral}`,
    plan.lessons.map((l, i) => ({
      title: l.title.replace(/[\\/:*?"<>|#^[\]]/g, "").replace(/^Lesson\s+[IVXLC\d]+\s*[:.\-–]\s*/i, "").trim().slice(0, 90).trim() || `Lesson ${i + 1}`,
      hours: Math.max(0.5, Math.round(l.hours * 2) / 2),
      tags: l.tags,
      focus: l.focus,
      brief: l.brief?.trim() || "",
    })),
  );
}

/** Pass 2 for the first lesson of the outline not yet written, then its exercise, then the Lab board. Each is made from
 *  the one before: the lesson leaves its Lab and KPI as notes, the exercise is written from them, and the board is laid
 *  out from the exercise. Last, the lecture that opens the lesson is planned from its text. The lesson appears in the course only when all three are there; until then what is finished
 *  is kept as a draft, so a try that fails part way does not write it again. Returns its path, or null if the outline has nothing left to write. */
export async function writeNextLesson(slug: string, moduleNumber: number, onEvent: (e: UnlockEvent) => void = () => {}): Promise<string | null> {
  return nextLesson(slug, moduleNumber, reporter(onEvent), 0, 4);
}

type Draft = { body?: string; exercise?: string; /** what the body is written in; the rest of the lesson follows it */ language?: Language };

function readDraft(path: string): Draft {
  try {
    return fileExists(path) ? (JSON.parse(readFile(path)) as Draft) : {};
  } catch {
    return {};
  }
}

async function nextLesson(slug: string, moduleNumber: number, r: Reporter, step: number, steps: number): Promise<string | null> {
  const next = getCourse(slug)?.modules.find((m) => m.number === moduleNumber)?.planned[0];
  return next ? countFor(`${slug}/${toRoman(moduleNumber).toLowerCase()}/${next.number}`, () => makeLesson(slug, moduleNumber, r, step, steps)) : null;
}

async function makeLesson(slug: string, moduleNumber: number, r: Reporter, step: number, steps: number): Promise<string | null> {
  const course = getCourse(slug);
  const mod = course?.modules.find((m) => m.number === moduleNumber);
  const l = mod?.planned[0];
  if (!course || !mod?.dir || !l) return null;
  const outline = readOutline(mod.dir);
  const isLast = l.number === outline.length;
  const { context, review, modName } = await moduleContext(course, mod);
  const by = lessonStep(isLast);
  const draftPath = `${mod.dir}/Lesson ${l.number}.draft.json`;
  const draft = readDraft(draftPath);
  // a draft from before there was a choice is in English
  const language: Language = draft.body ? readLanguage(draft.language) : getSettings().language;
  if (!draft.body) {
    r.stage(by, tr("Writing Lesson {number}: {title}", { number: l.number, title: l.title }), step, steps);
    const md = await streamMarkdown({
      step: by,
      system: SYSTEM("protocolus", language),
      effort: "high",
      content: [
        ...context,
        { type: "text", text: `<lesson_map module="${modName}">\n${outline.map((x) => `${x.number}. ${x.title} (${x.hours} h): ${x.focus}`).join("\n")}\n</lesson_map>` },
        ...(l.brief ? [{ type: "text" as const, text: `<lesson_brief lesson="${l.number}">\n${l.brief}\n</lesson_brief>` }] : []),
        { type: "text", text: `Pass 2. Write the complete file for Lesson ${l.number} of ${outline.length}: "${l.title}".${l.number === 1 ? " It is the first lesson." : ""}${isLast ? " It is the last lesson." : ""}${review}\n\n${LOOKUP_NOTE}` },
      ],
      lookup: true,
      onModel: r.onModel,
      onText: (t) => r.tick(t.length),
    });
    draft.body = md.replace(/^```(?:markdown)?\s*\n?|\n?```\s*$/g, "").replace(/^---\n[\s\S]*?\n---\n/, "").trim();
    draft.language = language;
    writeFile(draftPath, JSON.stringify(draft));
  }
  const body = draft.body;
  const tags = ["lesson", ...l.tags.map((t) => slugify(t)).filter(Boolean)].slice(0, 6);
  const fm = `---\naliases:\ntags:\n${tags.map((t) => `  - ${t}`).join("\n")}\nimage:\ntotal time (hrs): ${l.hours}\ndeadline:\ncompleted: false\nboard: true\n${language === "en" ? "" : `language: ${language}\n`}---\n\n`;

  // the exercise is where a module's Grand Challenge is worked out, so the last one is written by the same model as its lesson
  const exerciseBy: Step = isLast ? by : "exercise";
  if (!draft.exercise) {
    r.stage(exerciseBy, tr("Writing the exercise for Lesson {number}", { number: l.number }), step + 1, steps);
    draft.exercise = await composeExercise({ course: course.name, body, numeral: "I", board: true, focus: "", language, step: exerciseBy, onText: (t) => r.tick(t.length), onModel: r.onModel });
    if (!draft.exercise) throw new Error(tr("Claude didn't write the exercise for Lesson {number}. Try again.", { number: l.number }));
    writeFile(draftPath, JSON.stringify(draft));
  }
  r.stage("board", tr("Laying out the whiteboard for Lesson {number}", { number: l.number }), step + 2, steps);
  const plan = () => planBoard(body, draft.exercise!, dossierNames(course), () => r.tick(1), r.onModel, language);
  const spec = (await plan()) || (await plan());
  // the student's work happens on the board, so a lesson is not opened without one
  if (!spec) throw new Error(tr("Claude couldn't lay out the whiteboard for Lesson {number}. Try again.", { number: l.number }));
  const path = `${mod.dir}/Lesson ${l.number} - ${l.title}.md`;
  writeSpec(path, spec);
  // the lecture is a help, not a condition: without one the lesson opens all the same, and the student can ask for it there
  const sections = lectureSections(body);
  if (sections.length) {
    r.stage("lecture", tr("Preparing the lecture for Lesson {number}", { number: l.number }), step + 3, steps);
    try {
      writeLecture(path, await planLecture(sections, await speakerOf(course), { onProgress: () => r.tick(1), onModel: r.onModel }, language));
    } catch (e) {
      console.error(`The lecture for ${path} was not made:`, (e as Error).message);
    }
  }
  writeFile(path, `${fm}${body}\n\n---\n\n${draft.exercise}\n`);
  removePath(draftPath);
  return path;
}

/* ---------- EXERCITIUM: write the next exercise ---------- */

export async function writeExercise(lessonId: string, focus: string, onText: (t: string) => void, onModel?: (name: string) => void): Promise<string> {
  const found = getLesson(lessonId);
  if (!found) throw new Error(tr("Lesson not found."));
  const { lesson, course } = found;
  const text = readFile(lesson.path);
  const doc = parseDoc(text);
  const clean = await countFor(lesson.id, () => composeExercise({ course: course.name, language: readLanguage(doc.data.language), body: doc.body, numeral: toRoman(lesson.exerciseCount + 1), board: lesson.board, focus, onText, onModel }));
  // re-read in case the file changed while we were writing
  const current = readFile(lesson.path).trimEnd();
  writeFile(lesson.path, `${current}\n\n---\n\n${clean}\n`);
  return clean;
}

async function composeExercise(o: { course: string; body: string; numeral: string; board: boolean; focus: string; language: Language; step?: Step; onText: (t: string) => void; onModel?: (name: string) => void }): Promise<string> {
  const ex = exampleLesson();
  const md = await streamMarkdown({
    step: o.step || "exercise",
    system: SYSTEM("exercitium", o.language),
    effort: "high",
    content: [
      ...(ex?.exercise ? [{ type: "text" as const, text: `<example_exercise note="house style to match, from another lesson">\n${ex.exercise}\n</example_exercise>` }] : []),
      { type: "text", text: `<lesson course="${o.course}">\n${o.body}\n</lesson>` },
      { type: "text", text: `Write Exercise ${o.numeral} for this lesson now.${o.board ? " This lesson has a Lab board." : ""}${o.focus ? `\nThe student asks you to focus on: ${o.focus}` : ""}` },
    ],
    onModel: o.onModel,
    onText: o.onText,
  });
  return md.replace(/^```(?:markdown)?\s*\n?|\n?```\s*$/g, "").replace(/^\s*---\s*\n/, "").trim();
}

