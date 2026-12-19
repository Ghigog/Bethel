import { Fragment } from "react";
import { claudeReady } from "@/lib/server/claude";
import Link from "next/link";
import { ModuleBrief } from "@/components/ModuleBrief";
import { ModulePath } from "@/components/ModulePath";
import { CourseCover, shade } from "@/components/Room";
import { ScrollHere } from "@/components/ScrollHere";
import { UnlockModule } from "@/components/UnlockModule";
import { getCourse, courseProgress, readFile, citedBook } from "@/lib/server/vault";
import { moduleIntroduction, uniqueBooks } from "@/lib/server/reading";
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

const STAGE: Record<Stage, { label: string; cls: string }> = {
  read: { label: "To read", cls: "" },
  exercise: { label: "Exercise", cls: "blue" },
  viva: { label: "Viva Voce", cls: "blue" },
  done: { label: "Passed", cls: "gold" },
};

/** The body of the syllabus's `> [!quote] The Proctor's Statement` callout, as Markdown. */
function proctorStatement(md: string): string | null {
  const lines = md.split("\n");
  const at = lines.findIndex((l) => /^>\s*\[!quote\][-+]?\s*The Proctor.s Statement/i.test(l));
  if (at < 0) return null;
  const body: string[] = [];
  for (const l of lines.slice(at + 1)) {
    if (!l.startsWith(">")) break;
    body.push(l.replace(/^>\s?/, ""));
  }
  const text = body.join("\n").trim();
  return text || null;
}

/** A course, opened from the shelf: a sheet in the course's colour over the calendar, with its progress bar,
    the Proctor's Statement under it, and each module's menu folding down from the bar. */
export function CoursePanel({ slug, unlock }: { slug: string; unlock?: string }) {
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
  const hasKey = claudeReady();
  // a module still being written counts as locked, so the next one doesn't offer to start alongside it
  const firstLocked = course.modules.find((m) => !m.lessons.length || getJob(unlockKey(course.slug, m.number))?.status === "running");
  const want = Number(unlock) || null;
  // the syllabus itself is the brief Claude wrote the course from; of it the page shows only the Proctor's Statement
  const proctor = course.syllabusPath ? proctorStatement(parseDoc(readFile(course.syllabusPath)).body) : null;
  const finish = plan.finish[`course:${course.slug}`];
  const cap = capstoneState(course, events);
  // the books a module needs: its References (the reading that is counted), one entry per book. A book is read once
  // every reference to it in the module is read, and set aside when every one is set aside.
  const booksFor = (m: (typeof course.modules)[number]) =>
    uniqueBooks(m.references.map((r) => r.text)).map((b) => {
      const refs = m.references.filter((r) => citedBook(r.text).key === b.key);
      const state = refs.every((r) => r.state === "read") ? "read" : refs.every((r) => r.state === "aside") ? "aside" : "open";
      return { ...b, state };
    });
  const standing = courseStanding();
  const laid = standing.laid.some((c) => c.slug === course.slug);
  const finished = standing.finished.some((c) => c.slug === course.slug);

  // the bar opens on a module only when it needs watching: one asked to unlock, or one being written or whose writing stopped
  const startMod = course.modules.find((m) => {
    const st = getJob(unlockKey(course.slug, m.number))?.status;
    return want === m.number || st === "running" || (st && st !== "done" && !m.lessons.length);
  });
  const startOpen = startMod ? `m${startMod.number}` : null;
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
    <Fragment key="head">
      <span className={`mnum ${done ? "done" : ""}`}>{m.numeral}</span>
      <span className="grow" style={{ minWidth: 0 }}>
        <b style={{ display: "block" }}>{m.title}</b>
        <span className="lbl">{m.subtitle || (m.lessons.length ? `${m.lessons.length} lessons` : "Not yet written")}</span>
      </span>
      {writing ? <span className="pill blue">Being written</span> : m.lessons.length ? <span className="pill">{m.lessons.filter((l) => l.completed).length}/{m.lessons.length}</span> : <span className="pill">Locked</span>}
    </Fragment>
  );
  // the module's books, at the foot of the course sheet while the module is open
  const bookList = (m: Mod) => {
    const books = booksFor(m);
    if (!books.length) return null;
    const read = books.filter((b) => b.state === "read").length;
    return (
      <Link key="books" href={`/reading/${course.slug}/${m.number}`} className="sheet-books">
        <span className="sheet-books-head">
          <span className="kicker">Books for Module {m.numeral}</span>
          <span className="sheet-books-count">{read}/{books.length} read</span>
        </span>
        {books.map((b) => (
          <span key={b.key} className={`sheet-book ${b.state}`}>
            <span className="sheet-book-spine" aria-hidden="true" />
            <span className="grow" style={{ minWidth: 0 }}>
              <b>{b.title}</b>
              {b.author && <span className="lbl">{b.author}</span>}
            </span>
            <span className="sheet-book-state">{b.state === "read" ? "✓ Read" : b.state === "aside" ? "Set aside" : "To read"}</span>
          </span>
        ))}
      </Link>
    );
  };
  // what to get hold of for the module, from its syllabus callout
  const apparatus = (m: Mod) =>
    m.apparatus ? (
      <div className="apparatus">
        <div className="kicker">Apparatus</div>
        <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(m.apparatus) }} />
      </div>
    ) : null;
  // a written module's menu: its introduction, Apparatus and lessons; its books sit at the foot of the sheet
  const moduleMenu = (m: Mod) => {
    const intro = moduleIntroduction(m);
    return (
      <div key="body">
        {intro?.md && (
          <div className="pad prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(unboxCallouts(intro.md), { assetUrl: assetUrlFor }) }} />
        )}
        {m.apparatus && <div className="pad">{apparatus(m)}</div>}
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
      </div>
    );
  };

  const sheet = { "--c": course.color, background: `linear-gradient(180deg, ${shade(course.color, 16)}, ${course.color} 140px, ${shade(course.color, -8)})` } as React.CSSProperties;
  return (
    <section className="course-sheet enter" style={sheet} aria-label={course.name}>
      <ScrollHere />
      <Link href="/" scroll={false} className="sheet-close" aria-label="Close the course and show the calendar">×</Link>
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
      <ModulePath
          initial={startOpen}
          idle={
            proctor && (
              <div key="proctor" className="proctor">
                <div className="kicker">The Proctor's Statement</div>
                <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(proctor) }} />
              </div>
            )
          }
          stops={[
            ...course.modules.map((m, i) => {
              const done = m.lessons.length > 0 && m.lessons.every((l) => l.completed);
              const now = !done && (m.lessons.length > 0 ? m.lessons.some((l) => !l.completed) : m === firstLocked) && !course.modules.slice(0, i).some((x) => x.lessons.some((l) => !l.completed));
              const job = getJob(unlockKey(course.slug, m.number));
              const writing = job?.status === "running";
              // a finished job only matters while the module still has no lessons (it failed or stopped)
              const shown = writing || (job && job.status !== "done" && !m.lessons.length) ? job : null;
              return {
                key: `m${m.number}`,
                label: m.numeral,
                cls: done ? "done" : now ? "now" : "",
                trackDone: done,
                title: `Module ${m.numeral}: ${m.title}`,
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
                        <p className="lbl" style={{ margin: 0 }}>Opens after Module {firstLocked?.numeral}.</p>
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
                    title: "Capstone",
                    head: (
                      <Fragment key="head">
                        <span className={`mnum ${cap.state === "passed" ? "done" : ""}`}>★</span>
                        <b className="grow">Capstone</b>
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
