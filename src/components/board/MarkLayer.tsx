"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type Controls, type Mark, MARK_LINE, type MarkMeasure, marksInWords, PEN_COLOURS, type Placed, placeOnBoard, strokesOf } from "@/lib/board/marks";
import type { BoardSpec } from "@/lib/board/spec";
import { type Marking, MarkingPen } from "./MarkingPen";
import { type Api, live } from "./scene";

const HAND = "Excalifont, Xiaolai, cursive";

let ctx: CanvasRenderingContext2D | null = null;
const measure: MarkMeasure = (text, size, max) => {
  ctx ||= document.createElement("canvas").getContext("2d")!;
  ctx.font = `${size}px ${HAND}`;
  const width = ctx.measureText(text).width;
  return { width: Math.min(width, max), height: Math.max(1, Math.ceil(width / max)) * size * MARK_LINE };
};

/** The handwriting arrives in pieces, by the letters used: fetch the ones these marks need, but do not wait for ever. */
const letters = (marks: Mark[]) => Promise.race([document.fonts.load(`20px Excalifont`, marks.map((m) => m.text).join(" ") || "a").catch(() => []), new Promise((r) => setTimeout(r, 4000))]);

/** Where the controls at each section's foot stand, in board coordinates. They are real HTML with no element on the board, so they
 *  are read off the page: a strip is placed in board coordinates by its own left and top, and what is in it is measured against it,
 *  which holds at any zoom, and on a phone, where strips are drawn larger. */
function controlsOf(api: Api): Controls {
  const out: Controls = {};
  const board = document.querySelector(".board-canvas .on-board");
  const zoom = api.getAppState().zoom.value;
  board?.querySelectorAll<HTMLElement>("[data-controls]").forEach((section) => {
    const strip = section.querySelector<HTMLElement>(".strip.foot");
    if (!strip || strip.style.visibility === "hidden") return;
    const base = strip.getBoundingClientRect();
    if (!base.width) return;
    const box = (r: DOMRect) => ({ x: strip.offsetLeft + (r.left - base.left) / zoom, y: strip.offsetTop + (r.top - base.top) / zoom, width: r.width / zoom, height: r.height / zoom });
    const words = (el: Element) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return box(range.getBoundingClientRect());
    };
    const done = strip.querySelector(".kpi");
    out[section.dataset.controls!] = {
      done: done ? box(done.getBoundingClientRect()) : undefined,
      foot: [...strip.children].flatMap((c) => (c === done ? [...c.children].map(words) : [c.matches(".lbl") ? words(c) : box(c.getBoundingClientRect())])),
    };
  });
  return out;
}

const placeNow = (api: Api, spec: BoardSpec, marks: Mark[]) => placeOnBoard(spec, live(api), marks, measure, controlsOf(api));

/** The marks as they stand on the board now, for the downloaded picture. */
export async function marksForPicture(api: Api, spec: BoardSpec, marks: Mark[]): Promise<Placed[]> {
  await letters(marks);
  return placeNow(api, spec, marks);
}

/** All the board the marks take up. */
export function marksBounds(placed: Placed[]): [number, number, number, number] {
  const all = placed.flatMap((p) => [p.box, ...(p.ring ? [p.ring] : [])]);
  return [Math.min(...all.map((b) => b.x)) - 12, Math.min(...all.map((b) => b.y)) - 12, Math.max(...all.map((b) => b.x + b.width)) + 12, Math.max(...all.map((b) => b.y + b.height)) + 12];
}

/** Paint the marks on a canvas already set to board coordinates. */
export function paintMarks(g: CanvasRenderingContext2D, placed: Placed[]) {
  g.save();
  g.lineCap = g.lineJoin = "round";
  for (const p of placed) {
    const colour = PEN_COLOURS[p.mark.pen];
    // every halo before any ink, so one stroke's halo does not cut the stroke it crosses
    const strokes = strokesOf(p);
    for (const halo of [true, false])
      for (const s of strokes.filter((x) => !halo || !x.bare)) {
        g.strokeStyle = halo ? "#ffffff" : colour;
        g.lineWidth = s.width + (halo ? 4 : 0);
        g.stroke(new Path2D(s.d));
      }
    const t = p.text;
    if (!t) continue;
    g.save();
    g.translate(t.x + t.width / 2, t.y + t.height / 2);
    g.rotate((t.turn * Math.PI) / 180);
    g.font = `${t.size}px ${HAND}`;
    g.textBaseline = "alphabetic";
    const each = (draw: (line: string, x: number, y: number) => void) => t.lines.forEach((l, i) => draw(l, -t.width / 2, -t.height / 2 + (i * MARK_LINE + 0.92) * t.size));
    g.strokeStyle = "#ffffff";
    g.lineWidth = t.size * 0.3;
    each((l, x, y) => g.strokeText(l, x, y));
    g.fillStyle = colour;
    each((l, x, y) => g.fillText(l, x, y));
    g.restore();
  }
  g.restore();
}

/** Marks already shown once are not drawn on again when they are hidden and brought back, or when more arrive after them. */
const drawn = new Set<string>();
const keyOf = (p: Placed) => `${p.index}:${p.mark.section}:${p.mark.where}:${p.mark.item}:${p.mark.column}:${p.mark.text}`;

/** The Examiner's marks, written over the board. They are a layer of the page and never elements of the drawing: the student's
 *  work, its file and the pictures of it do not know of them. The layer stands inside the sheet that holds the board's controls,
 *  which already follows every scroll and zoom, so the marks and the controls they speak of can never drift apart. */
export function MarkLayer({ api, spec, marks, rev, marking }: { api: Api; spec: BoardSpec; marks: Mark[]; rev: number; /** they are being written now, by the professor's pen; null when they only stand there */ marking: Marking | null }) {
  const [, again] = useState(0);
  const byPen = !!marking;
  const [sheet, setSheet] = useState<Element | null>(null);
  const [ready, setReady] = useState<Mark[] | null>(null);
  const [placed, setPlaced] = useState<Placed[]>([]);
  // marks that were on the board already when it was opened are drawn on once, quickly one after another
  const turns = useRef(new Map<string, number>());

  // the controls come up a moment after the board does
  useEffect(() => {
    let raf = 0;
    const look = () => {
      const el = document.querySelector(".board-canvas .on-board");
      if (el) setSheet(el);
      else raf = requestAnimationFrame(look);
    };
    look();
    return () => cancelAnimationFrame(raf);
  }, [api]);

  useEffect(() => {
    let gone = false;
    void letters(marks).then(() => !gone && setReady(marks));
    return () => {
      gone = true;
    };
  }, [marks]);

  // again whenever the board changes: a section that grows pushes the ones under it down, and their marks go with them
  useEffect(() => {
    if (!sheet || ready !== marks) return;
    const place = () => {
      const next = placeNow(api, spec, marks);
      const fresh = next.filter((p) => !drawn.has(keyOf(p)));
      fresh.forEach((p, i) => {
        if (!byPen) turns.current.set(keyOf(p), i);
        drawn.add(keyOf(p));
      });
      setPlaced((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
    };
    place();
    // and once more when the controls have settled into the room kept for them
    const later = setTimeout(place, 600);
    return () => clearTimeout(later);
  }, [api, spec, marks, rev, sheet, ready, byPen]);

  // (while a new mark's letters load, the ones already there stay)
  if (!sheet || !placed.length) return null;
  return (
    <>
    {createPortal(
    <svg className="mark-layer" width={1} height={1} role="img" aria-label={marksInWords(marks, spec)}>
      {placed.map((p) => {
        const t = p.text;
        return (
          <g key={keyOf(p)} className={marking && !marking.written.has(keyOf(p)) ? "unwritten" : turns.current.has(keyOf(p)) ? "fresh" : undefined} color={PEN_COLOURS[p.mark.pen]} style={{ "--turn": turns.current.get(keyOf(p)) ?? 0 } as React.CSSProperties} data-mark={p.index} data-section={p.mark.section} data-how={p.how}>
            {/* every halo before any ink, so one stroke's halo does not cut the stroke it crosses */}
            {strokesOf(p).map((s, i) => !s.bare && <path key={`h${i}`} className="mark-halo" d={s.d} strokeWidth={s.width + 4} pathLength={1} />)}
            {strokesOf(p).map((s, i) => <path key={i} d={s.d} strokeWidth={s.width} pathLength={1} />)}
            {t && (
              <text className="mark-words" fontSize={t.size} strokeWidth={t.size * 0.3} transform={`rotate(${t.turn} ${t.x + t.width / 2} ${t.y + t.height / 2})`}>
                {t.lines.map((l, i) => <tspan key={i} x={t.x} y={t.y + (i * MARK_LINE + 0.92) * t.size}>{l}</tspan>)}
              </text>
            )}
          </g>
        );
      })}
    </svg>,
    sheet,
    )}
    {marking && <MarkingPen api={api} spec={spec} sheet={sheet} placed={placed} keyOf={keyOf} marking={marking} wrote={() => again((n) => n + 1)} />}
    </>
  );
}
