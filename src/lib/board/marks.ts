import { readBoard } from "./extract";
import type { Box } from "./geo";
import type { BoardSpec, Section } from "./spec";
import { msg, tr } from "../i18n";

/* The Examiner's marks on a board: what a teacher writes on handed-in work, in three pens.
   They are a layer of their own, kept beside the board ("Lesson N - Title.marks.json") and drawn over it:
   the student's own work, the .excalidraw file, is never changed by them.
   Shared by the server (the Viva asks for them and keeps them) and the browser (which draws them). Pure. */

/** green: sound work · red: wrong or missing work · blue: everything else (a question, a remark). */
export type Pen = "green" | "red" | "blue";
/** What is drawn beside the words: a tick, a cross, a ring round the thing marked, or nothing. */
export type Sign = "tick" | "cross" | "circle" | "none";

export type Mark = {
  /** the section's id ("s3"), or "" for a remark on the board as a whole */
  section: string;
  /** what in the section it points at: all of it, its "Done when" list, or one item, row or cell */
  where: "section" | "done" | "item";
  /** from 0: the row of a table, or the item of a checklist, slots, trials, photos or cards; -1 when not about one */
  item: number;
  /** from 0: the column of a table; -1 for the whole row, or when not a table */
  column: number;
  pen: Pen;
  sign: Sign;
  /** the words, short enough to write by hand */
  text: string;
  /** written large: work that is missing outright */
  loud: boolean;
};

/** What in its section a mark points at, for a reader without the board: " (done when)", " (First, Heat)", or nothing for the whole section. */
export function markPlace(m: Mark, sec: Section | undefined): string {
  if (m.where === "done") return " (done when)";
  if (m.where !== "item") return "";
  if (sec?.kind !== "table") return ` (${sec?.items[m.item] || `item ${m.item + 1}`})`;
  return ` (${[sec.rows[m.item] || `row ${m.item + 1}`, m.column >= 0 ? sec.columns[m.column] : ""].filter(Boolean).join(", ")})`;
}

/** One line of "What the board shows": a section and what the Examiner found there, in a few words. */
export type TallyRow = { title: string; finding: string; pen: Pen };

/** What is kept beside the board. `viva` is the examination the marks belong to. */
export type MarksFile = { version: 1; viva: string; at: string; verdict: string | null; marks: Mark[]; tally: TallyRow[] };

export const MAX_MARKS = 24;
export const MAX_MARK_TEXT = 160;

const PENS: Pen[] = ["green", "red", "blue"];
const SIGNS: Sign[] = ["tick", "cross", "circle", "none"];

/** What the Examiner is asked for. Numbers count from 1 as a person would, and 0 means "none". */
export const MARKS_SCHEMA = {
  type: "array",
  description:
    "Your marks on the student's board, as a teacher writes on handed-in work. Each is a few words in your own hand beside the thing it is about. Mark every section that asks the student for work at least once. At most 24 in all.",
  items: {
    type: "object",
    additionalProperties: false,
    required: ["section", "where", "item", "column", "pen", "sign", "comment", "loud"],
    properties: {
      section: { type: "number", description: "The section's number as given in lab_board, from 1. 0 for a remark on the board as a whole." },
      where: { type: "string", enum: ["section", "done", "item"], description: "section: the section as a whole. done: its list of KPI items to tick. item: one row, cell or item in it." },
      item: { type: "number", description: "With where=item: which row of a table, or which item of a list, counting from 1 in the order lab_board shows them. Otherwise 0." },
      column: { type: "number", description: "With where=item in a table: which column, counting from 1, or 0 for the whole row. Otherwise 0." },
      pen: { type: "string", enum: PENS, description: "green for sound work, red for wrong or missing work, blue for anything else: a question, a remark." },
      sign: { type: "string", enum: SIGNS, description: "tick (with green), cross (with red), circle to ring the exact thing that is wrong, or none." },
      comment: { type: "string", description: "What you write beside it: at most about fifteen words, plain text, no Markdown." },
      loud: { type: "boolean", description: "true to write it large, for work that is missing outright. Use it rarely." },
    },
  },
};

export const TALLY_SCHEMA = {
  type: "array",
  description: "One line for each section that holds the student's work, in board order: what you found there, in at most four words (\"11 of 12 right\", \"0 of 2 ticked\", \"Not started\").",
  items: {
    type: "object",
    additionalProperties: false,
    required: ["section", "finding", "pen"],
    properties: { section: { type: "number" }, finding: { type: "string" }, pen: { type: "string", enum: PENS } },
  },
};

type Raw = Record<string, unknown>;
const int = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : 0);
const EMPHASIS = /(^|[^\w*_])(\*{1,3}|_{1,3})(?=\S)(.+?)(?<=\S)\2(?![\w*_])/g;
/** Handwriting has no Markdown: its marks go, but a sign that means something ("5 > 3", "3 * 4", "#2") stays. */
const plain = (v: unknown, max: number) =>
  String(v ?? "")
    .replace(/^\s*(?:#{1,6}|>|[-*+])\s+/gm, "")
    .replace(/`+/g, "")
    .replace(EMPHASIS, "$1$3")
    .replace(EMPHASIS, "$1$3") // emphasis inside emphasis
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();

/** How many rows or items a section has that a mark can point at. */
export function itemCount(s: Section): number {
  if (s.kind === "table") return s.rows.length;
  if (["checklist", "slots", "excerpt", "trials", "photos", "cards", "figure"].includes(s.kind)) return s.items.length;
  return 0;
}

/** The Examiner's answer made safe to keep and draw: known sections only, known pens, short plain words.
 *  A mark that points at a row or cell the section does not have falls back to the section as a whole. */
export function cleanMarks(raw: unknown, spec: BoardSpec | null): Mark[] {
  if (!Array.isArray(raw)) return [];
  const sections = spec?.sections || [];
  const out: Mark[] = [];
  for (const r of raw as Raw[]) {
    if (!r || typeof r !== "object") continue;
    const text = plain(r.comment ?? r.text, MAX_MARK_TEXT);
    const pen = PENS.includes(r.pen as Pen) ? (r.pen as Pen) : "blue";
    const sign = SIGNS.includes(r.sign as Sign) ? (r.sign as Sign) : "none";
    if (!text && sign === "none") continue;
    const n = int(r.section);
    const s = n >= 1 ? sections[n - 1] : undefined;
    if (n >= 1 && !s) continue;
    let where: Mark["where"] = r.where === "done" || r.where === "item" ? r.where : "section";
    let item = -1;
    let column = -1;
    if (!s) where = "section";
    else if (where === "done" && !s.success.length) where = "section";
    else if (where === "item") {
      item = int(r.item) - 1;
      if (item < 0 || item >= itemCount(s)) {
        where = "section";
        item = -1;
      } else if (s.kind === "table") {
        column = int(r.column) - 1;
        if (column < 0 || column >= s.columns.length) column = -1;
      }
    }
    out.push({ section: s?.id || "", where, item, column, pen, sign, text, loud: r.loud === true });
    if (out.length >= MAX_MARKS) break;
  }
  return out;
}

export function cleanTally(raw: unknown, spec: BoardSpec | null): TallyRow[] {
  if (!Array.isArray(raw)) return [];
  const sections = spec?.sections || [];
  const rows = new Map<number, TallyRow>(); // by section, so two sections of one title both count
  for (const r of raw as Raw[]) {
    const i = r && typeof r === "object" ? int(r.section) - 1 : -1;
    const s = sections[i];
    const finding = plain(r?.finding, 40);
    if (!s || !finding || rows.has(i)) continue;
    rows.set(i, { title: s.title, finding, pen: PENS.includes(r.pen as Pen) ? (r.pen as Pen) : "blue" });
  }
  return [...rows].sort(([a], [b]) => a - b).map(([, row]) => row);
}

/* ---------- where each mark goes on the board ----------
   Everything here is in the board's own coordinates and works on plain boxes, so the same placement is
   drawn over the live board, painted into the downloaded picture, and checked by the tests. */

/** The size of `text` written by hand at `fontSize`, wrapped at `maxWidth` (Infinity for one line). */
export type MarkMeasure = (text: string, fontSize: number, maxWidth: number) => { width: number; height: number };

/** A section as the placement sees it: its frame, the part of it below the directions and above the controls, and whether the student left it blank. */
export type MarkFrame = Box & { id: string; work: Box; empty: boolean };
export type PlaceInput = {
  frames: MarkFrame[];
  /** `anchor`: the box of the very thing marked, or null for the section as a whole */
  marks: { mark: Mark; anchor: Box | null }[];
  /** what should stay readable: the student's work, Bethel's words, the controls */
  things?: Box[];
  /** the places an answer goes in, filled or not: a comment on one of them is never written in another */
  answers?: Box[];
  measure: MarkMeasure;
};

/** across: large over an empty section · margin: right of the section · inside: in a free spot in it · below: under it · over: on top of the work · top: above the board */
export type PlacedHow = "across" | "margin" | "inside" | "below" | "over" | "top";
export type Placed = {
  /** the mark's place in the list given */
  index: number;
  mark: Mark;
  how: PlacedHow;
  /** the comment and the sign beside it; no two of these overlap */
  box: Box;
  text: (Box & { size: number; lines: string[]; /** degrees, about its middle */ turn: number }) | null;
  /** a tick or a cross */
  sign: Box | null;
  /** the thing ringed */
  ring: Box | null;
  leader: { x1: number; y1: number; x2: number; y2: number } | null;
};

export const PEN_COLOURS: Record<Pen, string> = { green: "#1f8a3b", red: "#cf2a2a", blue: "#1d5fd0" };
export const MARK_LINE = 1.25;
const SIZE = 20;
const LOUD = 34;
const WIDTH = 320;
const LOUD_WIDTH = 480;
/** room a section's name takes above its frame */
const NAME = 28;
const APART = 8;

/** The ids of the board elements a mark points at, best first, ending with the section's frame.
 *  A "done" mark has none of its own: the "Done when" list is a control laid over the board, not an element (see placeOnBoard). */
export function anchorIds(s: Section, m: Mark): string[] {
  const id = (k: string) => `${s.id}:${k}`;
  const i = m.item;
  if (m.where === "item" && i >= 0) {
    if (s.kind === "table") return m.column >= 0 ? [id(`cell:${i}:${m.column}`), id(`row:${i}`), s.id] : [id(`row:${i}`), ...s.columns.map((_, j) => id(`cell:${i}:${j}`)), s.id];
    const key = { checklist: "check", slots: "slot", excerpt: "slot", trials: "card", cards: "card", photos: "photo:0", figure: "piece" }[s.kind as string];
    return key ? [id(`${key}:${i}`), s.id] : [s.id];
  }
  if (m.where === "section") {
    if (s.kind === "prediction" || s.kind === "statement") return [id("slot:0"), s.id];
    if (s.kind === "writing") return [id("page"), s.id];
    if (s.kind === "drawing" || s.kind === "figure" || s.kind === "map") return [id("area"), s.id];
  }
  return [s.id];
}

/** The box a mark points at, or null when only the section's frame is left. A whole table row is its cells taken together. */
export function anchorBox(s: Section, m: Mark, boxOf: (id: string) => Box | null | undefined): Box | null {
  const found = anchorIds(s, m).filter((id) => id !== s.id).map(boxOf).filter((b): b is Box => !!b);
  if (!found.length) return null;
  return s.kind === "table" && m.where === "item" && m.column < 0 ? union(found) : found[0];
}

const right = (b: Box) => b.x + b.width;
const bottom = (b: Box) => b.y + b.height;
const hit = (a: Box, b: Box, pad = 0) => a.x < right(b) + pad && right(a) + pad > b.x && a.y < bottom(b) + pad && bottom(a) + pad > b.y;
const free = (b: Box, list: Box[], pad = 0) => !list.some((x) => hit(b, x, pad));
const shared = (a: Box, b: Box) => Math.max(0, Math.min(right(a), right(b)) - Math.max(a.x, b.x)) * Math.max(0, Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y));
const between = (lo: number, v: number, hi: number) => Math.max(lo, Math.min(v, hi));
const gapX = (a: Box, b: Box) => Math.max(0, a.x - right(b), b.x - right(a));
const gapY = (a: Box, b: Box) => Math.max(0, a.y - bottom(b), b.y - bottom(a));
const gap = (a: Box, b: Box) => Math.hypot(gapX(a, b), gapY(a, b));
const within = (a: Box, b: Box) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && right(a) <= right(b) + 0.5 && bottom(a) <= bottom(b) + 0.5;
export function union(list: Box[]): Box {
  const x = Math.min(...list.map((b) => b.x));
  const y = Math.min(...list.map((b) => b.y));
  return { x, y, width: Math.max(...list.map(right)) - x, height: Math.max(...list.map(bottom)) - y };
}

/** Whether `a` reads as standing beside `b`: its middle is within the height of it. */
const level = (a: Box, b: Box) => a.y + a.height / 2 >= b.y && a.y + a.height / 2 <= bottom(b);

/** The same irregularity for the same mark, every time it is drawn. */
function dice(seed: number) {
  let a = (seed + 1) * 0x9e3779b1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Words broken into as few lines as fit, a sentence to a line where that costs nothing, and of about the same length. */
function wrapWords(text: string, size: number, max: number, measure: MarkMeasure) {
  let best = greedy(text, size, max, measure);
  if (best.lines.length < 2) return best;
  const stops = (b: { lines: string[] }) => b.lines.filter((l) => /[.?!]$/.test(l)).length;
  for (let w = best.width - 8; w > max * 0.4; w -= 8) {
    const next = greedy(text, size, w, measure);
    if (next.lines.length > best.lines.length) break;
    if (stops(next) >= stops(best)) best = next;
  }
  return best;
}
function greedy(text: string, size: number, max: number, measure: MarkMeasure): { lines: string[]; width: number } {
  const wide = (t: string) => measure(t, size, Infinity).width;
  const lines: string[] = [];
  let line = "";
  for (let word of text.split(" ").filter(Boolean)) {
    if (line && wide(`${line} ${word}`) <= max) {
      line += ` ${word}`;
      continue;
    }
    if (line) lines.push(line);
    // a word wider than the space there is gets broken rather than running off
    while (word.length > 1 && wide(word) > max) {
      let n = word.length - 1;
      while (n > 1 && wide(word.slice(0, n)) > max) n--;
      lines.push(word.slice(0, n));
      word = word.slice(n);
    }
    line = word;
  }
  if (line) lines.push(line);
  return { lines, width: Math.ceil(Math.max(0, ...lines.map(wide))) };
}

/** Decide where every mark is written. Same input, same answer. The marks of a section are taken from the top of it down,
 *  those beside the same thing in the order the Examiner made them. */
export function placeMarks({ frames, marks, things = [], answers = [], measure }: PlaceInput): Placed[] {
  const out: Placed[] = [];
  const written: Box[] = []; // comments already placed: never written over
  const walls = frames.map((f) => ({ x: f.x, y: f.y - NAME, width: f.width, height: f.height + NAME }));
  const ringOf = (m: Mark, a: Box | null): Box | null => {
    if (m.sign !== "circle" || !a || m.where === "section") return null; // (a ring round a whole section says nothing: its words stand alone)
    const dx = between(6, a.width * 0.05, 16);
    const dy = between(5, a.height * 0.08, 12);
    return { x: a.x - dx, y: a.y - dy, width: a.width + 2 * dx, height: a.height + 2 * dy };
  };
  const rings = marks.map(({ mark, anchor }) => ringOf(mark, anchor));
  const ringed = rings.filter((r): r is Box => !!r);
  const across = new Map<string, Box>(); // the large words on an empty section, for what is said under them

  type Block = { width: number; height: number; side: number; size: number; lines: string[]; textWidth: number };
  const block = (m: Mark, size: number, max: number, side = m.loud ? 54 : 32): Block => {
    const { lines, width } = wrapWords(m.text, size, max, measure);
    const s = m.sign === "tick" || m.sign === "cross" ? side : 0;
    const tall = lines.length * size * MARK_LINE;
    return { width: s + (s && lines.length ? 10 : 0) + width, height: Math.ceil(Math.max(s, tall)), side: s, size, lines, textWidth: width };
  };
  const put = (index: number, how: PlacedHow, b: Block, x: number, y: number) => {
    const { mark, anchor } = marks[index];
    const box = { x, y, width: b.width, height: b.height };
    const roll = dice(index);
    const tall = b.lines.length * b.size * MARK_LINE;
    // a slight slant, but never so much that a long line leaves its place
    const most = Math.min(2, (Math.atan2(5, b.textWidth / 2) * 180) / Math.PI);
    const text = b.lines.length ? { x: right(box) - b.textWidth, y: y + (b.height - tall) / 2, width: b.textWidth, height: tall, size: b.size, lines: b.lines, turn: Math.round((roll() * 1.4 - 1) * most * 100) / 100 } : null;
    const sign = b.side ? { x, y: y + (b.height - b.side) / 2, width: b.side, height: b.side } : null;
    const ring = rings[index];
    const from = ring || (mark.where === "section" ? null : anchor);
    let leader: Placed["leader"] = null;
    const away = from && b.width > 0 ? gap(box, from) : 0;
    if (from && away > (ring || (mark.where === "item" && !level(box, from)) ? 14 : 48) && (ring || how !== "margin" || gapY(box, from) > 24)) {
      // from the edge of the thing nearest the words, to the edge of the words nearest the thing
      const c = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const f = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
      const start = ring ? onEllipse(from, c) : { x: between(from.x, c.x, right(from)), y: between(from.y, c.y, bottom(from)) };
      const end = gapX(box, from) > 0 ? { x: c.x > f.x ? box.x - 6 : right(box) + 6, y: between(box.y + 8, f.y, bottom(box) - 8) } : { x: between(box.x + 8, f.x, right(box) - 8), y: c.y > f.y ? box.y - 4 : bottom(box) + 4 };
      leader = { x1: start.x, y1: start.y, x2: end.x, y2: end.y };
      if (!ring && gapX(box, from) === 0) {
        // from a long row the line may leave anywhere above the words: where it strikes through least
        const lo = Math.max(box.x, from.x) + 8;
        const hi = Math.min(right(box), right(from)) - 8;
        let least = Infinity;
        for (let x = lo; x <= hi; x += 8) {
          const path = { x: x - 5, y: Math.min(start.y, end.y), width: 10, height: Math.abs(end.y - start.y) };
          const cost = things.filter((t) => hit(path, t)).length * 1000 + Math.abs(x - c.x);
          if (cost < least) [least, leader] = [cost, { x1: x, y1: start.y, x2: x, y2: end.y }];
        }
      }
    }
    if (b.width > 0) written.push(box);
    out.push({ index, mark, how, box, text, sign, ring, leader });
  };

  const home = marks.map(({ mark }) => frames.findIndex((f) => f.id === mark.section));

  // remarks on the board as a whole: above the first section, the first of them highest
  const first = frames[0];
  const loose = marks.map((_, i) => i).filter((i) => home[i] < 0);
  if (loose.length) {
    // the exercise stands folded there, 460 wide: beside it when the board goes on that far, else above it
    const beside = !!first && Math.max(...frames.map(right)) > first.x + 460 + 24 + WIDTH;
    const x = first ? first.x + (beside ? 484 : 0) : 0;
    let y = first ? first.y - (beside ? NAME + 8 : 92) : 0;
    for (const i of loose.reverse()) {
      const m = marks[i].mark;
      const b = block(m, m.loud ? LOUD : SIZE, beside ? 620 : Math.max(200, (first?.width ?? 460) - 60));
      let at = { x, y: y - b.height, width: b.width, height: b.height };
      while (!free(at, [...things, ...written], APART)) at = { ...at, y: at.y - 6 };
      put(i, "top", b, at.x, at.y);
      y = at.y - 10;
    }
  }

  const order = marks
    .map((_, i) => i)
    .filter((i) => home[i] >= 0)
    .sort((i, j) => home[i] - home[j] || (marks[i].anchor ?? frames[home[i]].work).y - (marks[j].anchor ?? frames[home[j]].work).y || i - j);
  // the large words go down first, so what else is said of an empty section goes under them; then what is said of its
  // "Done when" list, which must stand by the list, before other comments take the room there
  const rank = (i: number) => (large(i) ? 0 : marks[i].mark.where === "done" ? 1 : 2);
  order.sort((i, j) => home[i] - home[j] || rank(i) - rank(j));
  function large(i: number) {
    const m = marks[i].mark;
    return m.loud && m.where === "section" && !!m.text && frames[home[i]].empty;
  }

  next: for (const i of order) {
    const { mark: m, anchor } = marks[i];
    const f = frames[home[i]];
    const work = f.work;
    const a = anchor ?? work;
    const whole = m.where === "section";
    const size = m.loud ? LOUD : SIZE;
    const max = m.loud ? LOUD_WIDTH : WIDTH;
    if (!m.text && m.sign !== "tick" && m.sign !== "cross") {
      // a ring and nothing said
      put(i, "over", block(m, size, max), a.x, a.y);
      continue;
    }

    if (large(i)) {
      const side = between(36, Math.min(work.height * 0.55, work.width * 0.16), 96);
      for (const s of [LOUD, 30, 26, 22, SIZE]) {
        const b = block(m, s, Math.min(640, work.width - 32 - (m.sign === "tick" || m.sign === "cross" ? side + 10 : 0)), side);
        const at = { x: work.x + (work.width - b.width) / 2, y: work.y + Math.max(0, (work.height - b.height) * 0.35), width: b.width, height: b.height };
        if (!within(at, work) || !free(at, written, APART)) continue;
        put(i, "across", b, at.x, at.y);
        across.set(f.id, out[out.length - 1].text!);
        continue next;
      }
    }
    const over = across.get(f.id);
    if (over && whole) {
      const b = block(m, SIZE, Math.min(480, right(work) - 16 - over.x));
      const at = { x: over.x, y: bottom(over) + 14, width: b.width, height: b.height };
      while (!free(at, written, APART)) at.y += 6;
      if (within(at, work)) {
        put(i, "inside", b, at.x, at.y);
        continue;
      }
    }

    const start = (h: number) => (a.height > 2 * h ? a.y + 8 : a.y + (a.height - h) / 2);

    // (a) the margin right of the last section in its row
    if (!frames.some((g) => g !== f && Math.abs(g.y - f.y) < 5 && g.x > f.x)) {
      const b = block(m, size, max);
      const at = { x: right(f) + 20, y: Math.max(f.y, start(b.height)), width: b.width, height: b.height };
      const from = at.y;
      while (at.y - from <= 260 && !(free(at, walls, 4) && free(at, written, APART) && free(at, things, 4))) at.y += 6;
      if (at.y - from <= 260) {
        put(i, "margin", b, at.x, at.y);
        continue;
      }
    }

    // (b) a free spot inside the section, near what is marked
    const near = things.filter((t) => hit(t, f));
    const inside = { x: f.x + 12, y: work.y, width: f.width - 24, height: bottom(f) - 10 - work.y };
    // (a cell is kept clear; a whole row or card may be written in where it is empty)
    const cell = m.where === "item" && m.column >= 0;
    const row = m.where === "item" && (a.height < 90 || cell);
    // written in another answer's place, a comment would be taken for one on that answer
    const others = whole ? [] : answers.filter((t) => hit(t, f) && !hit(t, a, -2));
    const keepOff = cell ? [...near, a] : near;
    // beside another row a comment would seem to speak of that one: on its own row first, then further off, joined to it by a line
    for (const [reach, beside] of row ? [[170, true], [0, true], [420, false]] as const : [[170, false], [0, true]] as const) {
      if (!reach) {
        // (or level with it in the margin on the left, when nothing stands there)
        if (m.where !== "item" || frames.some((g) => g !== f && Math.abs(g.y - f.y) < 5 && g.x < f.x)) continue;
        const b = block(m, size, max);
        const at = { x: f.x - 20 - b.width, y: Math.max(f.y, start(b.height)), width: b.width, height: b.height };
        const from = at.y;
        const clear = () => free(at, walls, 4) && free(at, written, APART) && free(at, things, 4);
        while (at.y - from <= 260 && !clear()) at.y += 6;
        if (!clear()) continue;
        put(i, "margin", b, at.x, at.y);
        continue next;
      }
      for (const w of [max, max * 0.75, max * 0.55]) {
        const b = block(m, size, w);
        let best: { x: number; y: number; cost: number } | null = null;
        for (let y = inside.y; y + b.height <= bottom(inside); y += 12)
          for (let x = inside.x; x + b.width <= right(inside); x += 12) {
            const at = { x, y, width: b.width, height: b.height };
            const off = whole ? 0 : gap(at, a);
            if (off > reach || (beside && !level(at, a))) continue;
            const cost = whole ? y - work.y + (x - work.x) * 0.3 : off + Math.abs(y - start(b.height)) + (x - inside.x) * 0.05;
            if (best && cost >= best.cost) continue;
            if (free(at, keepOff, 5) && free(at, others) && free(at, ringed, 4) && free(at, written, APART)) best = { x, y, cost };
          }
        if (best) {
          put(i, "inside", b, best.x, best.y);
          continue next;
        }
      }
    }

    // (c) the gap under the section
    for (const w of [max, f.width - 60]) {
      const b = block(m, size, w);
      let best: { x: number; y: number; cost: number } | null = null;
      for (let y = bottom(f) + 8; y <= bottom(f) + 60; y += 6)
        for (let x = f.x; x + b.width <= right(f); x += 12) {
          const at = { x, y, width: b.width, height: b.height };
          const cost = Math.abs(x - a.x) * 0.5 + y - bottom(f);
          if ((!best || cost < best.cost) && free(at, walls, 2) && free(at, things, 4) && free(at, written, APART)) best = { x, y, cost };
        }
      if (best) {
        put(i, "below", b, best.x, best.y);
        continue next;
      }
    }

    // (d) over the work, on whatever is least in the way
    const b = block(m, size, Math.min(max, inside.width - 60));
    let best: { x: number; y: number; cost: number } | null = null;
    for (let y = inside.y; y + b.height <= bottom(inside); y += 12)
      for (let x = inside.x; x + b.width <= right(inside); x += 12) {
        const at = { x, y, width: b.width, height: b.height };
        const own = m.where === "item" ? shared(at, a) * 2 : 0;
        const covered = others.reduce((n, t) => n + shared(at, t) * 3, near.reduce((n, t) => n + shared(at, t), own)) / (b.width * b.height);
        const cost = covered * 1500 + (whole ? y - work.y + (x - work.x) * 0.3 : gap(at, a) + (row && !level(at, a) ? 60 : 0));
        if ((!best || cost < best.cost) && free(at, written, APART)) best = { x, y, cost };
      }
    if (best) {
      put(i, "over", b, best.x, best.y);
      continue;
    }
    // no room left in it at all: under everything already said
    const at = { x: inside.x, y: bottom(f) + 8, width: b.width, height: b.height };
    while (!free(at, written, APART)) at.y += 6;
    put(i, "over", b, at.x, at.y);
  }
  return out.sort((p, q) => p.index - q.index);
}

/** Where the line from the middle of `b` towards `to` crosses the ellipse drawn in `b`. */
function onEllipse(b: Box, to: { x: number; y: number }) {
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const dx = (to.x - cx) / (b.width / 2 || 1);
  const dy = (to.y - cy) / (b.height / 2 || 1);
  const n = Math.hypot(dx, dy) || 1;
  return { x: cx + ((dx / n) * b.width) / 2, y: cy + ((dy / n) * b.height) / 2 };
}

/* ---------- from the elements on the board ---------- */

/** The little of an Excalidraw element (or of one of layout()'s skeletons) that the placement reads. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type BoardEl = Record<string, any>;
/** The controls laid over the board, which are no part of the drawing: each section's "Done when" list, and all that is written in its foot. */
export type Controls = Record<string, { done?: Box; foot?: Box[] }>;

/** Place the marks on a board as it stands. The "Done when" list is an HTML control without an element of its own, so its box
 *  comes from the page (`controls`); without it, it is taken as the lowest part of the room kept for controls at the section's foot. */
export function placeOnBoard(spec: BoardSpec, elements: readonly BoardEl[], marks: Mark[], measure: MarkMeasure, controls: Controls = {}): Placed[] {
  const live = elements.filter((e) => !e.isDeleted && e.opacity !== 0);
  const boxOf = (e: BoardEl): Box => {
    if (Array.isArray(e.points) && e.points.length) {
      const xs = e.points.map((p: number[]) => e.x + p[0]);
      const ys = e.points.map((p: number[]) => e.y + p[1]);
      return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
    }
    const b = { x: e.x, y: e.y, width: e.width ?? 0, height: e.height ?? 0 };
    if (e.type !== "text") return b;
    // a line of furniture is as wide as its section however short its words are: take the words
    const size = e.fontSize ?? 16;
    const lines = String(e.text ?? "").split("\n");
    const words = Math.max(...lines.map((l) => measure(l, size, Infinity).width));
    const height = e.height ?? size * 1.25 * lines.reduce((n, l) => n + Math.max(1, Math.ceil(measure(l, size, Infinity).width / (e.width || Infinity))), 0);
    return { ...b, width: e.width ? Math.min(e.width, words) : words, height };
  };
  const byId = new Map(live.map((e) => [e.id as string, e]));
  const things: Box[] = [];
  const answers: Box[] = [];
  for (const e of live) {
    const tag = e.customData?.bethel;
    const k = String(tag?.k ?? "");
    if (e.type === "rectangle" && /^(slot|cell|note|photo|card):/.test(k)) answers.push(boxOf(e));
    // empty places, cards and windows are room to write in; words, and whatever the student made, are not
    if (e.type !== "frame" && (e.type === "text" || !tag?.own || /^(do$|notes$|given:|head:|row:|pin:)/.test(k))) things.push(boxOf(e));
  }
  const done: Record<string, Box> = {};
  const work = readBoard(spec, { elements: live as never });
  const frames = spec.sections.flatMap((s, n): MarkFrame[] => {
    const e = byId.get(s.id);
    if (!e) return [];
    const f = boxOf(e);
    const foot: number = e.customData?.bethel?.state?.foot ?? 0;
    const words = live.filter((x) => x.customData?.bethel?.s === s.id && /^(do$|given:\d+$)/.test(x.customData.bethel.k ?? "")).map(boxOf);
    const area = s.kind === "map" ? byId.get(`${s.id}:area`) : undefined;
    const top = area ? area.y : words.length ? Math.max(...words.map(bottom)) + 12 : f.y + 12;
    const low = bottom(f) - (foot ? foot + 24 : 16);
    const c = controls[s.id];
    const band = { x: f.x + 16, y: bottom(f) - 12 - foot, width: f.width - 32, height: foot };
    if (c?.foot) things.push(...c.foot);
    else if (foot) things.push(band);
    // the map's tools stand between its directions and the map
    if (area && words.length) things.push({ x: f.x + 16, y: Math.max(...words.map(bottom)), width: f.width - 32, height: Math.max(0, area.y - Math.max(...words.map(bottom))) });
    const tall = Math.min(foot || 24, 34 + 22 * s.success.length);
    done[s.id] = c?.done ?? { x: band.x, y: bottom(f) - 12 - tall, width: band.width, height: tall };
    return [{ ...f, id: s.id, work: { x: f.x + 12, y: top, width: f.width - 24, height: Math.max(0, low - top) }, empty: work[n].empty }];
  });
  const find = (id: string) => (byId.has(id) ? boxOf(byId.get(id)!) : null);
  return placeMarks({
    frames,
    answers,
    things,
    measure,
    marks: marks.map((mark) => {
      const s = spec.sections.find((x) => x.id === mark.section);
      return { mark, anchor: !s ? null : mark.where === "done" ? (done[s.id] ?? null) : anchorBox(s, mark, find) };
    }),
  });
}

/* ---------- the pen strokes ---------- */

/** `bare`: drawn without the white edge, which would rub out what the stroke passes over. */
export type Stroke = { d: string; width: number; bare?: boolean };
const n1 = (v: number) => Math.round(v * 10) / 10;

/** The strokes of a mark as SVG paths, drawn by an unsteady hand that is unsteady the same way every time. */
export function strokesOf(p: Placed): Stroke[] {
  const roll = dice(p.index + 101);
  const out: Stroke[] = [];
  if (p.sign) {
    const { x, y, width: s } = p.sign;
    const w = between(2.6, s * 0.075, 5.5);
    const at = (fx: number, fy: number) => `${n1(x + (fx + (roll() - 0.5) * 0.08) * s)} ${n1(y + (fy + (roll() - 0.5) * 0.08) * s)}`;
    if (p.mark.sign === "tick") out.push({ d: `M ${at(0.06, 0.58)} Q ${at(0.2, 0.68)} ${at(0.32, 0.94)} Q ${at(0.52, 0.42)} ${at(0.96, 0.06)}`, width: w });
    else out.push({ d: `M ${at(0.08, 0.1)} Q ${at(0.52, 0.44)} ${at(0.92, 0.94)}`, width: w }, { d: `M ${at(0.92, 0.06)} Q ${at(0.46, 0.5)} ${at(0.06, 0.92)}`, width: w });
  }
  if (p.ring) {
    const { x, y, width, height } = p.ring;
    // once round and a little further, the end missing the beginning
    const pts: [number, number][] = [];
    const start = -2.2 + roll() * 0.5;
    for (let i = 0; i <= 13; i++) {
      const t = start + (i / 12) * Math.PI * 2;
      const r = 1 + (roll() - 0.5) * 0.07 + (i / 13) * 0.05;
      pts.push([x + width / 2 + (Math.cos(t) * r * width) / 2, y + height / 2 + (Math.sin(t) * r * height) / 2]);
    }
    let d = `M ${n1(pts[0][0])} ${n1(pts[0][1])}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b, c, e] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]];
      d += ` C ${n1(b[0] + (c[0] - a[0]) / 6)} ${n1(b[1] + (c[1] - a[1]) / 6)} ${n1(c[0] - (e[0] - b[0]) / 6)} ${n1(c[1] - (e[1] - b[1]) / 6)} ${n1(c[0])} ${n1(c[1])}`;
    }
    out.push({ d, width: 3 });
  }
  if (p.leader) {
    const { x1, y1, x2, y2 } = p.leader;
    const sag = Math.min(18, Math.hypot(x2 - x1, y2 - y1) * 0.12) * (0.7 + roll() * 0.6);
    out.push({ d: `M ${n1(x1)} ${n1(y1)} Q ${n1((x1 + x2) / 2 + (x1 === x2 ? 4 : 0))} ${n1((y1 + y2) / 2 + (x1 === x2 ? 0 : sag))} ${n1(x2)} ${n1(y2)}`, width: 2.4, bare: true });
  }
  return out;
}

/** The mark the pen goes to next: what is left in the section it is in, then the sections in the board's order. */
export function nextMark(waiting: Placed[], spec: BoardSpec, section: string | null): Placed | undefined {
  const here = waiting.filter((p) => p.mark.section === section);
  if (here.length) return here[0];
  const place = (p: Placed) => spec.sections.findIndex((s) => s.id === p.mark.section); // -1, and so first: the whole board
  return waiting.reduce<Placed | undefined>((best, p) => (!best || place(p) < place(best) ? p : best), undefined);
}

/** The pen a section was marked in as a whole: as the professor sums it up, once they have; until then as their marks on it say.
 *  Good work with a fault in it is blue, as it is in the summary: only work with nothing sound in it is red. */
export function penOf(section: Section, spec: BoardSpec, marks: Mark[], tally: TallyRow[]): Pen | null {
  const same = spec.sections.filter((s) => s.title === section.title);
  const rows = tally.filter((r) => r.title === section.title);
  // (two sections may bear one title; a line that cannot be told apart is not used)
  if (rows.length && rows.length === same.length) return rows[same.indexOf(section)].pen;
  const pens = marks.filter((m) => m.section === section.id).map((m) => m.pen);
  return pens.includes("red") ? (pens.includes("green") ? "blue" : "red") : pens.includes("green") ? "green" : null;
}

const PEN_NAMES = { red: msg("red"), green: msg("green"), blue: msg("blue") };

/** The marks in words, for those who cannot see them. */
export function marksInWords(marks: Mark[], spec: BoardSpec): string {
  const said = marks.map((m) => {
    const n = spec.sections.findIndex((s) => s.id === m.section);
    const s = spec.sections[n];
    const part = !s ? "" : m.where === "done" ? tr(", “Done when”") : m.item < 0 ? "" : s.kind === "table" ? (m.column >= 0 ? tr(", row {row}, column {column}", { row: m.item + 1, column: m.column + 1 }) : tr(", row {row}", { row: m.item + 1 })) : tr(", item {n}", { n: m.item + 1 });
    const sign = { tick: tr(" tick"), cross: tr(" cross"), circle: tr(" ring"), none: "" }[m.sign];
    return `${s ? `${n + 1} · ${s.title}${part}` : tr("The whole board")}: ${tr(PEN_NAMES[m.pen])}${sign}${m.text ? `, ${m.text}` : ""}`;
  });
  return `${tr("The Examiner's marks.")} ${said.join(". ")}`;
}
