"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { play } from "@/lib/client/sound";
import { niceDate, quarterName, quarterOf } from "@/lib/dates";
import { courseHref } from "@/lib/links";
import { STOP_EVENT, type TermPill } from "@/lib/term";
import { CourseCover } from "./Room";

/** The course on the touch screen, and the stop its progress bar was opened on. */
type Shown = { slug: string; stop: string | null };

/** The strip at the top of the Study: one calendar quarter of study at a time, from its first day to its last, starting at
    today. Scroll back for what is done and on for what is to come; the arrows turn to the quarter before or after.
    Tapping a pill brings its course and module up below. It never opens the lesson itself. */
export function TermStrip({ pills, today, shown }: { pills: TermPill[]; today: string; shown: Shown | null }) {
  const router = useRouter();
  const now = quarterOf(today);
  const [quarter, setQuarter] = useState(now);
  const [picked, setPicked] = useState<TermPill | null>(null);
  const [going, go] = useTransition();
  const row = useRef<HTMLDivElement>(null);

  const first = pills.length ? Math.min(now, quarterOf(pills[0].date)) : now;
  const last = pills.length ? Math.max(now, quarterOf(pills[pills.length - 1].date)) : now;
  const mine = pills.filter((p) => quarterOf(p.date) === quarter);
  const done = mine.filter((p) => p.kind === "done").length;
  const total = mine.filter((p) => p.kind !== "rest").length;
  // the pill that stands for what is on screen: the one tapped, or else the next session of that module, or its latest work
  const fits = (p: TermPill) => !!shown?.stop && p.slug === shown.slug && p.stop === shown.stop;
  const chosen = picked && (going || (picked.slug === shown?.slug && picked.stop === shown.stop)) ? picked.key : (pills.find((p) => p.kind === "session" && fits(p)) || pills.findLast((p) => p.kind === "done" && fits(p)))?.key;

  /** Bring today to the start of the strip; with nothing left this quarter, its end. */
  function toToday(smooth: boolean) {
    const el = row.current;
    if (!el) return;
    const at = el.querySelector<HTMLElement>("[data-ahead]");
    el.scrollTo({ left: at ? at.offsetLeft - parseFloat(getComputedStyle(el).paddingLeft) : el.scrollWidth, behavior: smooth ? "smooth" : "instant" });
  }

  // the page holds this strip twice, for desktop and phone, and a hidden one can't scroll: place it when it first has a width
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    if (quarter !== now) {
      el.scrollTo({ left: 0, behavior: "instant" });
      return;
    }
    const seen = new ResizeObserver(() => {
      if (!el.clientWidth) return;
      toToday(false);
      seen.disconnect();
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, [quarter, now]);

  // a mouse wheel only turns up and down, so over the strip it scrolls the strip sideways (a trackpad's own sideways swipe is left alone)
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const by = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaMode === 2 ? e.deltaY * el.clientWidth : e.deltaY;
      const room = by < 0 ? el.scrollLeft : el.scrollWidth - el.clientWidth - el.scrollLeft;
      if (room < 1) return; // at its end: the page scrolls as usual
      e.preventDefault();
      el.scrollLeft += by;
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  function pick(p: TermPill) {
    play("tap");
    setPicked(p);
    if (p.slug === shown?.slug && p.stop === shown.stop) {
      // already on screen, though another module may have been opened by hand since
      window.dispatchEvent(new CustomEvent(STOP_EVENT, { detail: p.stop }));
      if (window.matchMedia("(max-width: 959px)").matches) document.querySelector(".course-sheet")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    go(() => router.push(courseHref(p.slug, p.stop ? `&stop=${p.stop}` : ""), { scroll: false }));
  }

  function turn(by: number) {
    play("tap");
    setQuarter(quarter + by);
  }

  return (
    <>
      <div className="term-head">
        <b className="term-name" aria-live="polite">{quarterName(quarter)}</b>
        <button type="button" className="term-turn" aria-label="The quarter before" disabled={quarter <= first} onClick={() => turn(-1)}>‹</button>
        <button type="button" className="term-turn" aria-label="The quarter after" disabled={quarter >= last} onClick={() => turn(1)}>›</button>
        <button
          type="button"
          className="term-today"
          onClick={() => {
            play("tap");
            if (quarter === now) toToday(true);
            else setQuarter(now);
          }}
        >
          Today
        </button>
        {total > 0 && (
          <span className="term-progress">
            <span className="bar" aria-hidden="true"><span className="fill" style={{ width: `${(done / total) * 100}%` }} /></span>
            <span className="lbl">{done} of {total} sessions done</span>
          </span>
        )}
      </div>
      <div className="weekcards" ref={row}>
        {!mine.length && <p className="lbl" style={{ margin: 0 }}>No study in this quarter.</p>}
        {mine.map((p) => {
          const words = (
            <>
              <span className="wcover">
                <CourseCover color={p.color} icon={p.icon} size={34} />
                {p.kind === "done" && <i aria-hidden="true">✓</i>}
              </span>
              <span className="wwords">
                <span className="kicker">{p.date === today ? "Today" : niceDate(p.date)}</span>
                <span className="wtitle">{p.title}</span>
                <span className="lbl">{p.what}</span>
              </span>
            </>
          );
          const ahead = p.kind === "done" ? undefined : "";
          return p.kind === "rest" ? (
            <div key={p.key} className="wcard rest" data-ahead={ahead}>{words}</div>
          ) : (
            <button
              key={p.key}
              type="button"
              className={`wcard ${p.kind} ${p.key === chosen ? "lead" : ""}`}
              data-ahead={ahead}
              aria-pressed={p.key === chosen}
              title={`${p.course}: ${p.title}. ${p.what}`}
              onClick={() => pick(p)}
            >
              {words}
            </button>
          );
        })}
      </div>
    </>
  );
}
