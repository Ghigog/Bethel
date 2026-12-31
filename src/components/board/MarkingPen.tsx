"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MARK_LINE, nextMark, type Placed } from "@/lib/board/marks";
import type { BoardSpec } from "@/lib/board/spec";
import { type Box, inView, union } from "@/lib/board/slides";
import type { Api } from "./scene";
import { paneOf } from "./Slides";
import { tr } from "@/lib/i18n";

/* The professor's pen as they mark a board: one hand, that goes from mark to mark and draws each as it would be drawn by hand,
   with the view going from section to section along with it. The marks are already in their places on the mark layer, unseen
   (class "unwritten"); this only uncovers them, so nothing of it is kept anywhere. */

type Pt = [number, number];
/** A piece of a mark, or the pen's way to the next piece. `at`: draw it so far (0 to 1), and say where the tip is. */
type Piece = { ms: number; at: (k: number) => Pt };
type Job = { key: string; pieces: Piece[] | null; /** ms into it */ t: number; /** the view was sent here, at this time */ sent: number | null };

/** What the marking needs of the board it is done on. */
export type Marking = {
  /** the marks already written, by key; the rest wait for the pen */
  written: Set<string>;
  name: string;
  colour: string;
  /** the slide being looked at */
  slide: string | null;
  /** the slide where remarks on the whole board stand */
  first: string;
  /** the view goes where the pen goes, until the student moves the board themselves */
  following: boolean;
  follow: () => void;
  /** bring a slide into view, and the part of it that is being marked */
  go: (slide: string, on: Box) => void;
};

const IDLE_MS = 4000; // the pen is put away after so long with nothing to write
const HOP_MS = 130;
const LETTER_MS = 26;
const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const way = (from: Pt, to: () => Pt, ms: number): Piece => ({ ms, at: (k) => { const b = to(); return [from[0] + (b[0] - from[0]) * ease(k), from[1] + (b[1] - from[1]) * ease(k)]; } });

/** A mark's own lines and words, piece by piece in the order a hand makes them. */
function piecesOf(g: SVGGElement, p: Placed, clip: SVGPathElement): Piece[] {
  const out: Piece[] = [];
  const add = (piece: Piece) => {
    const last = out.at(-1);
    if (last) out.push({ ms: HOP_MS, at: (k) => way(last.at(1), () => piece.at(0), 0).at(k) });
    out.push(piece);
  };
  const halos = [...g.querySelectorAll<SVGPathElement>(".mark-halo")];
  g.querySelectorAll<SVGPathElement>("path:not(.mark-halo)").forEach((ink, i) => {
    const length = ink.getTotalLength();
    add({
      ms: clamp(length * 1.1, 170, 750),
      at: (k) => {
        for (const el of halos[i] ? [halos[i], ink] : [ink]) Object.assign(el.style, { opacity: k > 0 ? "1" : "0", strokeDashoffset: String(1 - k) });
        const { x, y } = ink.getPointAtLength(length * k);
        return [x, y];
      },
    });
  });
  const words = g.querySelector<SVGTextElement>(".mark-words");
  const t = p.text;
  if (!words || !t) return out;
  const lines = [...words.querySelectorAll("tspan")].map((el) => el.getComputedTextLength());
  const edge = t.size * 0.2; // the white round the letters
  const turn = (t.turn * Math.PI) / 180;
  lines.forEach((width, i) =>
    add({
      ms: Math.max(120, t.lines[i].length * LETTER_MS),
      at: (k) => {
        // the words are uncovered from left to right, a line at a time
        const row = (n: number, w: number) => `M ${t.x - edge} ${t.y + n * MARK_LINE * t.size - edge} h ${w + edge} v ${MARK_LINE * t.size + edge} h ${-w - edge} z`;
        if (k > 0) {
          clip.setAttribute("d", [...lines.slice(0, i).map((w, n) => row(n, w + edge)), row(i, width * k + (k === 1 ? edge : 0))].join(" "));
          Object.assign(words.style, { visibility: "visible", clipPath: "url(#mark-written)" });
        }
        // up and down with the letters, and turned as the words are
        const [x, y] = [width * k - t.width / 2, (i * MARK_LINE + 0.72 + 0.16 * Math.sin(k * t.lines[i].length * 2.4)) * t.size - t.height / 2];
        return [t.x + t.width / 2 + x * Math.cos(turn) - y * Math.sin(turn), t.y + t.height / 2 + x * Math.sin(turn) + y * Math.cos(turn)];
      },
    }),
  );
  return out;
}

export function MarkingPen({ api, spec, sheet, placed, keyOf, marking, wrote }: { api: Api; spec: BoardSpec; sheet: Element; placed: Placed[]; keyOf: (p: Placed) => string; marking: Marking; /** a mark is finished */ wrote: () => void }) {
  const now = useRef({ placed, marking, wrote });
  now.current = { placed, marking, wrote };
  const pen = useRef<SVGGElement>(null);
  const clip = useRef<SVGPathElement>(null);
  const job = useRef<Job | null>(null);
  const [tag, setTag] = useState(0); // the width of the name on the pen

  useEffect(() => {
    void document.fonts.ready.then(() => setTag((pen.current?.querySelector("text")?.getComputedTextLength() || 0) + 18));
  }, [marking.name]);

  useEffect(() => {
    let raf = 0;
    let before = performance.now();
    let tip: Pt | null = null;
    let idle = Infinity;
    let view = "";
    let still = 0; // how long the view has not moved
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const frame = (when: number) => {
      raf = requestAnimationFrame(frame);
      const dt = clamp(when - before, 0, 60); // (a page out of sight waits, and goes on where it was)
      before = when;
      const { placed, marking: m, wrote } = now.current;
      const el = pen.current;
      if (!el || !clip.current) return;
      const a = api.getAppState();
      const z = a.zoom.value;
      const seen = [a.scrollX, a.scrollY, z].join();
      still = seen === view ? still + dt : 0;
      view = seen;

      const waiting = placed.filter((p) => !m.written.has(keyOf(p)));
      let p = job.current && waiting.find((x) => keyOf(x) === job.current!.key);
      if (!p) {
        const last = job.current && placed.find((x) => keyOf(x) === job.current!.key);
        p = nextMark(waiting, spec, last?.mark.section ?? null);
        if (p) job.current = { key: keyOf(p), pieces: null, t: 0, sent: null };
      }
      const j = job.current;
      const g = p && sheet.querySelector<SVGGElement>(`.mark-layer [data-mark="${p.index}"]`);
      if (p && g && j) {
        idle = 0;
        // first the place is brought into view, then the pen writes there
        const slide = p.mark.section || m.first;
        const on = p.ring ? union(p.box, p.ring) : p.box;
        if (m.following && j.sent === null && (m.slide !== slide || !inView({ zoom: z, scrollX: a.scrollX, scrollY: a.scrollY }, on, paneOf(api, true)))) {
          j.sent = when;
          still = 0;
          m.go(slide, on);
        }
        const moving = j.sent !== null && when - j.sent < 2500 && (when - j.sent < 120 || still < 100);
        if (!j.pieces) {
          const own = piecesOf(g, p, clip.current);
          const to = () => own[0].at(0);
          const from: Pt = tip ?? [to()[0] + 90, to()[1] + 120];
          const far = Math.hypot(to()[0] - from[0], to()[1] - from[1]) * z;
          j.pieces = [way(from, to, j.sent !== null ? 900 : clamp(far * 0.8, 160, 600)), ...own];
        }
        // quicker when many wait: they are talking again before long
        const pace = 1 + clamp((waiting.length - 4) / 8, 0, 1);
        const reach = j.pieces[0].ms;
        j.t += dt * pace;
        if (moving) j.t = Math.min(j.t, reach);
        let t = j.t;
        for (const [i, piece] of j.pieces.entries()) {
          // (for those who want no movement each mark is there at once, and the next after the same time)
          const k = calm && i > 0 && j.t > reach ? 1 : clamp(t / piece.ms, 0, 1);
          tip = piece.at(k);
          if (k < 1) break;
          t -= piece.ms;
        }
        if (j.t >= j.pieces.reduce((n, x) => n + x.ms, 0) + 140) {
          m.written.add(j.key);
          g.querySelectorAll<SVGElement>("path, text").forEach((x) => x.removeAttribute("style"));
          g.classList.remove("unwritten");
          wrote();
        }
      } else idle += dt;
      el.style.opacity = tip && idle < IDLE_MS ? "1" : "0";
      if (tip) el.setAttribute("transform", `translate(${tip[0]} ${tip[1]}) scale(${clamp(z * 1.15, 0.5, 1.1) / z})`);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [api, spec, sheet, keyOf]);

  const more = placed.some((p) => !marking.written.has(keyOf(p)));
  const pane = document.querySelector(".board-canvas");
  return (
    <>
      {createPortal(
        <svg className="marking-pen" width={1} height={1} aria-hidden>
          <clipPath id="mark-written"><path ref={clip} /></clipPath>
          <g ref={pen} style={{ opacity: 0 }}>
            <g transform="rotate(-43)">
              <path d="M 0 0 L 13 -6 H 50 V 6 H 13 Z" fill={marking.colour} stroke="#fff" strokeWidth={2} />
              <rect x={13} y={-6} width={3} height={12} fill="#fff" />
            </g>
            <rect x={36} y={-62} width={tag} height={25} rx={12} fill={marking.colour} />
            <text x={45} y={-44} fill="#fff">{marking.name}</text>
          </g>
        </svg>,
        sheet,
      )}
      {pane && more && !marking.following && createPortal(
        <button className="btn small marking-follow" onClick={() => { if (job.current) job.current.sent = null; marking.follow(); }}>{tr("Follow {the}", { the: marking.name === tr("The Examiner") ? tr("the Examiner") : marking.name })}</button>,
        pane,
      )}
    </>
  );
}
