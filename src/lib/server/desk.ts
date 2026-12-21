import { courseHref } from "../links";
import { claudeReady } from "./claude";
import { DAY_LONG, MONTHS, niceDate, parseYmd, ymd } from "../dates";
import { Session } from "../schedule";
import { getSettings } from "./settings";
import { profile } from "./events";
import { currentPlan } from "./plan";

export function sessionHref(s: Session): string {
  if (s.kind === "unlock") return courseHref(s.courseSlug, `&unlock=${s.module}`);
  if (s.kind === "viva") return `/viva/${s.lessonId}`;
  if (s.kind === "defence") return `/capstone/${s.courseSlug}`;
  if (s.kind === "capstone") return courseHref(s.courseSlug, "#capstone");
  return `/lesson/${s.lessonId}`;
}

/** The stop on the course's progress bar that a session belongs to: its module, or the Capstone. */
export function sessionStop(s: Session): string {
  return s.kind === "capstone" || s.kind === "defence" ? "capstone" : `m${s.module}`;
}

export function sessionVerb(s: Session): string {
  if (s.kind === "defence") return "Capstone Defence";
  if (s.kind === "capstone") return s.parts > 1 ? `Capstone work, part ${s.part} of ${s.parts}` : "Capstone work";
  return s.kind === "viva" ? "Viva Voce" : s.kind === "unlock" ? "Unlock module" : s.parts > 1 ? `Study, part ${s.part} of ${s.parts}` : "Read and exercise";
}

export function deskData(now = new Date()) {
  const today = ymd(now);
  const s = getSettings();
  const prof = profile(s.studyDays, today);
  const plan = currentPlan(today);
  const upcoming = plan.sessions;
  const todays = upcoming.filter((x) => x.date === today);
  const next = upcoming[0] || null;
  const h = now.getHours();
  const part = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  let greet: string;
  if (prof.ret.returning) greet = `Welcome back, ${s.name}. The library kept your seat warm. Your plan has been redrawn around today.`;
  else if (!plan.courses.length) greet = `${part}, ${s.name}. Every university starts with one course.`;
  else if (todays.length) greet = `${part}, ${s.name}. A letter is waiting in your pigeonhole.`;
  else if (next) greet = `${part}, ${s.name}. Nothing booked today. Your next session is ${niceDate(next.date)}, but the desk is always open.`;
  else greet = `${part}, ${s.name}. Every lesson is done. Time to unlock the next module or draft a new course.`;
  const d = parseYmd(today);
  return {
    today,
    weekday: DAY_LONG[d.getDay()],
    day: d.getDate(),
    month: MONTHS[d.getMonth()],
    greet,
    prof: { ...prof, seals: [...prof.seals] },
    next,
    todays,
    upcoming: upcoming.slice(0, 40),
    hasKey: claudeReady(),
    courseCount: plan.courses.length,
    settings: s,
  };
}
