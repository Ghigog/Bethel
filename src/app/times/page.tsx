import Link from "next/link";
import { Room } from "@/components/Room";
import { byKind, KIND_NAMES, spell } from "@/lib/times";
import { allEvents } from "@/lib/server/events";
import { allTimes, paces, wholeLessons } from "@/lib/server/times";
import { listCourses } from "@/lib/server/vault";
import { capstoneId } from "@/lib/server/plan";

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
    { id: capstoneId(c.slug), where: `${c.name} · Capstone`, title: c.capstoneTitle || "The Final Capstone", hours: null, done: false },
  ]).map((l) => ({ ...l, parts: times.filter((t) => t.lesson === l.id) })).filter((l) => l.parts.length);

  return (
    <Room
      name="Times"
      doodles="settings"
      roomy
      top={
        <div className="stack">
          <div className="title-l">How long each part takes</div>
          <div className="lbl">Only active time counts. After five minutes with no sign of you, the quiet is left out. Work done away from the screen is not seen.</div>
          <Link className="btn small alt" style={{ alignSelf: "flex-start" }} href="/settings">‹ Settings</Link>
        </div>
      }
    >
      {!every.length && <div className="note">Nothing has been measured yet. Open a lesson and work on it, and its times appear here.</div>}
      {courses.length > 1 && (
        <nav className="row" style={{ flexWrap: "wrap" }} aria-label="Course">
          <Link className={`chip ${course ? "" : "on"}`} href="/times" aria-current={course ? undefined : "page"}>All courses</Link>
          {courses.map((c) => <Link key={c.slug} className={`chip ${course === c ? "on" : ""}`} href={`/times?course=${c.slug}`} aria-current={course === c ? "page" : undefined}>{c.name}</Link>)}
        </nav>
      )}
      {kinds.length > 0 && (
        <section className="panel pad stack times">
          <b style={{ fontSize: 17 }}>By kind of question</b>
          <div className="lbl">The slowest first. Typical is the middle one of them all, so one odd time does not move it.</div>
          <table>
            <thead><tr><th>Kind</th><th>Typical</th><th>Longest</th><th>Measured</th></tr></thead>
            <tbody>
              {kinds.map((k) => (
                <tr key={k.kind}>
                  <td>{k.name}</td>
                  <td><b>{spell(k.typical)}</b></td>
                  <td>{spell(k.longest.seconds)}{k.parts > 1 && <span className="lbl">{k.longest.title}</span>}</td>
                  <td>{k.parts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {lessons.length > 0 && (
        <section className="panel pad stack times">
          <b style={{ fontSize: 17 }}>By lesson</b>
          {(course ? [course] : courses).map((c) => {
            const p = pace.get(c.name) ?? null;
            return <div key={c.slug} className="lbl">{c.name}: {p === null ? "planned by the estimates, until three lessons have been measured from start to pass." : p === 1 ? "taking about as long as estimated." : `taking about ${p} times the estimates, and planned that way.`}</div>;
          })}
          {lessons.map((l) => (
            <details key={l.id} className="module">
              <summary>
                <span className="grow">
                  <b>{l.title}</b>
                  <span className="lbl" style={{ display: "block" }}>{l.where}{l.hours !== null && ` · estimate ${l.hours} h`}{!l.done && " · not passed yet"}{l.hours !== null && !whole.has(l.id) && " · begun before measuring, so left out of the pace"}</span>
                </span>
                <span className="pill">{spell(l.parts.reduce((n, t) => n + t.seconds, 0))}</span>
              </summary>
              <div className="pad">
                <table>
                  <thead><tr><th>Part</th><th>Kind</th><th>Time</th></tr></thead>
                  <tbody>{l.parts.map((t) => <tr key={t.part}><td>{t.title}</td><td>{KIND_NAMES[t.kind] || t.kind}</td><td>{spell(t.seconds)}</td></tr>)}</tbody>
                </table>
              </div>
            </details>
          ))}
        </section>
      )}
    </Room>
  );
}
