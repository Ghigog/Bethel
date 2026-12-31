import { addDays, ymd } from "../dates";
import { restDays } from "../recovery";
import { buildPlan, PlanTask, Rest, Session } from "../schedule";
import { allEvents, GameEvent } from "./events";
import { getSettings } from "./settings";
import { hoursAt } from "../times";
import { paces } from "./times";
import { Course, courseProgress, Lesson, listCourses, moduleFinished } from "./vault";
import { tr } from "../i18n";

export type Stage = "read" | "exercise" | "viva" | "done";

export function lessonStage(l: Lesson, events: GameEvent[]): Stage {
  if (l.completed) return "done";
  const mine = events.filter((e) => e.lesson === l.id);
  const lastViva = [...mine].reverse().find((e) => e.type === "viva");
  if (lastViva && lastViva.meta?.verdict === "Re-examine") {
    // back to the bench: redo the exercise, then defend again
    const after = mine.filter((e) => e.ts > lastViva.ts);
    return after.some((e) => e.type === "exercise") ? "viva" : "exercise";
  }
  if (mine.some((e) => e.type === "exercise")) return "viva";
  if (mine.some((e) => e.type === "read")) return "exercise";
  return "read";
}

export function capstoneId(slug: string): string {
  return `${slug}/capstone`;
}

/** Every module in the syllabus written and every lesson passed: the course's work is done but for the Capstone. */
export function modulesComplete(c: Course): boolean {
  return c.modules.length > 0 && c.modules.every(moduleFinished);
}

export type CapstoneState = { state: "none" | "locked" | "ready" | "passed"; verdict: string | null; attempts: number };

/** The Capstone opens when the last module is finished, and the course is complete only once it is defended. */
export function capstoneState(c: Course, events: GameEvent[]): CapstoneState {
  if (!c.capstone) return { state: "none", verdict: null, attempts: 0 };
  const mine = events.filter((e) => e.type === "capstone" && e.course === c.name);
  const last = mine[mine.length - 1];
  const verdict = last?.meta?.verdict ? String(last.meta.verdict) : c.capstoneVerdict;
  if (mine.some((e) => e.meta?.verdict && e.meta.verdict !== "Re-examine") || (c.capstoneVerdict && c.capstoneVerdict !== "Re-examine")) return { state: "passed", verdict, attempts: mine.length };
  return { state: modulesComplete(c) ? "ready" : "locked", verdict: verdict || null, attempts: mine.length };
}

/** Hours the plan sets aside for the Capstone work: about a tenth of the course, within reason. */
export function capstoneHours(c: Course): number {
  return Math.min(20, Math.max(4, Math.round((c.totalHours || 80) * 0.1)));
}

/** Is the course's work over? Its Capstone defended, or every module finished where the syllabus sets no Capstone. */
export function courseFinished(c: Course, events: GameEvent[]): boolean {
  return c.capstone ? capstoneState(c, events).state === "passed" : modulesComplete(c);
}

/** Where each course stands: open (in the plan), paused (kept whole, out of the plan; stored as laidDown) or finished. */
export function courseStanding(courses = listCourses(), events = allEvents()): { open: Course[]; laid: Course[]; finished: Course[] } {
  const down = new Set(getSettings().laidDown);
  const out = { open: [] as Course[], laid: [] as Course[], finished: [] as Course[] };
  for (const c of courses) (courseFinished(c, events) ? out.finished : down.has(c.name) ? out.laid : out.open).push(c);
  return out;
}

/** The courses the plan draws from, in rotation order: everything not paused. */
export function orderedCourses(courses = listCourses()): Course[] {
  const s = getSettings();
  courses = courses.filter((c) => !s.laidDown.includes(c.name));
  const active = s.activeCourses.length ? courses.filter((c) => s.activeCourses.includes(c.name)) : courses;
  if (s.activeCourses.length) return [...active].sort((a, b) => s.activeCourses.indexOf(a.name) - s.activeCourses.indexOf(b.name));
  return [...active].sort((a, b) => courseProgress(b).done - courseProgress(a).done || a.name.localeCompare(b.name));
}

export function courseQueue(c: Course, events: GameEvent[], /** the student's measured pace in this course */ pace: number | null = null): PlanTask[] {
  const q: PlanTask[] = [];
  const base = { course: c.name, courseSlug: c.slug, color: c.color };
  let lastWithLessons = 0;
  let prev: Lesson | null = null;
  for (const m of c.modules) {
    if (m.lessons.length) lastWithLessons = m.number;
    for (const l of m.lessons) {
      const before = prev;
      prev = l;
      const st = lessonStage(l, events);
      if (st === "done") continue;
      const studyHours = Math.max(0.5, hoursAt(l.hours, pace) - 0.5);
      if (st === "read" || st === "exercise")
        q.push({
          ...base, kind: "study", lessonId: l.id, module: m.number, title: l.title,
          hours: st === "read" ? studyHours : Math.max(0.5, +(studyHours * 0.6).toFixed(2)),
          restDays: restDays(l.recoveryHours),
          // not begun yet: wait out the Recovery Period of the lesson before it
          ...(st === "read" && before ? notBefore(before, events) : {}),
        });
      // the exercise is already done: the Viva still waits for the night after it
      const worked = st === "viva" ? [...events].reverse().find((e) => e.lesson === l.id && e.type === "exercise") : null;
      q.push({ ...base, kind: "viva", lessonId: l.id, module: m.number, title: l.title, hours: 0.5, ...(worked ? { notBefore: addDays(worked.ts.slice(0, 10), 1) } : {}) });
    }
    // lessons still to be written have their place in the plan too, under the ids they will have
    for (const l of m.planned) {
      const task = { ...base, lessonId: `${c.slug}/${m.numeral.toLowerCase()}/${l.number}`, module: m.number, title: l.title };
      q.push({ ...task, kind: "study", hours: Math.max(0.5, hoursAt(l.hours, pace) - 0.5) }, { ...task, kind: "viva", hours: 0.5 });
    }
  }
  const cap = capstoneState(c, events);
  if (cap.state === "ready") {
    const id = capstoneId(c.slug);
    q.push({ ...base, kind: "capstone", lessonId: id, module: c.modules.length + 1, title: c.capstoneTitle || tr("The Final Capstone"), hours: capstoneHours(c) });
    q.push({ ...base, kind: "defence", lessonId: id, module: c.modules.length + 1, title: c.capstoneTitle || tr("The Final Capstone"), hours: 0.75 });
  }
  const next = c.modules.find((m) => m.number > lastWithLessons && m.lessons.length === 0);
  if (next) q.push({ ...base, kind: "unlock", lessonId: null, module: next.number, title: tr("Module {numeral}: {title}", { numeral: next.numeral, title: next.title }), hours: 0.25 });
  return q;
}

/** If the lesson before was worked recently, its Recovery Period may still be running. */
function notBefore(before: Lesson, events: GameEvent[]): { notBefore?: string; restAfter?: { title: string; from: string } } {
  const days = restDays(before.recoveryHours);
  if (!days) return {};
  const worked = [...events].reverse().find((e) => e.lesson === before.id && e.type === "exercise");
  const day = worked?.ts.slice(0, 10);
  return day ? { notBefore: addDays(day, days), restAfter: { title: before.title, from: addDays(day, 1) } } : {};
}

/** Is a lesson still inside the Recovery Period of the one before it? Advice for the reader, never a lock. */
export function restingUntil(c: Course, lessonId: string, events: GameEvent[], today = ymd(new Date())): { until: string; text: string | null; after: string } | null {
  const all = c.modules.flatMap((m) => m.lessons);
  const i = all.findIndex((l) => l.id === lessonId);
  if (i <= 0) return null;
  const nb = notBefore(all[i - 1], events).notBefore;
  return nb && nb > today ? { until: nb, text: all[i - 1].recoveryText, after: all[i - 1].title } : null;
}

export function currentPlan(today = ymd(new Date())): { sessions: Session[]; finish: Record<string, string>; rests: Rest[]; courses: Course[] } {
  const s = getSettings();
  const courses = listCourses();
  const events = allEvents();
  const ordered = orderedCourses(courses);
  const pace = paces(ordered, events);
  const queues = ordered.map((c) => courseQueue(c, events, pace.get(c.name))).filter((q) => q.length);
  const plan = buildPlan({ today, studyDays: s.studyDays, weeklyHours: s.weeklyHours, queues });
  return { ...plan, courses };
}
