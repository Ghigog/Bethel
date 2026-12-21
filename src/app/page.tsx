import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Room, CourseCover } from "@/components/Room";
import { SealShelf } from "@/components/SealShelf";
import { RedrawButton } from "@/components/Rhythm";
import { StudyCalendar, type CalDay } from "@/components/StudyCalendar";
import { Shelf } from "@/components/Shelf";
import { CoursePanel } from "@/components/CoursePanel";
import { DraftPanel, NewCoursePanel } from "@/components/DraftPanel";
import { getDraft } from "@/lib/server/drafts";
import { NEW_COURSE } from "@/lib/links";
import { deskData, sessionHref, sessionStop, sessionVerb } from "@/lib/server/desk";
import { currentPlan } from "@/lib/server/plan";
import { allEvents } from "@/lib/server/events";
import { getCourse, listCourses } from "@/lib/server/vault";
import { addDays, DAY_SHORT, parseYmd, weekday } from "@/lib/dates";
import { SEALS } from "@/lib/game";
import { SIDE_COOKIE } from "@/lib/side";
import type { Session, Rest } from "@/lib/schedule";

export const dynamic = "force-dynamic";

const LETTERS = ["S", "M", "T", "W", "T", "F", "S"];

/** The Study, the app's one main page: your standing, your seals, the calendar and the shelf of courses on the side bar;
    this week and a course on the touch screen: the book picked from the shelf (`?course=`), or else the next due
    lesson's course, open on its module. On a phone this week sits at the top of the side bar instead. */
export default async function Study({ searchParams }: { searchParams: Promise<{ course?: string; unlock?: string; new?: string }> }) {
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
    return { date, letter: LETTERS[weekday(date)], wd: weekday(date), mark, today: date === today };
  });

  const cards = weekCards(today, s.studyDays);
  const thisWeek = cards.length ? <WeekCards cards={cards} today={today} /> : null;
  const year = parseYmd(today).getFullYear();
  // the course picked from the shelf; with none picked, the next due lesson's course, open on that lesson's module
  const course = q.course ? getCourse(q.course) : null;
  // a book just created has no course in it yet: it opens on its draft, which takes the whole touch screen, as the new course screen does
  const draft = q.course && !course ? getDraft(q.course) : null;
  const open = course || draft;
  const starting = !open && !!q.new;
  const due = !open && !starting && d.next ? getCourse(d.next.courseSlug) : null;
  const dueStop = d.next ? sessionStop(d.next) : undefined;

  return (
    <Room
      name="The Study"
      doodles="study"
      wide={false}
      quiet
      folded={(await cookies()).get(SIDE_COOKIE)?.value === "folded"}
      top={
        <>
          {thisWeek && (
            <section className="stack only-phone" style={{ gap: 8 }} aria-label="This week">
              <div className="room-name ink">This week</div>
              {thisWeek}
            </section>
          )}

          <div className="window stats" aria-label="Your study so far">
            <span className="cloud" style={{ top: 22, width: 60 }} aria-hidden="true" />
            <span className="cloud" style={{ top: 70, width: 90, animationDelay: "-12s" }} aria-hidden="true" />
            <span className="cloud" style={{ top: 120, width: 50, animationDelay: "-22s" }} aria-hidden="true" />
            <span className="sunball" aria-hidden="true" />
            <Stat n={p.streak.days} label="day streak" />
            <Stat n={p.lessonsPassed} label="lessons passed" />
            <Stat n={distinctions} label="distinctions" />
            <Stat n={hours} label="hours of study" />
          </div>
          <div className={`rankline ${p.lapsed ? "lapsed" : ""}`}>
            <b>{p.rank.rank}{p.lapsed ? " · lapsed" : ""}</b>
            <div className="bar"><div className="fill" style={{ width: `${p.rank.next ? Math.max(3, p.rank.next.pct) : 100}%` }} /></div>
            <span className="lbl">{p.rank.next ? `${p.rank.next.have} of ${p.rank.next.need} ${p.rank.next.label} to ${p.rank.next.name}` : "Top of the ladder"}</span>
          </div>

          <SealShelf seals={SEALS} earned={p.seals} />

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
        </>
      }
    >
      <div className="study-col">
        {p.lapsed && (
          <div className="note enter">
            <b>Your rank has lapsed.</b> Two weeks went by without your hours. Keep them for one week and it is restored. Nothing you have done is lost.
          </div>
        )}

        {thisWeek && !draft && !starting && (
          <section className="stack only-desk" style={{ gap: 8 }} aria-label="This week">
            <div className="dayhead">This week</div>
            {thisWeek}
          </section>
        )}

        {!d.next && !open && !starting && (
          <div className="panel pad stack enter">
            <div className="title-l">{d.courseCount ? "Every lesson is done." : "Every university starts with one course."}</div>
            <p className="lbl">{d.courseCount ? "Pick a course from your shelf to unlock its next module, or draft a new one." : "Name a subject and Claude will draw up the course and its reading list."}</p>
            {!d.courseCount && <Link href={NEW_COURSE} className="btn">Found your first course</Link>}
          </div>
        )}

        {starting ? (
          <NewCoursePanel />
        ) : draft ? (
          <DraftPanel key={draft.slug} draft={draft} />
        ) : course ? (
          <CoursePanel key={course.slug} slug={course.slug} unlock={q.unlock} />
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

type Card = { kind: "session"; date: string; s: Session } | { kind: "rest"; date: string; r: Rest };

/** The next seven days: every session, and a card for each course resting on a study day. */
function weekCards(today: string, studyDays: number[]): Card[] {
  const plan = currentPlan(today);
  const end = addDays(today, 6);
  const out: Card[] = plan.sessions.filter((x) => x.date <= end).map((x) => ({ kind: "session" as const, date: x.date, s: x }));
  for (const r of plan.rests) {
    for (let dt = r.from < today ? today : r.from; dt < r.until && dt <= end; dt = addDays(dt, 1)) {
      if (studyDays.includes(weekday(dt))) {
        out.push({ kind: "rest", date: dt, r });
        break;
      }
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.kind === b.kind ? 0 : a.kind === "session" ? -1 : 1)).slice(0, 10);
}

function WeekCards({ cards, today }: { cards: Card[]; today: string }) {
  let first = true;
  return (
    <div className="weekcards">
      {cards.map((c, i) => {
        const dayName = `${DAY_SHORT[weekday(c.date)]} ${parseYmd(c.date).getDate()}`;
        if (c.kind === "rest") {
          const course = getCourse(c.r.courseSlug);
          return (
            <div key={`r${i}`} className="wcard rest">
              <CourseCover color={c.r.color} icon={course?.icon || "book"} size={44} />
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="kicker">{c.date === today ? "Today" : dayName}</div>
                <div className="lbl">{c.r.course} rests · Recovery Period</div>
              </div>
            </div>
          );
        }
        const x = c.s;
        const course = getCourse(x.courseSlug);
        const lead = first && x.date === today;
        first = false;
        return (
          <Link key={`s${i}`} href={sessionHref(x)} className={`wcard ${lead ? "lead" : ""}`} aria-label={`Open: ${x.title}`}>
            <CourseCover color={course?.color || x.color} icon={course?.icon || "book"} size={lead ? 52 : 44} />
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="kicker">{x.date === today ? ["Today", x.course, code(x)].filter(Boolean).join(" · ") : dayName}</div>
              <div className="wtitle">{x.title}</div>
              <div className="lbl">{x.date === today ? "" : `${x.course} · `}{sessionVerb(x)} · {x.minutes} min</div>
            </div>
          </Link>
        );
      })}
    </div>
  );
}

function code(x: Session): string {
  if (x.kind === "unlock") return `Module ${toNum(x.module || 0)}`;
  if (x.kind === "capstone" || x.kind === "defence") return "Capstone";
  if (!x.lessonId) return "";
  const [, m, n] = x.lessonId.split("/");
  return `${m.toUpperCase()}.${n}`;
}

function toNum(n: number) {
  const r: [number, string][] = [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  let out = "";
  for (const [v, s] of r) while (n >= v) { out += s; n -= v; }
  return out;
}
