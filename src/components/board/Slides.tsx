"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import type { BoardSpec } from "@/lib/board/spec";
import type { Mark } from "@/lib/board/marks";
import { readBoard } from "@/lib/board/extract";
import { type Api, byId, live } from "./scene";

/* The board one section at a time. A slide is only a place to look at: the board underneath is the same one, so its
   file, what the Examiner reads and the student's work know nothing of slides. */

type Box = { x: number; y: number; width: number; height: number };
type Slide = { id: string; name: string; state: "note" | "empty" | "half" | "done" | "wrong" };

const GLIDE_MS = 520;
const READ = 0.78; // never smaller than this to fit a tall section in: it runs off the foot of the window instead
const LARGE = 1.35;
const NAME = 28; // room for a section's name above its frame
const EDGE = 12;

const union = (a: Box, b: Box): Box => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
};
const note = (kind: string) => document.querySelector<HTMLElement>(`.board-canvas .board-note.${kind}`);

/** The part of the board a slide shows, in board coordinates: a section with its name, and the Examiner's marks on it. */
function boxOf(api: Api, id: string): Box | null {
  if (id === "briefing" || id === "friction") {
    const el = note(id);
    if (!el) return null;
    // the Briefing hangs upwards from its top line
    return { x: el.offsetLeft, y: el.offsetTop - (id === "briefing" ? el.offsetHeight : 0), width: el.offsetWidth, height: el.offsetHeight };
  }
  const f = byId(api, id);
  if (!f) return null;
  let box: Box = { x: f.x, y: f.y - NAME, width: f.width, height: f.height + NAME };
  document.querySelectorAll<SVGGElement>(`.mark-layer [data-section="${id}"]`).forEach((g) => (box = union(box, g.getBBox())));
  return box;
}

export function Slides({ api, spec, rev, held, marks, notes, at, setAt }: { api: Api; spec: BoardSpec; rev: number; held: boolean; /** the Examiner's marks, when they are shown: the dots then say what he found */ marks: Mark[] | null; notes: { briefing: string; friction: string } | null; /** the slide shown; null for the whole board */ at: string | null; setAt: (id: string | null) => void }) {
  const slides: Slide[] = useMemo(() => {
    const work = readBoard(spec, { elements: live(api) });
    const found = (id: string) => {
      const pens = (marks || []).filter((m) => m.section === id).map((m) => m.pen);
      return pens.includes("red") ? ("wrong" as const) : pens.includes("green") ? ("done" as const) : null;
    };
    return [
      ...(notes?.briefing ? [{ id: "briefing", name: "Briefing", state: "note" as const }] : []),
      ...spec.sections.map((s, n) => ({ id: s.id, name: `${n + 1} · ${s.title}`, state: found(s.id) ?? (s.kind === "instruction" ? ("note" as const) : !work[n].missing.length ? ("done" as const) : work[n].empty ? ("empty" as const) : ("half" as const)) })),
      ...(notes?.friction ? [{ id: "friction", name: "Socratic Friction", state: "note" as const }] : []),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, spec, notes, marks, rev]);
  const [sheet, setSheet] = useState<Element | null>(null);
  const [hole, setHole] = useState<Box | null>(null);
  const [more, setMore] = useState(false); // the slide goes on below the window
  const raf = useRef(0);
  const last = useRef(at ?? slides[0].id); // where "Back to slides" returns to
  if (at) last.current = at;

  const look = useCallback(
    (glide: boolean) => {
      const box = at ? boxOf(api, at) : [...slides.map((s) => boxOf(api, s.id))].filter((b): b is Box => !!b).reduce<Box | null>((a, b) => (a ? union(a, b) : b), null);
      if (!box) return;
      setHole(at ? box : null);
      const a = api.getAppState();
      const side = a.width < 700 ? 10 : 34;
      const top = held ? 58 : a.width < 700 ? 60 : 84; // the drawing tools lie along the top, except with the Examiner
      const foot = a.width < 700 ? 90 : 62;
      const w = a.width - 2 * side;
      const h = a.height - top - foot;
      const fit = Math.min(w / box.width, h / box.height);
      const z = at ? Math.min(w / box.width, LARGE, Math.max(fit, READ)) : Math.max(0.1, Math.min(1, fit));
      const tall = box.height * z > h + 1;
      const to = { z, x: (side + (w - box.width * z) / 2) / z - box.x, y: (top + (tall ? 0 : (h - box.height * z) / 2)) / z - box.y };
      cancelAnimationFrame(raf.current);
      const put = (z: number, x: number, y: number) => api.updateScene({ appState: { zoom: { value: z }, scrollX: x, scrollY: y } as unknown as Parameters<Api["updateScene"]>[0]["appState"], captureUpdate: CaptureUpdateAction.NEVER });
      // nothing stays picked: the panel of colours that comes with it would lie over the slide
      api.updateScene({ appState: { selectedElementIds: {}, selectedGroupIds: {} }, captureUpdate: CaptureUpdateAction.NEVER });
      if (!glide || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return put(to.z, to.x, to.y);
      // the middle of the window travels in a straight line while the size changes, so the eye can follow it
      const mid = (z: number, x: number, y: number) => ({ x: a.width / 2 / z - x, y: a.height / 2 / z - y });
      const from = { z: a.zoom.value, ...mid(a.zoom.value, a.scrollX, a.scrollY) };
      const end = mid(to.z, to.x, to.y);
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, Math.max(0, now - start) / GLIDE_MS);
        const e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
        const z = from.z * (to.z / from.z) ** e;
        put(z, a.width / 2 / z - (from.x + (end.x - from.x) * e), a.height / 2 / z - (from.y + (end.y - from.y) * e));
        if (t < 1) raf.current = requestAnimationFrame(step);
      };
      raf.current = requestAnimationFrame(step);
    },
    [api, at, slides, held],
  );
  const lookNow = useRef(look);
  lookNow.current = look;

  // the first look waits for the board to be laid out and the notes to be on it; after that every move glides
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return void lookNow.current(true);
    let gone = false;
    void (async () => {
      const ready = () => byId(api, spec.sections[0].id) && (!notes?.briefing || note("briefing"));
      for (let i = 0; i < 200 && !gone && !ready(); i++) await new Promise((r) => setTimeout(r, 50));
      await document.fonts.ready;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (gone) return;
      setSheet(document.querySelector(".board-canvas .on-board"));
      lookNow.current(false);
      opened.current = true;
    })();
    return () => {
      gone = true;
    };
  }, [api, at, held, spec, notes]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  // the window changed size (the lesson was folded away), or the note being read did: look again, without a glide
  useEffect(() => {
    if (!sheet) return;
    const watch = new ResizeObserver(() => opened.current && requestAnimationFrame(() => lookNow.current(false)));
    const canvas = document.querySelector(".board-canvas");
    if (canvas) watch.observe(canvas);
    const n = at === "briefing" || at === "friction" ? note(at) : null;
    if (n) watch.observe(n);
    return () => watch.disconnect();
  }, [sheet, at]);

  // a section that grew with its answer, or was written on by the Examiner, keeps its whole slide clear; the view stays put
  useEffect(() => {
    if (!sheet || !at) return;
    const again = () => setHole((was) => { const b = boxOf(api, at); return b && JSON.stringify(b) !== JSON.stringify(was) ? b : was; });
    again();
    const t = setInterval(again, 700);
    return () => clearInterval(t);
  }, [api, sheet, at, rev]);

  useEffect(
    () =>
      api.onScrollChange((_x, y, zoom) => {
        const b = at ? boxOf(api, at) : null;
        setMore(!!b && (b.y + b.height + y) * zoom.value > api.getAppState().height - 8);
      }),
    [api, at],
  );

  const i = slides.findIndex((s) => s.id === (at ?? last.current));
  const down = () => {
    const a = api.getAppState();
    api.updateScene({ appState: { scrollY: a.scrollY - (a.height * 0.6) / a.zoom.value } as unknown as Parameters<Api["updateScene"]>[0]["appState"], captureUpdate: CaptureUpdateAction.NEVER });
  };
  return (
    <>
      {sheet && createPortal(<div className={`slide-hole${hole ? " on" : ""}`} style={hole ? { left: hole.x - EDGE, top: hole.y - EDGE, width: hole.width + 2 * EDGE, height: hole.height + 2 * EDGE } : undefined} />, sheet)}
      <nav className="slides" aria-label="Sections of the board">
        {at && more && <button className="slides-more" onClick={down}>More below ↓</button>}
        <button className="btn small alt" onClick={() => setAt(at ? null : last.current)} aria-pressed={!at}>{at ? "Whole board" : "Back to slides"}</button>
        <div className="slides-mid">
          <span className="slides-name" aria-live="polite">{at ? slides[i]?.name : "The whole board"}</span>
          <span className="slides-dots">
            {slides.map((s) => (
              <button key={s.id} className={`slides-dot ${s.state}`} onClick={() => setAt(s.id)} aria-current={s.id === at ? "step" : undefined} aria-label={s.name} title={s.name} />
            ))}
          </span>
        </div>
        <button className="btn small alt" disabled={!at || i <= 0} onClick={() => setAt(slides[i - 1].id)}>‹ Back</button>
        <button className="btn small" disabled={!at || i >= slides.length - 1} onClick={() => setAt(slides[i + 1].id)}>Next ›</button>
      </nav>
    </>
  );
}
