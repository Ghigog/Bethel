"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { BoardSpec } from "@/lib/board/spec";
import { NARROW, ROW } from "@/lib/board/layout";
import type { BoardNotes } from "../Board";
import { type Api, byId, fitNoteRoom } from "./scene";
import { tr } from "@/lib/i18n";

/* The exercise, pinned on the board beside the work it is about, for the student to refer to while working. The Praxis
   is not here: the sections carry it out step by step. The notes are laid over the board like its controls (scene
   units, moved with it), never drawn into it, so the board file and what the Examiner reads stay the student's work. */

const LEFT = 40; // where layout() starts the first section, for the moment before the board is drawn
const TOP = 60;
const NAME = 44; // room for a section's name above its frame
const BRIEF = 980; // the Briefing fills a slide of its own at a size that can be read
const SIDE = 330; // a Troubleshooting note's width

type Box = { x: number; y: number; right: number; bottom: number };

export function Notes({ notes, spec, api, rev, marked, remarked, held }: { notes: BoardNotes; spec: BoardSpec; api: Api; rev: number; /** the Examiner's marks are on the board: the warnings make way for them */ marked: boolean; /** and some of them are about the whole board, beside the Briefing's title */ remarked: boolean; /** the Examiner has the board: nothing on it may move */ held: boolean }) {
  const [phone] = useState(() => window.innerWidth <= 760);
  const [again, setAgain] = useState(0);
  const columns = useRef(new Map<string, HTMLDivElement>());
  // the notes stand as tall as their words need, which only the page can tell: the section makes room for exactly that, so
  // the notes never cover the Dossier box or the work under them (also on boards laid out before)
  const settle = () => {
    if (held) return;
    let moved = false;
    for (const [sid, el] of columns.current) if (el.isConnected && fitNoteRoom(api, sid, el.offsetHeight)) moved = true;
    if (moved) setAgain((n) => n + 1);
  };
  useLayoutEffect(settle);
  // the words may take other room once the fonts are in, or when a note is opened or folded
  useEffect(() => {
    let live = true;
    document.fonts?.ready.then(() => live && settle());
    const watch = new ResizeObserver(() => settle());
    for (const el of columns.current.values()) watch.observe(el);
    return () => {
      live = false;
      watch.disconnect();
    };
  });
  void again;
  void rev; // the frames are read again whenever the board changes
  const frames = spec.sections
    .map((s) => {
      const f = byId(api, s.id);
      return f ? { id: s.id, n: spec.sections.indexOf(s) + 1, title: s.title, x: f.x as number, y: f.y as number, right: (f.x + f.width) as number, bottom: (f.y + f.height) as number } : null;
    })
    .filter(Boolean) as (Box & { id: string; n: number; title: string })[];
  const left = frames.length ? Math.min(...frames.map((f) => f.x)) : LEFT;
  const top = frames.length ? Math.min(...frames.map((f) => f.y)) : TOP;
  const boardRight = frames.length ? Math.max(...frames.map((f) => f.right)) : LEFT;
  const bottom = frames.length ? Math.max(...frames.map((f) => f.bottom)) : TOP;
  // no wider than the first row of sections
  const firstRow = frames.filter((f) => Math.abs(f.y - top) < 5);
  const wide = phone ? NARROW : firstRow.length ? Math.max(NARROW + 200, Math.max(...firstRow.map((f) => f.right)) - left) : ROW;

  // the sections stand in rows: each row's warnings go in a column to its right, in the order of the sections
  const rows: { y: number; right: number; ids: string[] }[] = [];
  for (const f of frames) {
    const row = rows.find((r) => Math.abs(r.y - f.y) < 5);
    if (row) {
      row.right = Math.max(row.right, f.right);
      row.ids.push(f.id);
    } else rows.push({ y: f.y, right: f.right, ids: [f.id] });
  }

  return (
    <>
      {notes.briefing && (
        <Note kind="briefing" title={tr("Briefing")} kicker={notes.title} x={left} y={top - NAME} width={Math.min(wide, BRIEF)} up folded={remarked} html={notes.briefing} />
      )}
      {!marked &&
        frames.map((f) => {
          const mine = notes.troubles.filter((t) => t.section === f.id);
          // in the room the board kept for them in the section; a board laid out before had none: then to the right of its row
          const room = byId(api, `${f.id}:notes`);
          return mine.length && room ? (
            <div key={f.id} ref={(el) => { if (el) columns.current.set(f.id, el); else columns.current.delete(f.id); }} className="board-notes-side" style={{ left: room.x, top: room.y, width: room.width }}>
              {mine.map((t, i) => <Note key={i} kind="trouble" title={t.title} kicker={tr("If it goes wrong")} html={t.html} folded={false} />)}
            </div>
          ) : null;
        })}
      {!marked &&
        rows.map((r) => {
          const mine = notes.troubles.filter((t) => r.ids.includes(t.section) && !byId(api, `${t.section}:notes`)).sort((a, b) => r.ids.indexOf(a.section) - r.ids.indexOf(b.section));
          if (!mine.length) return null;
          return (
            // right of the whole board, so a long column never lies over a wider row below
            <div key={r.y} className="board-notes-side" style={{ left: boardRight + 48, top: r.y, width: SIDE }}>
              {mine.map((t, i) => {
                const f = frames.find((f) => f.id === t.section)!;
                return <Note key={i} kind="trouble" title={t.title} kicker={tr("If it goes wrong · {n} · {title}", { n: f.n, title: f.title })} html={t.html} folded={false} />;
              })}
            </div>
          );
        })}
      {notes.friction && frames.length > 0 && (
        <Note kind="friction" title={tr("Socratic Friction")} kicker={tr("Turn these over as you work, and after")} x={left} y={bottom + 56} width={Math.min(wide, 1040)} html={notes.friction} folded={false} />
      )}
    </>
  );
}

function Note({ kind, title, kicker, html, x, y, width, up, folded }: { kind: string; title: string; kicker: string; html: string; x?: number; y?: number; width?: number; up?: boolean; folded: boolean }) {
  const [open, setOpen] = useState(!folded);
  useEffect(() => setOpen(!folded), [folded]);
  const placed = x !== undefined;
  return (
    <div className={`board-note ${kind}${up ? " up" : ""}`} style={placed ? { left: x, top: y, width: open ? width : 460 } : undefined}>
      <button className="board-note-title" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="grow">
          <span className="board-note-kicker">{kicker}</span>
          {title}
        </span>
        <span aria-hidden>{open ? "▾" : "▸"}</span>
      </button>
      {open && <div className="prose" dangerouslySetInnerHTML={{ __html: html }} />}
    </div>
  );
}
