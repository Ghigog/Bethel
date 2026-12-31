import { addDays, weekday, ymd } from "../dates";
import type { TermPill } from "../term";
import { sessionStop, sessionVerb } from "./desk";
import { allEvents, GameEvent } from "./events";
import { capstoneId, currentPlan } from "./plan";
import { getSettings } from "./settings";
import { Course } from "./vault";
import { tr } from "../i18n";

/** Everything the strip at the top of the Study shows, oldest first: what was done on each day so far, then every session
    the plan holds, with a pill for each Recovery Period that falls on a study day. The plan is always drawn from today,
    so a day that went by without study leaves no pill. */
export function termPills(today = ymd(new Date())): TermPill[] {
  const plan = currentPlan(today);
  const { studyDays } = getSettings();
  const icon = new Map(plan.courses.map((c) => [c.slug, c.icon]));
  const ahead: TermPill[] = plan.sessions.map((s) => ({
    key: `${s.date}|${s.courseSlug}|${s.kind}|${s.lessonId ?? s.module}`,
    kind: "session",
    date: s.date,
    slug: s.courseSlug,
    stop: sessionStop(s),
    course: s.course,
    color: s.color,
    icon: icon.get(s.courseSlug) || "book",
    title: s.title,
    what: `${s.kind === "study" && s.parts > 1 ? tr("Part {part} of {parts}", { part: s.part, parts: s.parts }) : sessionVerb(s)} · ${s.minutes} min`,
  }));
  for (const r of plan.rests) {
    for (let date = r.from < today ? today : r.from; date < r.until; date = addDays(date, 1)) {
      if (!studyDays.includes(weekday(date))) continue;
      ahead.push({ key: `${date}|${r.courseSlug}|rest`, kind: "rest", date, slug: r.courseSlug, stop: null, course: r.course, color: r.color, icon: icon.get(r.courseSlug) || "book", title: tr("{course} rests", { course: r.course }), what: tr("Recovery Period") });
      break;
    }
  }
  // a stable sort: sessions keep the plan's order within a day, with the rests after them
  ahead.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return [...donePills(plan.courses, allEvents()), ...ahead];
}

/** One pill for each lesson worked on in a day, saying how far it got, and one for a module's books read that day. */
export function donePills(courses: Course[], events: GameEvent[]): TermPill[] {
  const byName = new Map(courses.map((c) => [c.name, c]));
  const out = new Map<string, TermPill>();
  for (const e of events) {
    const c = e.course ? byName.get(e.course) : null;
    if (!c) continue;
    const date = e.ts.slice(0, 10);
    const base = { kind: "done" as const, date, slug: c.slug, course: c.name, color: c.color, icon: c.icon };
    // a later step the same day takes over the pill, which moves to where that step falls
    const put = (id: string, rest: { stop: string | null; title: string; what: string }) => {
      const key = `${date}|${c.slug}|done|${id}`;
      out.delete(key);
      out.set(key, { key, ...base, ...rest });
    };
    if (e.type === "read" || e.type === "exercise" || e.type === "viva") {
      const m = c.modules.find((x) => x.lessons.some((l) => l.id === e.lesson));
      const l = m?.lessons.find((x) => x.id === e.lesson);
      if (m && l) put(l.id, { stop: `m${m.number}`, title: l.title, what: e.type === "read" ? tr("Read") : e.type === "exercise" ? tr("Exercise done") : tr(String(e.meta?.verdict || "Viva Voce")) });
    } else if (e.type === "capstone" && e.lesson === capstoneId(c.slug) && !e.meta?.noCapstone) {
      put("capstone", { stop: "capstone", title: c.capstoneTitle || tr("The Final Capstone"), what: tr(String(e.meta?.verdict || "Capstone Defence")) });
    } else if (e.type === "reading") {
      const m = c.modules.find((x) => x.number === e.meta?.module);
      if (m) put(`books|${m.number}`, { stop: `m${m.number}`, title: tr("Module {numeral}: {title}", { numeral: m.numeral, title: m.title }), what: tr("Books read") });
    } else if (e.type === "created") {
      put("created", { stop: null, title: c.name, what: tr("Course created") });
    }
  }
  return [...out.values()];
}
