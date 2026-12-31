import { Fragment } from "react";
import { claudeReady } from "@/lib/server/claude";
import Link from "next/link";
import { ApparatusBrief, ModuleBrief } from "@/components/ModuleBrief";
import { ModulePath } from "@/components/ModulePath";
import { CourseCover, shade } from "@/components/Room";
import { ScrollHere } from "@/components/ScrollHere";
import { SheetBooks } from "@/components/SheetBooks";
import { NextLesson } from "@/components/NextLesson";
import { UnlockModule } from "@/components/UnlockModule";
import { getCourse, courseProgress, readFile, isLastLesson, moduleFinished, proctorStatement } from "@/lib/server/vault";
import { moduleIntroduction, moduleReading } from "@/lib/server/reading";
import { courseStanding, capstoneState, lessonStage, Stage } from "@/lib/server/plan";
import { CourseHead } from "@/components/Pause";
import { ProfessorCard } from "@/components/Professor";
import { mayReplace, professorOf } from "@/lib/server/professor";
import { shortName } from "@/lib/professor";
import { currentPlan } from "@/lib/server/plan";
import { allEvents } from "@/lib/server/events";
import { hoursAt } from "@/lib/times";
import { paces } from "@/lib/server/times";
import { parseDoc } from "@/lib/server/frontmatter";
import { renderMarkdown, unboxCallouts } from "@/lib/markdown";
import { assetUrlFor } from "@/lib/server/assets";
import { niceDate } from "@/lib/dates";
import { lessonsDue } from "@/lib/server/ahead";
import { aheadKey, clearJob, getJob, professorKey, unlockKey } from "@/lib/server/jobs";
import { restoreSetAside } from "@/lib/server/generate";
import { msg, tr, trn } from "@/lib/i18n";

const STAGE: Record<Stage, { label: string; cls: string }> = {
  read: { label: msg("To read"), cls: "" },
  exercise: { label: msg("Exercise"), cls: "blue" },
  viva: { label: msg("Viva Voce"), cls: "blue" },
  done: { label: msg("Passed"), cls: "gold" },
};

/** A course, opened from the shelf: a sheet in the course's colour on the touch screen, with its progress bar,
    the Proctor's Statement under it, and each module's menu folding down from the bar.
    `due` is set when no book was picked and the course is there for its next due lesson: the bar opens on that stop
    (`m2`, `capstone`), and there is nothing to close. `stop` is the one asked for by a pill on the quarter's strip. */
export function CoursePanel({ slug, unlock, due, stop }: { slug: string; unlock?: string; due?: string; stop?: string }) {
  let course = getCourse(slug);
  if (!course) return null;
  // an old rewrite that never finished (the server stopped part way) leaves the old lessons set aside: put them back
  const restored = course.modules.filter((m) => !m.lessons.length && getJob(unlockKey(slug, m.number))?.status !== "running" && restoreSetAside(slug, m.number));
  if (restored.length) {
    for (const m of restored) clearJob(unlockKey(slug, m.number));
    course = getCourse(slug)!;
  }
  const events = allEvents();
  const p = courseProgress(course);
  const plan = currentPlan();
  const pace = paces([course], events).get(course.name) ?? null;
  const hasKey = claudeReady();
  // a module with lessons still to be written counts as locked, so the next one doesn't offer to start alongside it
  const firstLocked = course.modules.find((m) => !m.lessons.length || m.planned.length > 0 || getJob(unlockKey(course.slug, m.number))?.status === "running");
  const want = Number(unlock) || null;
  // the syllabus itself is the brief Claude wrote the course from; of it the page shows only the Proctor's Statement
  const proctor = course.syllabusPath ? proctorStatement(parseDoc(readFile(course.syllabusPath)).body) : null;
  const by = professorOf(course);
  const examiner = by ? shortName(by) : tr("the Examiner");
  const meeting = getJob(professorKey(course.slug));
  const finish = plan.finish[`course:${course.slug}`];
  const cap = capstoneState(course, events);
  const standing = courseStanding();
  const laid = standing.laid.some((c) => c.slug === course.slug);
  const finished = standing.finished.some((c) => c.slug === course.slug);

  // the bar opens on a module only when it needs watching: one asked to unlock, or one being written or whose writing stopped
  const startMod = course.modules.find((m) => {
    const st = getJob(unlockKey(course.slug, m.number))?.status;
    return want === m.number || st === "running" || (st && st !== "done" && !m.lessons.length);
  });
  const startOpen = stop ? stop : startMod ? `m${startMod.number}` : due || null;
  const capLabel = cap.state === "passed" ? tr(cap.verdict || "Defended") : cap.state === "ready" ? (cap.attempts ? tr("Back to the bench") : tr("Ready to defend")) : tr("Locked");
  const capBody = course.capstone ? (
    <>
      <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(course.capstone!) }} />
      {cap.state === "locked" && <p className="lbl" style={{ margin: 0 }}>{tr("The Capstone Defence opens when every module is finished. The course is complete only once the Capstone is defended.")}</p>}
      {cap.state === "ready" && (
        <>
          <p className="lbl" style={{ margin: 0 }}>{tr("Every module is finished. Make the Capstone, then bring it to {examiner}. The course is complete once it is defended.", { examiner })}</p>
          <Link className="btn" href={`/capstone/${course.slug}`}>{tr("Defend the Capstone")}</Link>
        </>
      )}
      {cap.state === "passed" && <Link className="btn alt" href={`/capstone/${course.slug}`}>{tr("Read {examiner}'s notes", { examiner })}</Link>}
    </>
  ) : null;
  type Mod = (typeof course.modules)[number];
  const moduleHead = (m: Mod, done: boolean, writing: boolean) => (
    <Fragment key="head">
      <span className={`mnum ${done ? "done" : ""}`}>{m.numeral}</span>
      <span className="grow" style={{ minWidth: 0 }}>
        <b style={{ display: "block" }}>{m.title}</b>
        <span className="lbl">{m.subtitle || (m.lessons.length ? trn(m.lessons.length + m.planned.length, "{n} lesson", "{n} lessons") : tr("Not yet written"))}</span>
      </span>
      {writing ? <span className="pill blue">{tr("Being written")}</span> : m.lessons.length ? <span className="pill">{m.lessons.filter((l) => l.completed).length}/{m.lessons.length + m.planned.length}</span> : <span className="pill">{tr("Locked")}</span>}
    </Fragment>
  );
  // the module's books, at the foot of the course sheet while the module is open
  const bookList = (m: Mod) => {
    const books = moduleReading(course, m);
    return books.length ? <SheetBooks key="books" slug={course.slug} module={m.number} numeral={m.numeral} books={books} /> : null;
  };
  // what to get hold of for the module, from its syllabus callout
  const apparatus = (m: Mod) => (m.apparatus ? <ApparatusBrief md={m.apparatus} /> : null);
  // a written module's menu: its introduction, Apparatus and lessons; its books sit at the foot of the sheet
  const moduleMenu = (m: Mod) => {
    const intro = moduleIntroduction(m);
    return (
      <div key="body">
        {intro?.md && (
          <div className="pad prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(unboxCallouts(intro.md), { assetUrl: assetUrlFor }) }} />
        )}
        {m.apparatus && <div className="pad">{apparatus(m)}</div>}
        {m.lessons.map((l, i) => {
          const st = lessonStage(l, events);
          return (
            <Link key={l.id} href={st === "viva" ? `/viva/${l.id}` : `/lesson/${l.id}`} className="lrow">
              <span className={`stn ${st === "done" ? "done" : ""}`} style={{ width: 22, height: 22, fontSize: 11 }}>{st === "done" ? "✓" : i + 1}</span>
              <span className="grow" style={{ minWidth: 0 }}>
                <b style={{ fontSize: 15 }}>{l.title}</b>
                {m.challenge && isLastLesson(m, l) && <span className="lbl" style={{ display: "block", color: "var(--gold-ink)" }}>{tr("Grand Challenge")}</span>}
                <span className="lbl" style={{ display: "block" }}>
                  {st === "done" ? l.hours : hoursAt(l.hours, pace)} h{l.verdict ? ` · ${tr(l.verdict)}` : plan.finish[l.id] ? tr(" · by {date}", { date: niceDate(plan.finish[l.id]) }) : ""}
                </span>
              </span>
              <span className={`pill ${STAGE[st].cls}`}>{tr(STAGE[st].label)}</span>
            </Link>
          );
        })}
        {m.planned.map((l, i) => {
          const row = { number: l.number, title: l.title, hours: hoursAt(l.hours, pace), challenge: !!m.challenge && i === m.planned.length - 1 };
          const job = i === 0 ? getJob(aheadKey(slug, m.number)) : null;
          const due = i === 0 && (lessonsDue(m) > 0 || job?.status === "running");
          return <NextLesson key={l.number} slug={slug} module={m.number} {...row} due={due} job={due ? job : null} resume={hasKey && !laid} />;
        })}
      </div>
    );
  };

  const sheet = { "--c": course.color, background: `linear-gradient(180deg, ${shade(course.color, 16)}, ${course.color} 140px, ${shade(course.color, -8)})` } as React.CSSProperties;
  return (
    <section className="course-sheet enter" style={sheet} aria-label={course.name}>
      {!due && (
        <>
          <ScrollHere />
          <Link href="/" scroll={false} className="sheet-close" aria-label={tr("Close the course")}>×</Link>
        </>
      )}
      {(() => {
        const cover = <CourseCover color={course.color} icon={course.icon} size={64} />;
        const words = (
          <div className="grow" style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: 28 }}>
              {course.name}
              {laid && <span className="pill paused-pill">{tr("Paused")}</span>}
            </h1>
            <div className="lbl" style={{ fontSize: 13 }}>
              {tr("{done} of {total} lessons passed", { done: p.done, total: p.total })}{course.totalHours ? tr(" · {hours} hours", { hours: course.totalHours }) : ""}{laid ? tr(" · paused: kept whole and out of the plan") : !course.modules.some((m) => m.lessons.length) ? tr(" · unlock Module I to begin") : finish ? tr(" · unlocked lessons done by {niceDate}", { niceDate: niceDate(finish) }) : tr(" · every unlocked lesson is done")}
            </div>
          </div>
        );
        return finished ? (
          <div className="row enter">{cover}{words}</div>
        ) : (
          <div className="enter">
            <CourseHead slug={course.slug} name={course.name} paused={laid} color={course.color} cover={cover}>
              {words}
            </CourseHead>
          </div>
        );
      })()}
      <ModulePath
          initial={startOpen}
          idle={
            <div key="idle">
              <ProfessorCard key={`${course.slug}:${by?.name || ""}`} slug={course.slug} p={by} hasKey={hasKey && !laid && !finished} appointing={meeting?.status === "running"} failed={meeting?.status === "error" ? meeting.error || tr("It stopped part way.") : null} may={!laid && !finished && mayReplace(course)} />
              {proctor && (
              <div className="proctor">
                <div className="kicker">{tr("The Proctor's Statement")}</div>
                <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(proctor) }} />
              </div>
              )}
            </div>
          }
          stops={[
            ...course.modules.map((m, i) => {
              const done = moduleFinished(m);
              const now = !done && (m.lessons.length > 0 || m === firstLocked) && !course.modules.slice(0, i).some((x) => x.lessons.length > 0 && !moduleFinished(x));
              const job = getJob(unlockKey(course.slug, m.number));
              const writing = job?.status === "running";
              // a finished job only matters while the module still has no lessons (it failed or stopped)
              const shown = writing || (job && job.status !== "done" && !m.lessons.length) ? job : null;
              return {
                key: `m${m.number}`,
                label: m.numeral,
                cls: done ? "done" : now ? "now" : "",
                trackDone: done,
                title: tr("Module {numeral}: {title}", { numeral: m.numeral, title: m.title }),
                head: moduleHead(m, done, writing),
                foot: bookList(m),
                body:
                  m.lessons.length > 0 && !writing ? (
                    moduleMenu(m)
                  ) : (
                    <div key="body" className="pad stack">
                      {(m.anchor || m.challenge) && <ModuleBrief anchor={m.anchor} challenge={m.challenge} />}
                      {apparatus(m)}
                      {m === firstLocked || writing ? (
                        <UnlockModule slug={course.slug} module={m.number} numeral={m.numeral} hasKey={hasKey} auto={want === m.number} job={shown} />
                      ) : (
                        <p className="lbl" style={{ margin: 0 }}>{tr("Opens after Module {numeral}.", { numeral: firstLocked?.numeral })}</p>
                      )}
                    </div>
                  ),
              };
            }),
            ...(course.capstone
              ? [
                  {
                    key: "capstone",
                    label: "★",
                    cls: `cap ${cap.state === "passed" ? "done" : cap.state === "ready" ? "now" : ""}`,
                    title: tr("Capstone"),
                    head: (
                      <Fragment key="head">
                        <span className={`mnum ${cap.state === "passed" ? "done" : ""}`}>★</span>
                        <b className="grow">{tr("Capstone")}</b>
                        <span className={`pill ${cap.state === "passed" ? "gold" : ""}`}>{capLabel}</span>
                      </Fragment>
                    ),
                    body: <div key="body" className="pad stack">{capBody}</div>,
                  },
                ]
              : []),
          ]}
        />
    </section>
  );
}
