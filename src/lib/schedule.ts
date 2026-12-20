import { addDays, weekday } from "./dates";

/* HORARIUM, done by the app itself: deterministic, always drawn from today,
   so nothing is ever "behind". Pure function: easy to test. */

/* "capstone" is the work on the Final Capstone, "defence" its examination. */
export type TaskKind = "study" | "viva" | "unlock" | "capstone" | "defence";

export type PlanTask = {
  course: string;
  courseSlug: string;
  color: string;
  kind: TaskKind;
  lessonId: string | null;
  module: number;
  title: string;
  hours: number;
  /** Recovery Period: whole days the next lesson in this course waits once this study is finished. */
  restDays?: number;
  /** Earliest day this task may be planned (a Recovery Period already running). */
  notBefore?: string;
  /** The lesson whose Recovery Period `notBefore` comes from, and the first day of that rest. */
  restAfter?: { title: string; from: string };
};

/** A stretch of rest the plan keeps between two lessons. `until` is the first day study may resume. */
export type Rest = { course: string; courseSlug: string; color: string; after: string; from: string; until: string };

export type Session = PlanTask & { date: string; minutes: number; part: number; parts: number };

export type PlanInput = {
  today: string;
  studyDays: number[];
  weeklyHours: number;
  queues: PlanTask[][]; // one ordered queue per active course, in rotation order
  horizonDays?: number;
};

const MIN_SLOT = 0.25; // hours

export function buildPlan(input: PlanInput): { sessions: Session[]; finish: Record<string, string>; rests: Rest[] } {
  const days = input.studyDays.length ? [...new Set(input.studyDays)] : [1, 3, 6];
  const perDay = Math.max(0.5, input.weeklyHours / days.length);
  const queues = input.queues.map((q) => q.map((t) => ({ ...t, left: t.hours, parts: Math.max(1, Math.ceil(t.hours / perDay - 1e-9)), part: 0 })));
  const sessions: Session[] = [];
  const finish: Record<string, string> = {};
  // a viva waits until the day after its lesson's study is finished (overnight recovery)
  const studyDone: Record<string, string> = {};
  // Recovery Period: the day a course may start its next lesson, per queue
  const readyFrom: (string | null)[] = queues.map(() => null);
  const rests: Rest[] = [];
  for (const q of queues)
    for (const t of q)
      if (t.kind === "study" && t.restAfter && t.notBefore && t.notBefore > input.today && t.restAfter.from < t.notBefore)
        rests.push({ course: t.course, courseSlug: t.courseSlug, color: t.color, after: t.restAfter.title, from: t.restAfter.from, until: t.notBefore });
  let dayIndex = 0;
  const horizon = input.horizonDays ?? 730;
  for (let i = 0; i < horizon && queues.some((q) => q.length); i++) {
    const date = addDays(input.today, i);
    if (!days.includes(weekday(date))) continue;
    let cap = perDay;
    const n = queues.length;
    for (let k = 0; k < n && cap >= MIN_SLOT; k++) {
      const qi = (dayIndex + k) % n;
      const q = queues[qi];
      while (q.length && cap >= MIN_SLOT) {
        const t = q[0];
        if ((t.kind === "viva" || t.kind === "defence") && t.lessonId && studyDone[t.lessonId] === date) break;
        // a new lesson waits out the Recovery Period of the one before it; the hours go to another course
        if (t.part === 0 && t.notBefore && date < t.notBefore) break;
        if (t.kind === "study" && t.part === 0 && readyFrom[qi] && date < readyFrom[qi]!) break;
        let take = Math.min(t.left, cap);
        if (t.left - take < MIN_SLOT) take = t.left; // don't leave a crumb for another day
        t.left = +(t.left - take).toFixed(3);
        t.part++;
        cap = Math.max(0, +(cap - take).toFixed(3));
        sessions.push({
          course: t.course, courseSlug: t.courseSlug, color: t.color, kind: t.kind, lessonId: t.lessonId, module: t.module,
          title: t.title, hours: t.hours, date, minutes: Math.round(take * 60), part: t.part, parts: Math.max(t.parts, t.part),
        });
        if (t.left <= 1e-6) {
          q.shift();
          finish[`course:${t.courseSlug}`] = date;
          if (t.lessonId) {
            if (t.kind === "capstone") studyDone[t.lessonId] = date;
            if (t.kind === "study") {
              studyDone[t.lessonId] = date;
              if (t.restDays && t.restDays > 0) {
                readyFrom[qi] = addDays(date, t.restDays);
                if (t.restDays > 1) rests.push({ course: t.course, courseSlug: t.courseSlug, color: t.color, after: t.title, from: addDays(date, 1), until: readyFrom[qi]! });
              }
            }
            finish[t.lessonId] = date;
          }
        } else break; // continue this task on the next study day
      }
    }
    dayIndex++;
  }
  // fix up "part x of y" now that we know the real split
  const counts = new Map<string, number>();
  for (const s of sessions) counts.set(key(s), (counts.get(key(s)) || 0) + 1);
  for (const s of sessions) s.parts = counts.get(key(s))!;
  return { sessions, finish, rests };
}

function key(s: PlanTask) {
  return `${s.courseSlug}|${s.kind}|${s.lessonId}|${s.module}`;
}
