import Link from "next/link";
import { shade } from "@/components/Room";
import { ProfessorFace } from "@/components/Professor";
import { professorOf } from "@/lib/server/professor";
import { COURSE_ICONS } from "@/components/mascot-art";
import { listCourses, courseProgress } from "@/lib/server/vault";
import { courseStanding, orderedCourses } from "@/lib/server/plan";
import { runningUnlocks } from "@/lib/server/jobs";
import { ShelfPause } from "@/components/Pause";
import { PianoRows } from "@/components/PianoRows";
import { DraftWatch } from "@/components/DraftWatch";
import { DRAFT_MODULES } from "@/lib/draft";
import { draftMarks, listDrafts } from "@/lib/server/drafts";
import { courseHref, NEW_COURSE } from "@/lib/links";
import { tr } from "@/lib/i18n";

/** The shelf: every course as a book lying flat, spine out, with its symbol,
    its name and how far through it you are. Clicking a book opens the course on the touch screen; the open book sticks out, and clicking it again closes it. */
export function shelfCourses() {
  const all = listCourses();
  const standing = courseStanding(all);
  const done = new Set(standing.finished.map((c) => c.slug));
  // open courses first, in the plan's order, then paused, then finished
  const openOrdered = orderedCourses(all).filter((c) => !done.has(c.slug));
  return { courses: [...openOrdered, ...standing.laid, ...standing.finished], standing };
}

/** A course being drafted has its book here from the moment it is created, with the bar showing how far the syllabus is.
    `current` is the book the student picked; `shown` is the course on the touch screen, picked or not. */
export function Shelf({ current, shown }: { current?: string; shown?: string }) {
  const { courses, standing } = shelfCourses();
  const down = new Set(standing.laid.map((c) => c.slug));
  const done = new Set(standing.finished.map((c) => c.slug));
  const writing = new Set(runningUnlocks().map((w) => w.slug));
  const drafts = listDrafts();
  const most = Math.max(1, ...courses.map((c) => c.modules.length));
  return (
    <PianoRows as="nav" className="pile" aria-label={tr("Courses")}>
      {courses.map((c) => {
        const p = courseProgress(c);
        const by = professorOf(c);
        const pick = c.slug === current;
        const hours = c.totalHours || 100;
        // a book's length is its number of modules, against the longest course on the shelf; its thickness its hours
        const thick = 50 + Math.min(16, hours / 14);
        const inset = Math.round((1 - Math.max(1, c.modules.length) / most) * 400) / 10; // up to 40% shorter
        const state = writing.has(c.slug) ? tr("Writing…") : done.has(c.slug) ? tr("Finished") : down.has(c.slug) ? tr("Paused") : `${p.done}/${p.total}`;
        return (
          <div key={c.slug} className={`shelf-item ${c.slug === shown ? "pick" : ""} ${down.has(c.slug) ? "paused" : ""}`} style={{ marginRight: `calc(16px + ${inset}%)` }}>
          <Link
            href={pick ? "/" : courseHref(c.slug)}
            scroll={false}
            className="book"
            aria-current={c.slug === shown ? "true" : undefined}
            style={{ height: thick, background: `linear-gradient(180deg, ${shade(c.color, 14)}, ${c.color} 45%, ${shade(c.color, -10)})` } as React.CSSProperties}
          >
            <span className="emblem">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: COURSE_ICONS[c.icon] || COURSE_ICONS.book }} />
            </span>
            <span className="grow" style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
              <span className="book-name">{c.name}</span>
              <span className="book-bar"><span style={{ width: `${Math.max(2, p.pct)}%` }} /></span>
            </span>
            {by && <span className="book-professor" title={by.name}><ProfessorFace face={by.face} size={30} /></span>}
            <span className="book-count">{state}</span>
            {p.done > 0 && <span className="ribbon" aria-hidden="true" />}
          </Link>
          {!done.has(c.slug) && <ShelfPause slug={c.slug} name={c.name} paused={down.has(c.slug)} color={c.color} />}
          </div>
        );
      })}
      {drafts.map((d) => (
        <div key={d.slug} className={`shelf-item ${d.slug === shown ? "pick" : ""}`} style={{ marginRight: `calc(16px + ${Math.max(0, Math.round((1 - DRAFT_MODULES[d.depth] / most) * 400) / 10)}%)` }}>
          <Link
            href={d.slug === current ? "/" : courseHref(d.slug)}
            scroll={false}
            className="book"
            aria-current={d.slug === shown ? "true" : undefined}
            style={{ height: 57, background: `linear-gradient(180deg, ${shade(d.color, 14)}, ${d.color} 45%, ${shade(d.color, -10)})` }}
          >
            <span className="emblem">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: COURSE_ICONS[d.icon] || COURSE_ICONS.book }} />
            </span>
            <span className="grow" style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
              <span className="book-name">{d.name}</span>
              <span className="book-bar"><span style={{ width: `${d.pct}%` }} /></span>
            </span>
            <span className="book-count">{d.status === "running" ? tr("Drafting…") : tr("Stopped")}</span>
          </Link>
        </div>
      ))}
      <DraftWatch drafts={draftMarks(drafts)} open={shown} />
      <Link href={NEW_COURSE} scroll={false} className="book ghost" title={tr("Draft a new course")}>{tr("+ New course")}</Link>
      <span className="pile-base" aria-hidden="true" />
    </PianoRows>
  );
}
