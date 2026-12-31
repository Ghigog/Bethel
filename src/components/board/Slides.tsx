"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import type { BoardSpec } from "@/lib/board/spec";
import { type Mark, penOf, type TallyRow } from "@/lib/board/marks";
import { readBoard } from "@/lib/board/extract";
import { between, type Box, boxBetween, downTo, type Pane, union, type View, viewOf } from "@/lib/board/slides";
import { type Api, byId, live } from "./scene";
import { lectureId, lectureSlides, NARROW_BAR, type Teacher } from "./useLecture";
import { msg, tr } from "@/lib/i18n";

/** What is being looked at: a slide by its id (a section's, or one of the notes below), or null for the whole board.
 *  A new object each time it is asked for, so asking for the slide already open brings it back into view. */
export type Slide = { id: string | null; /** carried there by the teacher: an easier pace */ slow?: boolean; /** the part of it to have in view, when it is too tall to be seen whole */ on?: Box };
/** The notes that have a slide of their own: the exercise's Briefing (or, on older boards, its full text) and its last questions. */
export type NoteSlide = "briefing" | "exercise" | "friction";
type Dot = { id: string; name: string; state: "teach" | "note" | "empty" | "half" | "done" | "wrong" | "mixed" };

const GLIDE_MS = 520;
const SLOW_MS = 1000;
const NAME = 28; // room for a section's name above its frame
const EDGE = 12;
const NOTES: Record<NoteSlide, { name: string; at: string; /** it hangs upwards from its top line */ up: boolean }> = {
  briefing: { name: msg("Briefing"), at: ".board-note.briefing", up: true },
  exercise: { name: msg("The exercise"), at: ".exercise", up: true },
  friction: { name: msg("Socratic Friction"), at: ".board-note.friction", up: false },
};
const noteOf = (id: string) => (id in NOTES ? NOTES[id as NoteSlide] : null);
const find = (at: string) => document.querySelector<HTMLElement>(`.board-canvas .on-board ${at}`);

/** The board's window, and the room its tools take. (Measured here: Excalidraw is a moment late to learn that a panel has opened beside it.) */
export function paneOf(api: Api, held: boolean, lesson = false): Pane {
  const a = api.getAppState();
  const el = document.querySelector<HTMLElement>(".board-canvas");
  const [width, height] = [el?.clientWidth || a.width, el?.clientHeight || a.height];
  const phone = width < 700;
  // the drawing tools lie along the top, except with the Examiner
  return { width, height, side: phone ? 10 : 34, top: held ? 58 : phone ? 60 : 84, foot: (phone ? 90 : 62) + (lesson && width < NARROW_BAR ? 46 : 0) };
}

/** The part of the board a slide shows: a section with its name, or a note, and the Examiner's marks there.
 *  `first`: this slide also has his remarks on the board as a whole, which stand at the top of it. */
function boxOf(api: Api, id: string, first: boolean, teacher: Teacher | null): Box | null {
  const lesson = lectureSlides(id);
  if (lesson) return teacher?.box(lesson) ?? null;
  let box: Box;
  const note = noteOf(id);
  if (note) {
    const el = find(note.at);
    if (!el) return null;
    box = { x: el.offsetLeft, y: el.offsetTop - (note.up ? el.offsetHeight : 0), width: el.offsetWidth, height: el.offsetHeight };
  } else {
    const f = byId(api, id);
    if (!f) return null;
    box = { x: f.x, y: f.y - NAME, width: f.width, height: f.height + NAME };
  }
  document.querySelectorAll<SVGGElement>(".mark-layer [data-section]").forEach((g) => {
    if (g.dataset.section === id || (first && !g.dataset.section)) box = union(box, g.getBBox());
  });
  return box;
}

/** The bar under the board that goes from one section to the next, and the paling of everything round the one shown. */
export function Slides({ api, spec, rev, held, marks, tally, before, after, slide, go, teacher, wander, viva }: { /** the student moved the board themselves */ wander: () => void; api: Api; spec: BoardSpec; rev: number; held: boolean; /** the Examiner's marks, when they are shown: the dots then say what he found */ marks: Mark[] | null; /** and what he said of each section as a whole */ tally: TallyRow[]; before: NoteSlide | null; after: NoteSlide | null; slide: Slide; go: (id: string | null) => void; /** the lecture, whose slides come first */ teacher: Teacher | null; /** on the last slide, Next becomes the Viva Voce: pressing it does what the button at the top does */ viva?: { open: boolean; toggle: () => void } }) {
  const dots: Dot[] = useMemo(() => {
    const work = readBoard(spec, { elements: live(api) });
    const found = (s: BoardSpec["sections"][number]) => {
      const pen = marks && penOf(s, spec, marks, tally);
      return pen && ({ red: "wrong", green: "done", blue: "mixed" } as const)[pen];
    };
    const done = (n: number) => (spec.sections[n].kind === "instruction" ? ("note" as const) : !work[n].missing.length ? ("done" as const) : work[n].empty ? ("empty" as const) : ("half" as const));
    return [
      ...(teacher?.lecture.slides || []).map((title, n) => ({ id: lectureId([n + 1]), name: title, state: "teach" as const })),
      ...(before ? [{ id: before, name: NOTES[before].name, state: "note" as const }] : []),
      ...spec.sections.map((s, n) => ({ id: s.id, name: `${n + 1} · ${s.title}`, state: found(s) ?? done(n) })),
      ...(after ? [{ id: after, name: NOTES[after].name, state: "note" as const }] : []),
    ];
    // read again whenever the board changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, spec, before, after, marks, tally, rev, teacher?.lecture]);
  const ids = dots.map((d) => d.id).join();
  // (a slide remembered from before may be gone from the board)
  // (nor is it one of the dots when the teacher shows two slides at once)
  const several = (teacher && lectureSlides(slide.id)?.length) || 0;
  const at = slide.id === null ? null : several > 1 || dots.some((d) => d.id === slide.id) ? slide.id : dots[0].id;
  const [sheet, setSheet] = useState<Element | null>(null);
  const [more, setMore] = useState(false); // the slide goes on below the window
  const hole = useRef<HTMLDivElement>(null);
  const shown = useRef<Box | null>(null); // where the clear part is now
  const raf = useRef(0);
  const gliding = useRef(false);
  const placed = useRef<View | null>(null); // where the board was last put from here
  const last = useRef(at ?? dots[0].id); // where "Back to slides" returns to
  if (at && several < 2) last.current = at;
  const work = dots.findIndex((d) => d.state !== "teach"); // the first slide that is not the teacher's

  const box = useCallback(() => {
    const all = ids.split(",");
    if (at) return boxOf(api, at, at === all[work], teacher);
    return all.map((id, n) => boxOf(api, id, n === work, teacher)).reduce((a, b) => (a && b ? union(a, b) : a || b), null);
  }, [api, at, ids, teacher, work]);

  const clear = useCallback((b: Box) => {
    shown.current = b;
    if (hole.current) Object.assign(hole.current.style, { left: `${b.x - EDGE}px`, top: `${b.y - EDGE}px`, width: `${b.width + 2 * EDGE}px`, height: `${b.height + 2 * EDGE}px` });
  }, []);

  /** After the board has moved or changed under a slide: the whole of it stays clear, and says if there is more of it below. */
  const settle = useCallback(() => {
    if (gliding.current) return;
    const b = box();
    if (!b) return;
    clear(b);
    const a = api.getAppState();
    setMore(!!at && (b.y + b.height + a.scrollY) * a.zoom.value > a.height - 8);
  }, [api, at, box, clear]);

  const look = useCallback(
    (glide: boolean, ms = GLIDE_MS) => {
      const b = box();
      if (!b) return;
      const a = api.getAppState();
      const pane = paneOf(api, held, !!lectureSlides(at));
      const whole = viewOf(b, pane, !at);
      const to = slide.on ? downTo(whole, b, slide.on, pane) : whole;
      const put = (v: View, more = {}) => (placed.current = v) && api.updateScene({ appState: { ...more, zoom: { value: v.zoom }, scrollX: v.scrollX, scrollY: v.scrollY } as unknown as Parameters<Api["updateScene"]>[0]["appState"], captureUpdate: CaptureUpdateAction.NEVER });
      cancelAnimationFrame(raf.current);
      if (!glide || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        gliding.current = false;
        put(to);
        return settle();
      }
      const from = { zoom: a.zoom.value, scrollX: a.scrollX, scrollY: a.scrollY };
      const was = shown.current || b;
      const start = performance.now();
      gliding.current = true;
      setMore(false);
      // nothing stays picked: the panel of colours that comes with it would lie over the slide
      put(from, { selectedElementIds: {}, selectedGroupIds: {} });
      const step = (now: number) => {
        const t = Math.min(1, Math.max(0, now - start) / ms);
        put(between(from, to, t, pane));
        clear(boxBetween(was, b, t));
        if (t < 1) return void (raf.current = requestAnimationFrame(step));
        gliding.current = false;
        settle();
      };
      raf.current = requestAnimationFrame(step);
    },
    [api, at, held, slide.on, box, clear, settle],
  );
  const now = useRef({ look, settle });
  now.current = { look, settle };

  // the first look waits for the board to be laid out and its notes to be on it; after that every move glides
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return now.current.look(true, slide.slow ? SLOW_MS : GLIDE_MS);
    let gone = false;
    void (async () => {
      const ready = () => find("") !== null && byId(api, spec.sections[0].id) && (!before || find(NOTES[before].at));
      for (let i = 0; i < 200 && !gone && !ready(); i++) await new Promise((r) => setTimeout(r, 50));
      await document.fonts.ready;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (gone) return;
      opened.current = true;
      setSheet(document.querySelector(".board-canvas .on-board"));
      now.current.look(false);
    })();
    return () => {
      gone = true;
    };
  }, [api, slide, held, spec, before]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  useEffect(() => now.current.settle(), [sheet, rev]);

  // the window changed size (the lesson was folded away), or the note being read did (its letters came in, it was folded):
  // look again. Not while something is being written: a phone's keyboard must not move the board from under it.
  useEffect(() => {
    if (!sheet) return;
    const sizes = new Map<Element, string>();
    const watch = new ResizeObserver((entries) => {
      let changed = false;
      for (const { target, contentRect: r } of entries) {
        const size = `${Math.round(r.width)}x${Math.round(r.height)}`;
        // (it reports once on being set to watch, when nothing has changed)
        if (sizes.has(target) && sizes.get(target) !== size) changed = true;
        sizes.set(target, size);
      }
      if (changed) requestAnimationFrame(() => !api.getAppState().editingTextElement && now.current.look(false));
    });
    const canvas = document.querySelector(".board-canvas");
    if (canvas) watch.observe(canvas);
    const note = at && noteOf(at);
    const el = note && find(note.at);
    if (el) watch.observe(el);
    return () => watch.disconnect();
  }, [api, sheet, at]);

  // the Examiner's marks are put on the board one by one, some of them outside the section they are about
  useEffect(() => {
    if (!sheet) return;
    const watch = new MutationObserver(() => now.current.settle());
    watch.observe(sheet, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [sheet]);
  const moved = useRef<() => void>(() => {});
  moved.current = () => {
    teacher?.wander();
    wander();
  };
  useEffect(
    () =>
      api.onScrollChange((scrollX, scrollY, zoom) => {
        now.current.settle();
        // moved by the student, not from here
        const p = placed.current;
        if (!gliding.current && p && (Math.abs(p.scrollX - scrollX) + Math.abs(p.scrollY - scrollY) > 2 || Math.abs(p.zoom - zoom.value) > 0.002)) moved.current();
      }),
    [api],
  );

  const n = dots.findIndex((d) => d.id === last.current);
  // a lecture that has been given ends on a view of all its slides: from there the way on is to the exercise, wherever
  // in the lecture the professor stood last
  const given = teacher?.player.phase === "over" && !!lectureSlides(at) && work > 0;
  const [prev, next] = given ? [work - 1, work] : [n - 1, n + 1];
  const down = () => {
    const a = api.getAppState();
    api.updateScene({ appState: { scrollY: a.scrollY - (a.height * 0.6) / a.zoom.value } as unknown as Parameters<Api["updateScene"]>[0]["appState"], captureUpdate: CaptureUpdateAction.NEVER });
  };
  return (
    <>
      {sheet && createPortal(<div ref={hole} className={`slide-hole${at ? " on" : ""}`} />, sheet)}
      <nav className="slides" aria-label={tr("Sections of the board")}>
        {at && more && <button className="slides-more" onClick={down}>{tr("More below ↓")}</button>}
        <button className="btn small alt" onClick={() => go(at ? null : last.current)}>{at ? tr("Whole board") : tr("Back to slides")}</button>
        <div className="slides-mid">
          <span className="slides-name" aria-live="polite">{!at ? tr("The whole board") : several > 1 ? (several === teacher!.lecture.slides.length ? tr("The whole lecture") : tr("Two drawings side by side")) : tr(dots[n].name)}</span>
          <span className="slides-dots">
            {dots.map((d) => (
              <button key={d.id} className={`slides-dot ${d.state}`} onClick={() => go(d.id)} aria-current={d.id === at ? "step" : undefined} aria-label={`${tr(d.name)}${tr(SAID[d.state])}`} title={tr(d.name)} />
            ))}
          </span>
        </div>
        <button className="btn small alt" disabled={!at || prev < 0} onClick={() => go(dots[prev].id)}>{tr("‹ Back")}</button>
        {viva && at && next >= dots.length ? (
          <button className="btn small" onClick={viva.toggle} aria-expanded={viva.open}>{tr("Viva Voce ›")}</button>
        ) : (
          <button className="btn small" disabled={!at || next >= dots.length} onClick={() => go(dots[next].id)}>{tr("Next ›")}</button>
        )}
      </nav>
    </>
  );
}

const SAID: Record<Dot["state"], string> = { teach: msg(", in the lecture"), note: "", empty: msg(", not started"), half: msg(", started"), done: msg(", complete"), wrong: msg(", marked in red"), mixed: msg(", marked in blue") };
