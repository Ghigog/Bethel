import Link from "next/link";
import { Room } from "@/components/Room";
import { byKind, KIND_NAMES, spell } from "@/lib/times";
import { allEvents } from "@/lib/server/events";
import { allTimes, paces, wholeLessons } from "@/lib/server/times";
import { listCourses } from "@/lib/server/vault";
import { capstoneId } from "@/lib/server/plan";
import { tr } from "@/lib/i18n";

export const dynamic = "force-dynamic";

/** How long the parts of the lessons take: by kind of part, then lesson by lesson. */
export default async function TimesPage({ searchParams }: { searchParams: Promise<{ course?: string }> }) {
  const q = await searchParams;
  const every = allTimes();
  const courses = listCourses().filter((c) => every.some((t) => t.lesson.startsWith(`${c.slug}/`)));
  const course = courses.find((c) => c.slug === q.course) ?? null;
  const times = course ? every.filter((t) => t.lesson.startsWith(`${course.slug}/`)) : every;
  const pace = paces(courses, allEvents());
  const whole = wholeLessons();
  const kinds = byKind(times);
  const lessons = (course ? [course] : courses).flatMap((c) => [
    ...c.modules.flatMap((m) => m.lessons.map((l) => ({ id: l.id, where: `${c.name} · ${m.numeral}.${l.number}`, title: l.title, hours: l.hours as number | null, done: l.completed }))),
    { id: capstoneId(c.slug), where: tr("{name} · Capstone", { name: c.name }), title: c.capstoneTitle || tr("The Final Capstone"), hours: null, done: false },
  ]).map((l) => ({ ...l, parts: times.filter((t) => t.lesson === l.id) })).filter((l) => l.parts.length);

  return (
    <Room
      name={tr("Times")}
      doodles="settings"
      roomy
      top={
        <div className="stack">
          <div className="title-l">{tr("How long each part takes")}</div>
          <div className="lbl">{tr("Only active time counts. After five minutes with no sign of you, the quiet is left out. Work done away from the screen is not seen.")}</div>
          <Link className="btn small alt" style={{ alignSelf: "flex-start" }} href="/settings">{tr("‹ Settings")}</Link>
        </div>
      }
    >
      {!every.length && <div className="note">{tr("Nothing has been measured yet. Open a lesson and work on it, and its times appear here.")}</div>}
      {courses.length > 1 && (
        <nav className="row" style={{ flexWrap: "wrap" }} aria-label={tr("Course")}>
          <Link className={`chip ${course ? "" : "on"}`} href="/times" aria-current={course ? undefined : "page"}>{tr("All courses")}</Link>
          {courses.map((c) => <Link key={c.slug} className={`chip ${course === c ? "on" : ""}`} href={`/times?course=${c.slug}`} aria-current={course === c ? "page" : undefined}>{c.name}</Link>)}
        </nav>
      )}
      {kinds.length > 0 && (
        <section className="panel pad stack times">
          <b style={{ fontSize: 17 }}>{tr("By kind of question")}</b>
          <div className="lbl">{tr("The slowest first. Typical is the middle one of them all, so one odd time does not move it.")}</div>
          <table>
            <thead><tr><th>{tr("Kind")}</th><th>{tr("Typical")}</th><th>{tr("Longest")}</th><th>{tr("Measured")}</th></tr></thead>
            <tbody>
              {kinds.map((k) => (
                <tr key={k.kind}>
                  <td>{tr(k.name)}</td>
                  <td><b>{spell(k.typical)}</b></td>
                  <td>{spell(k.longest.seconds)}{k.parts > 1 && <span className="lbl">{tr(k.longest.title)}</span>}</td>
                  <td>{k.parts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {lessons.length > 0 && (
        <section className="panel pad stack times">
          <b style={{ fontSize: 17 }}>{tr("By lesson")}</b>
          {(course ? [course] : courses).map((c) => {
            const p = pace.get(c.name) ?? null;
            return <div key={c.slug} className="lbl">{c.name}: {p === null ? tr("planned by the estimates, until three lessons have been measured from start to pass.") : p === 1 ? tr("taking about as long as estimated.") : tr("taking about {p} times the estimates, and planned that way.", { p })}</div>;
          })}
          {lessons.map((l) => (
            <details key={l.id} className="module">
              <summary>
                <span className="grow">
                  <b>{l.title}</b>
                  <span className="lbl" style={{ display: "block" }}>{l.where}{l.hours !== null && tr(" · estimate {hours} h", { hours: l.hours })}{!l.done && tr(" · not passed yet")}{l.hours !== null && !whole.has(l.id) && tr(" · begun before measuring, so left out of the pace")}</span>
                </span>
                <span className="pill">{spell(l.parts.reduce((n, t) => n + t.seconds, 0))}</span>
              </summary>
              <div className="pad">
                <table>
                  <thead><tr><th>{tr("Part")}</th><th>{tr("Kind")}</th><th>{tr("Time")}</th></tr></thead>
                  <tbody>{l.parts.map((t) => <tr key={t.part}><td>{tr(t.title)}</td><td>{tr(KIND_NAMES[t.kind] || t.kind)}</td><td>{spell(t.seconds)}</td></tr>)}</tbody>
                </table>
              </div>
            </details>
          ))}
        </section>
      )}
    </Room>
  );
}
