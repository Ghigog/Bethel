import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Room } from "@/components/Room";
import { SealShelf } from "@/components/SealShelf";
import { RedrawButton } from "@/components/Rhythm";
import { StudyCalendar, type CalDay } from "@/components/StudyCalendar";
import { Shelf } from "@/components/Shelf";
import { CoursePanel } from "@/components/CoursePanel";
import { DraftPanel, NewCoursePanel } from "@/components/DraftPanel";
import { getDraft } from "@/lib/server/drafts";
import { NEW_COURSE } from "@/lib/links";
import { TermStrip } from "@/components/TermStrip";
import { deskData, sessionStop } from "@/lib/server/desk";
import { termPills } from "@/lib/server/term";
import { allEvents } from "@/lib/server/events";
import { getCourse, listCourses } from "@/lib/server/vault";
import { DAY_LETTER, addDays, parseYmd, weekday } from "@/lib/dates";
import { rankName, SEALS } from "@/lib/game";
import { SIDE_COOKIE } from "@/lib/side";
import { tr } from "@/lib/i18n";

export const dynamic = "force-dynamic";


/** The Study, the app's one main page: your standing, the calendar, the shelf of courses and your seals on the side bar;
    this quarter's study and a course on the touch screen: the one picked from the shelf or the quarter (`?course=`), or
    else the next due lesson's course, open on its module. On a phone the quarter sits at the top of the side bar instead. */
export default async function Study({ searchParams }: { searchParams: Promise<{ course?: string; stop?: string; unlock?: string; new?: string }> }) {
  const q = await searchParams;
  const d = deskData();
  if (!d.settings.onboarded && d.courseCount === 0) redirect("/welcome");
  const s = d.settings;
  const p = d.prof;
  const today = d.today;
  const distinctions = allEvents().filter((e) => e.type === "viva" && e.meta?.verdict === "Pass with Distinction").length;
  const courses = listCourses();
  const hours = Math.round(courses.reduce((a, c) => a + c.modules.flatMap((m) => m.lessons).filter((l) => l.completed).reduce((b, l) => b + l.hours, 0), 0));

  // this week, Monday to Sunday, with what has been stamped so far
  const stampBy = new Map(p.stamps.map((x) => [x.date, x.state]));
  const monday = addDays(today, -((weekday(today) + 6) % 7));
  const week: CalDay[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    const st = stampBy.get(date);
    const mark = st === "gold" ? "gold" : st === "ink" || st === "todayDone" ? "ink" : null;
    return { date, letter: tr(DAY_LETTER[weekday(date)]), wd: weekday(date), mark, today: date === today };
  });

  const year = parseYmd(today).getFullYear();
  // the course picked from the shelf; with none picked, the next due lesson's course, open on that lesson's module
  const course = q.course ? getCourse(q.course) : null;
  // a book just created has no course in it yet: it opens on its draft, which takes the whole touch screen, as the new course screen does
  const draft = q.course && !course ? getDraft(q.course) : null;
  const open = course || draft;
  const starting = !open && !!q.new;
  const due = !open && !starting && d.next ? getCourse(d.next.courseSlug) : null;
  const dueStop = d.next ? sessionStop(d.next) : undefined;
  // a pill on the quarter's strip opens the course on its own module (`?stop=m2`)
  const stop = open && /^(m\d+|capstone)$/.test(q.stop || "") ? q.stop : undefined;

  const pills = termPills(today);
  const shown = open ? { slug: open.slug, stop: stop || null } : due ? { slug: due.slug, stop: dueStop || null } : null;
  const thisTerm = pills.length ? <TermStrip pills={pills} today={today} shown={shown} /> : null;

  return (
    <Room
      name={tr("The Study")}
      doodles="study"
      wide={false}
      quiet
      folded={(await cookies()).get(SIDE_COOKIE)?.value === "folded"}
      top={
        <>
          {thisTerm && (
            <section className="stack only-phone" style={{ gap: 8 }} aria-label={tr("This quarter")}>
              {thisTerm}
            </section>
          )}

          <div className="window stats" aria-label={tr("Your study so far")}>
            <span className="cloud" style={{ top: 22, width: 60 }} aria-hidden="true" />
            <span className="cloud" style={{ top: 70, width: 90, animationDelay: "-12s" }} aria-hidden="true" />
            <span className="cloud" style={{ top: 120, width: 50, animationDelay: "-22s" }} aria-hidden="true" />
            <span className="sunball" aria-hidden="true" />
            <Stat n={p.streak.days} label={tr("day streak")} />
            <Stat n={p.lessonsPassed} label={tr("lessons passed")} />
            <Stat n={distinctions} label={tr("distinctions")} />
            <Stat n={hours} label={tr("hours of study")} />
          </div>
          <div className={`rankline ${p.lapsed ? "lapsed" : ""}`}>
            <b>{rankName(p.rank.rank)}{p.lapsed ? tr(" · lapsed") : ""}</b>
            <div className="bar"><div className="fill" style={{ width: `${p.rank.next ? Math.max(3, p.rank.next.pct) : 100}%` }} /></div>
          </div>

          <StudyCalendar
            day={d.day}
            weekday={d.weekday}
            month={d.month}
            year={year}
            week={week}
            studyDays={s.studyDays}
            weeklyHours={s.weeklyHours}
            studyStart={s.studyStart}
          />

          <Shelf current={open?.slug} shown={(open || due)?.slug} />

          <SealShelf seals={SEALS} earned={p.seals} />
        </>
      }
    >
      <div className="study-col">
        {p.lapsed && (
          <div className="note enter">
            <b>{tr("Your rank has lapsed.")}</b>{" "}{tr("Two weeks went by without your hours. Keep them for one week and it is restored. Nothing you have done is lost.")}</div>
        )}

        {thisTerm && !draft && !starting && (
          <section className="stack only-desk" style={{ gap: 8 }} aria-label={tr("This quarter")}>
            {thisTerm}
          </section>
        )}

        {!d.next && !open && !starting && (
          <div className="panel pad stack enter">
            <div className="title-l">{d.courseCount ? tr("Every lesson is done.") : tr("Every university starts with one course.")}</div>
            <p className="lbl">{d.courseCount ? tr("Pick a course from your shelf to unlock its next module, or draft a new one.") : tr("Name a subject and Claude will draw up the course and its reading list.")}</p>
            {!d.courseCount && <Link href={NEW_COURSE} className="btn">{tr("Found your first course")}</Link>}
          </div>
        )}

        {starting ? (
          <NewCoursePanel />
        ) : draft ? (
          <DraftPanel key={draft.slug} draft={draft} />
        ) : course ? (
          <CoursePanel key={`${course.slug}:${stop || ""}`} slug={course.slug} unlock={q.unlock} stop={stop} />
        ) : (
          <>
            {due && <CoursePanel key={`due:${due.slug}:${dueStop}`} slug={due.slug} due={dueStop} />}
            {courses.length > 0 && <RedrawButton />}
          </>
        )}
      </div>
    </Room>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <div className="pane">
      <span className="stat-pill">
        <b>{n}</b> {label}
      </span>
    </div>
  );
}
