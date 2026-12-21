import { claudeReady } from "./claude";
import { DAY_LONG, MONTHS, parseYmd, ymd } from "../dates";
import { Session } from "../schedule";
import { getSettings } from "./settings";
import { profile } from "./events";
import { currentPlan } from "./plan";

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
  const d = parseYmd(today);
  return {
    today,
    weekday: DAY_LONG[d.getDay()],
    day: d.getDate(),
    month: MONTHS[d.getMonth()],
    prof: { ...prof, seals: [...prof.seals] },
    next,
    todays,
    upcoming: upcoming.slice(0, 40),
    hasKey: claudeReady(),
    courseCount: plan.courses.length,
    settings: s,
  };
}
