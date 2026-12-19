import { claudeReady } from "@/lib/server/claude";
import Link from "next/link";
import { ModuleBrief } from "@/components/ModuleBrief";
import { ModulePath } from "@/components/ModulePath";
import { notFound } from "next/navigation";
import { Room, CourseCover } from "@/components/Room";
import { Shelf } from "../Shelf";
import { UnlockModule } from "@/components/UnlockModule";
import { readingSummary, getCourse, courseProgress, readFile } from "@/lib/server/vault";
import { moduleBooks, moduleIntroduction, uniqueBooks } from "@/lib/server/reading";
import { courseStanding, OPEN_COURSE_LIMIT, capstoneState, lessonStage, Stage } from "@/lib/server/plan";
import { CourseHead } from "@/components/Pause";
import { currentPlan } from "@/lib/server/plan";
import { allEvents } from "@/lib/server/events";
import { parseDoc } from "@/lib/server/frontmatter";
import { renderMarkdown, unboxCallouts } from "@/lib/markdown";
import { assetUrlFor } from "@/lib/server/assets";
import { niceDate } from "@/lib/dates";
import { clearJob, getJob, unlockKey } from "@/lib/server/jobs";
import { restoreSetAside } from "@/lib/server/generate";

export const dynamic = "force-dynamic";

const STAGE: Record<Stage, { label: string; cls: string }> = {
  read: { label: "To read", cls: "" },
  exercise: { label: "Exercise", cls: "blue" },
  viva: { label: "Viva Voce", cls: "blue" },
  done: { label: "Passed", cls: "gold" },
};

export default async function CoursePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ unlock?: string }> }) {
  const { slug } = await params;
  const { unlock } = await searchParams;
  let course = getCourse(slug);
  if (!course) notFound();
  // an old rewrite that never finished (the server stopped part way) leaves the old lessons set aside: put them back
  const restored = course.modules.filter((m) => !m.lessons.length && getJob(unlockKey(slug, m.number))?.status !== "running" && restoreSetAside(slug, m.number));
  if (restored.length) {
    for (const m of restored) clearJob(unlockKey(slug, m.number));
    course = getCourse(slug)!;
  }
  const events = allEvents();
  const p = courseProgress(course);
  const plan = currentPlan();
  const hasKey = claudeReady();
  // a module still being written counts as locked, so the next one doesn't offer to start alongside it
  const firstLocked = course.modules.find((m) => !m.lessons.length || getJob(unlockKey(course.slug, m.number))?.status === "running");
  const want = Number(unlock) || null;
  const syllabus = course.syllabusPath ? renderMarkdown(parseDoc(readFile(course.syllabusPath)).body, { assetUrl: assetUrlFor }) : null;
  const finish = plan.finish[`course:${course.slug}`];
  const cap = capstoneState(course, events);
  const reading = readingSummary(course);
  // Lectio: each module's References (the reading that is counted), one title per book, and how many
  // more books its lessons quote; those are listed in full on the module's reading page
  const lectio = course.modules
    .map((m) => {
      const refs = uniqueBooks(m.references.map((r) => r.text));
      const more = moduleBooks(m).filter((b) => !refs.some((r) => r.key === b.key)).length;
      return { m, titles: refs.map((r) => r.title), more };
    })
    .filter((x) => x.titles.length || x.more);
  const standing = courseStanding();
  const laid = standing.laid.some((c) => c.slug === course.slug);
  const finished = standing.finished.some((c) => c.slug === course.slug);

  const capLabel = cap.state === "passed" ? cap.verdict || "Defended" : cap.state === "ready" ? (cap.attempts ? "Back to the bench" : "Ready to defend") : "Locked";
  const capBody = course.capstone ? (
    <>
      <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(course.capstone!) }} />
      {cap.state === "locked" && <p className="lbl" style={{ margin: 0 }}>The Capstone Defence opens when every module is finished. The course is complete only once the Capstone is defended.</p>}
      {cap.state === "ready" && (
        <>
          <p className="lbl" style={{ margin: 0 }}>Every module is finished. Make the Capstone, then bring it to the Examiner. The course is complete once it is defended.</p>
          <Link className="btn" href={`/capstone/${course.slug}`}>Defend the Capstone</Link>
        </>
      )}
      {cap.state === "passed" && <Link className="btn alt" href={`/capstone/${course.slug}`}>Read the Examiner's notes</Link>}
    </>
  ) : null;
  type Mod = (typeof course.modules)[number];
  const moduleHead = (m: Mod, done: boolean, writing: boolean) => (
    <>
      <span className={`mnum ${done ? "done" : ""}`}>{m.numeral}</span>
      <span className="grow" style={{ minWidth: 0 }}>
        <b style={{ display: "block" }}>{m.title}</b>
        <span className="lbl">{m.subtitle || (m.lessons.length ? `${m.lessons.length} lessons` : "Not yet written")}</span>
      </span>
      {writing ? <span className="pill blue">Being written</span> : m.lessons.length ? <span className="pill">{m.lessons.filter((l) => l.completed).length}/{m.lessons.length}</span> : <span className="pill">Locked</span>}
    </>
  );
  // a written module's menu: its introduction, its lessons and its reading (in its chip and under the progress bar)
  const moduleMenu = (m: Mod) => {
    const intro = moduleIntroduction(m);
    return (
      <div>
        {intro?.md && (
          <div className="pad prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(unboxCallouts(intro.md), { assetUrl: assetUrlFor }) }} />
        )}
        {m.lessons.map((l) => {
          const st = lessonStage(l, events);
          return (
            <Link key={l.id} href={st === "viva" ? `/viva/${l.id}` : `/lesson/${l.id}`} className="lrow">
              <span className={`stn ${st === "done" ? "done" : ""}`} style={{ width: 22, height: 22, fontSize: 11 }}>{st === "done" ? "✓" : l.number}</span>
              <span className="grow" style={{ minWidth: 0 }}>
                <b style={{ fontSize: 15 }}>{l.title}</b>
                {m.challenge && l === m.lessons[m.lessons.length - 1] && <span className="lbl" style={{ display: "block", color: "var(--gold-ink)" }}>Grand Challenge</span>}
                <span className="lbl" style={{ display: "block" }}>
                  {l.hours} h{l.verdict ? ` · ${l.verdict}` : plan.finish[l.id] ? ` · by ${niceDate(plan.finish[l.id])}` : ""}
                </span>
              </span>
              <span className={`pill ${STAGE[st].cls}`}>{STAGE[st].label}</span>
            </Link>
          );
        })}
        {m.references.length > 0 && (
          <Link href={`/reading/${course.slug}/${m.number}`} className="lrow">
            <span className="stn" style={{ width: 22, height: 22, fontSize: 11 }}>¶</span>
            <span className="grow" style={{ minWidth: 0 }}>
              <b style={{ fontSize: 15 }}>Reading</b>
              <span className="lbl" style={{ display: "block" }}>{m.references.filter((r) => r.state === "read").length} of {m.references.length} references read</span>
            </span>
            <span className="pill">Lectio</span>
          </Link>
        )}
      </div>
    );
  };

  return (
    <Room
      name="The Library"
      doodles="library"
      top={<Shelf current={course.slug} />}
    >
      {(() => {
        const cover = <CourseCover color={course.color} icon={course.icon} size={64} />;
        const words = (
          <div className="grow" style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: 28 }}>
              {course.name}
              {laid && <span className="pill paused-pill">Paused</span>}
            </h1>
            <div className="lbl" style={{ fontSize: 13 }}>
              {p.done} of {p.total} lessons passed{course.totalHours ? ` · ${course.totalHours} hours` : ""}
              {laid ? " · paused: kept whole and out of the plan" : finish ? ` · unlocked lessons done by ${niceDate(finish)}` : p.total ? " · every unlocked lesson is done" : " · unlock Module I to begin"}
            </div>
          </div>
        );
        return finished ? (
          <div className="row enter">{cover}{words}</div>
        ) : (
          <div className="enter">
            <CourseHead slug={course.slug} name={course.name} paused={laid} crowded={standing.open.length >= OPEN_COURSE_LIMIT} color={course.color} cover={cover}>
              {words}
            </CourseHead>
          </div>
        );
      })()}
      <div className="panel timeline enter">
        <ModulePath
          stops={[
            ...course.modules.map((m, i) => {
              const done = m.lessons.length > 0 && m.lessons.every((l) => l.completed);
              const now = !done && (m.lessons.length > 0 ? m.lessons.some((l) => !l.completed) : m === firstLocked) && !course.modules.slice(0, i).some((x) => x.lessons.some((l) => !l.completed));
              const writing = getJob(unlockKey(course.slug, m.number))?.status === "running";
              return {
                key: `m${m.number}`,
                label: m.numeral,
                cls: done ? "done" : now ? "now" : "",
                trackDone: done,
                title: `Module ${m.numeral}: ${m.title}`,
                head: moduleHead(m, done, writing),
                body:
                  m.lessons.length > 0 && !writing ? (
                    moduleMenu(m)
                  ) : (
                    <div className="pad stack">
                      {(m.anchor || m.challenge) && <ModuleBrief anchor={m.anchor} challenge={m.challenge} />}
                      <a className="lbl" href={`#module-${m.number}`} style={{ margin: 0 }}>
                        {writing ? "Being written now. Follow it below." : m === firstLocked ? `Unlock Module ${m.numeral} below.` : `Opens after Module ${firstLocked?.numeral}.`}
                      </a>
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
                    title: "Capstone",
                    head: (
                      <>
                        <span className={`mnum ${cap.state === "passed" ? "done" : ""}`}>★</span>
                        <b className="grow">Capstone</b>
                        <span className={`pill ${cap.state === "passed" ? "gold" : ""}`}>{capLabel}</span>
                      </>
                    ),
                    body: <div className="pad stack">{capBody}</div>,
                  },
                ]
              : []),
          ]}
        />
      </div>
      <div className="stack modules">
        {course.modules.map((m, i) => {
          const done = m.lessons.length > 0 && m.lessons.every((l) => l.completed);
          const job = getJob(unlockKey(course.slug, m.number));
          const writing = job?.status === "running";
          // a finished job only matters while the module still has no lessons (it failed or stopped)
          const shown = writing || (job && job.status !== "done" && !m.lessons.length) ? job : null;
          const open = want === m.number || writing || !!shown || (!want && m.lessons.some((l) => !l.completed));
          return (
            <details key={m.number} id={`module-${m.number}`} className="module enter" open={open} style={{ "--sd": `${0.04 * i}s` } as React.CSSProperties}>
              <summary>{moduleHead(m, done, writing)}</summary>
              {m.lessons.length > 0 && !writing ? (
                moduleMenu(m)
              ) : (
                <div className="pad stack">
                  {(m.anchor || m.challenge) && <ModuleBrief anchor={m.anchor} challenge={m.challenge} />}
                  {m === firstLocked || writing ? (
                    <UnlockModule slug={course.slug} module={m.number} numeral={m.numeral} hasKey={hasKey} auto={want === m.number} job={shown} />
                  ) : (
                    <p className="lbl" style={{ margin: 0 }}>Opens after Module {firstLocked?.numeral}.</p>
                  )}
                </div>
              )}
            </details>
          );
        })}
      </div>
      <div className="stack">
        {lectio.length > 0 && (
          <div className="panel pad stack enter" id="lectio" style={{ gap: 4 }}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <div className="kicker">Lectio</div>
              {reading.total > 0 && <span className="pill">{reading.read} of {reading.total} read</span>}
            </div>
            <p className="lbl" style={{ margin: 0 }}>Each module's reading, always open. Read ahead, or come back to it at any time.</p>
            {lectio.map(({ m, titles, more }) => (
              <Link key={m.number} href={`/reading/${course.slug}/${m.number}`} className="lrow">
                <span className="stn" style={{ width: 22, height: 22, fontSize: 11 }}>{m.numeral}</span>
                <span className="grow" style={{ minWidth: 0 }}>
                  <b style={{ fontSize: 15 }}>{m.title}</b>
                  <span className="lbl" style={{ display: "block" }}>
                    {[titles.join(" · "), more ? `${titles.length ? "and " : ""}${more} more ${more === 1 ? "book" : "books"} quoted in the lessons` : ""].filter(Boolean).join(", ")}
                  </span>
                </span>
                {m.references.length > 0 && <span className="pill">{m.references.filter((r) => r.state === "read").length}/{m.references.length}</span>}
              </Link>
            ))}
            {reading.total > 0 && <div className="lbl">{reading.through.length ? `Read through: ${reading.through.join(", ")}.` : "No book read through yet. A book is read through when every reference to it in the course is read."}</div>}
          </div>
        )}

        {course.capstone && (
          <div className="panel pad stack enter" id="capstone">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <div className="kicker">Capstone</div>
              <span className={`pill ${cap.state === "passed" ? "gold" : ""}`}>{capLabel}</span>
            </div>
            {capBody}
          </div>
        )}

        {syllabus && (
          <details className="module">
            <summary>
              <span className="mnum">§</span>
              <b className="grow">The Grand Syllabus</b>
            </summary>
            <div className="pad prose" dangerouslySetInnerHTML={{ __html: syllabus }} />
          </details>
        )}
      </div>
    </Room>
  );
}
