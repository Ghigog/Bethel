import fs from "node:fs";
import path from "node:path";
import { dataDir, COURSES } from "./paths";
import { cleanCourseName, DEPTHS, Depth, draftSyllabus } from "./generate";
import { clearJob, getJob, startJob } from "./jobs";
import { modelName } from "./models";
import { startProfessor } from "./professor";
import { getSettings, provider } from "./settings";
import { courseColor, CourseIcon, courseIcon, fileExists, listCourses, slugify } from "./vault";
import { draftProgress, DraftPart } from "../draft";
import { tr } from "../i18n";

/**
 * Courses still being drafted. A course has no folder in the vault until its syllabus is whole, so until then what the
 * student asked for is kept here. That puts its book on the shelf at once, and lets a draft that failed be tried again.
 */
type Asked = { slug: string; name: string; request: string; material: string; depth: Depth; created: string };

export type Draft = Asked & {
  color: string;
  icon: CourseIcon;
  /** stopped: Claude failed, or the server restarted part way */
  status: "running" | "stopped";
  error: string | null;
  /** the part being written, and what to say of it: "Opus is …" */
  part: DraftPart;
  label: string;
  /** the model drafting it, such as "Opus 5.6" */
  model: string;
  pct: number;
  /** the syllabus written so far */
  text: string;
};

export const draftKey = (slug: string) => `draft:${slug}`;

function file() {
  return path.join(dataDir(), "drafts.json");
}

function readAll(): Asked[] {
  try {
    return JSON.parse(fs.readFileSync(file(), "utf8"));
  } catch {
    return [];
  }
}

function saveAll(all: Asked[]) {
  fs.writeFileSync(file(), JSON.stringify(all, null, 2));
}

function withState(a: Asked): Draft {
  const job = getJob(draftKey(a.slug));
  const running = job?.status === "running";
  const text = (running && job.text) || "";
  return {
    ...a,
    color: courseColor(a.name),
    icon: courseIcon(a.name),
    status: running ? "running" : "stopped",
    error: running ? null : job?.error || tr("It stopped before the syllabus was finished."),
    ...draftProgress(text, a.depth),
    model: (running && job.model) || modelName("syllabus", provider()),
    text,
  };
}

/** Every course still being drafted, oldest first. One whose course is already on the shelf is finished. */
export function listDrafts(): Draft[] {
  const all = readAll();
  if (!all.length) return [];
  const made = new Set(listCourses().map((c) => c.slug));
  return all.filter((a) => !made.has(a.slug)).map(withState);
}

/** Each draft's progress, small enough to ask for every couple of seconds. */
export function draftMarks(drafts = listDrafts()) {
  return drafts.map(({ slug, status, pct, model, text }) => ({ slug, status, pct, model, chars: text.length }));
}

export function getDraft(slug: string): Draft | null {
  return listDrafts().find((d) => d.slug === slug) || null;
}

/** Put a new course's book on the shelf and start drafting it. Throws, in words for the student, if the name can't be used. */
export function createDraft(o: { name: string; request: string; material: string; depth: Depth }): Draft {
  const name = cleanCourseName(o.name);
  const slug = slugify(name);
  if (!slug) throw new Error(tr("Give the course a name with some letters or numbers in it."));
  if (listCourses().some((c) => c.slug === slug) || getDraft(slug) || fileExists(`${COURSES}/${name}`)) throw new Error(tr("\"{name}\" is already on your shelf. Choose another name.", { name }));
  saveAll([...readAll().filter((a) => a.slug !== slug), { slug, name, request: o.request, material: o.material, depth: o.depth, created: new Date().toISOString() }]);
  return runDraft(slug)!;
}

/** Start drafting, or start again after a failure. Does nothing to a draft already under way. The work runs on the server, whoever is watching. */
export function runDraft(slug: string): Draft | null {
  const a = getDraft(slug);
  if (!a || a.status === "running") return a;
  clearJob(draftKey(slug));
  startJob(draftKey(slug), async (send) => {
    const course = await draftSyllabus({
      name: a.name,
      request: a.request,
      material: a.material,
      depth: a.depth in DEPTHS ? a.depth : "standard",
      weeklyHours: getSettings().weeklyHours,
      onModel: (model) => send({ type: "model", model }),
      onText: (text) => send({ type: "text", text }),
    });
    saveAll(readAll().filter((x) => x.slug !== slug));
    // the course is whole without its professor, who arrives a moment after it
    startProfessor(course.slug);
    return { slug: course.slug };
  });
  return getDraft(slug);
}

/** Take a draft that stopped off the shelf. One still being written stays. */
export function removeDraft(slug: string): boolean {
  if (getJob(draftKey(slug))?.status === "running") return false;
  saveAll(readAll().filter((a) => a.slug !== slug));
  clearJob(draftKey(slug));
  return true;
}
