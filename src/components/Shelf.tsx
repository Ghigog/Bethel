import Link from "next/link";
import { shade } from "@/components/Room";
import { COURSE_ICONS } from "@/components/mascot-art";
import { Mascot } from "@/components/Mascot";
import { listCourses, courseProgress } from "@/lib/server/vault";
import { courseStanding, OPEN_COURSE_LIMIT, orderedCourses } from "@/lib/server/plan";
import { runningUnlocks } from "@/lib/server/jobs";
import { ShelfPause } from "@/components/Pause";
import { PianoRows } from "@/components/PianoRows";
import { courseHref } from "@/lib/links";

/** The shelf: every course as a book lying flat, spine out, with its symbol,
    its name and how far through it you are. Clicking a book opens the course over the calendar; the open book sticks out, and clicking it again closes it. */
export function shelfCourses() {
  const all = listCourses();
  const standing = courseStanding(all);
  const done = new Set(standing.finished.map((c) => c.slug));
  // open courses first, in the plan's order, then paused, then finished
  const openOrdered = orderedCourses(all).filter((c) => !done.has(c.slug));
  return { courses: [...openOrdered, ...standing.laid, ...standing.finished], standing };
}

export function Shelf({ current }: { current?: string }) {
  const { courses, standing } = shelfCourses();
  const down = new Set(standing.laid.map((c) => c.slug));
  const done = new Set(standing.finished.map((c) => c.slug));
  const writing = new Set(runningUnlocks().map((w) => w.slug));
  const most = Math.max(1, ...courses.map((c) => c.modules.length));
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
        <div>
          <div className="title-l">Your shelf</div>
          <div className="lbl">{standing.open.length} open{standing.laid.length ? ` · ${standing.laid.length} paused` : ""}{standing.finished.length ? ` · ${standing.finished.length} finished` : ""} · Wormsley keeps them dusted</div>
        </div>
        <Mascot kind="worm" size={84} />
      </div>
      <PianoRows as="nav" rows=".book" className="pile" aria-label="Courses">
        {courses.map((c) => {
          const p = courseProgress(c);
          const pick = c.slug === current;
          const hours = c.totalHours || 100;
          // a book's length is its number of modules, against the longest course on the shelf; its thickness its hours
          const thick = 50 + Math.min(16, hours / 14);
          const inset = Math.round((1 - Math.max(1, c.modules.length) / most) * 400) / 10; // up to 40% shorter
          const state = writing.has(c.slug) ? "Writing…" : done.has(c.slug) ? "Finished" : down.has(c.slug) ? "Paused" : `${p.done}/${p.total}`;
          return (
            <div key={c.slug} className={`shelf-item ${pick ? "pick" : ""} ${down.has(c.slug) ? "paused" : ""}`} style={{ marginRight: `calc(16px + ${inset}%)` }}>
            <Link
              href={pick ? "/" : courseHref(c.slug)}
              scroll={false}
              className="book"
              aria-current={pick ? "true" : undefined}
              style={{ height: thick, background: `linear-gradient(180deg, ${shade(c.color, 14)}, ${c.color} 45%, ${shade(c.color, -10)})` } as React.CSSProperties}
            >
              <span className="emblem">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: COURSE_ICONS[c.icon] || COURSE_ICONS.book }} />
              </span>
              <span className="grow" style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                <span className="book-name">{c.name}</span>
                <span className="book-bar"><span style={{ width: `${Math.max(2, p.pct)}%` }} /></span>
              </span>
              <span className="book-count">{state}</span>
              {p.done > 0 && <span className="ribbon" aria-hidden="true" />}
            </Link>
            {!done.has(c.slug) && <ShelfPause slug={c.slug} name={c.name} paused={down.has(c.slug)} crowded={standing.open.length >= OPEN_COURSE_LIMIT} color={c.color} />}
            </div>
          );
        })}
        <Link href="/new" className="book ghost" title="Draft a new course">+ New course</Link>
        <span className="pile-base" aria-hidden="true" />
      </PianoRows>
      {standing.open.length > OPEN_COURSE_LIMIT && (
        <div className="note" style={{ fontSize: 13 }}>
          <b>{standing.open.length} courses are open.</b> The plan shares your hours between all of them. Stability asks for {OPEN_COURSE_LIMIT} at a time: you can pause one and reopen it later, with nothing lost. Hover a course and click its book to pause it.
        </div>
      )}
    </>
  );
}
