import { type BoardSpec, type Kind, ownPlace, type Section, type Tag } from "./spec";
import { fromWorld, kmPerPx, toWorld, zoomFor } from "./geo";
import world from "./world.json";
import { msg, tr } from "../i18n";

/* Turns a board plan into whiteboard furniture: one frame per section, holding a box of directions and
   the places the student writes, drops photographs or draws. The output is Excalidraw "skeleton" elements;
   the browser hands them to Excalidraw to finish (it measures and wraps the text). Element ids are
   "<section>:<key>", which is how the controls and the Examiner find things again. */

export type Sk = Record<string, unknown> & { id: string; type: string };
export type Measure = (text: string, fontSize: number, width: number) => number;

export const NARROW = 460;
export const WIDE = 1040;
const GAP = 70;
const PAD = 16;
const LEFT = 40;
const TOP = 60;
export const MAP_H = 660;

/** How tall each writing place is drawn. Boards already saved are read by these too (see fitBoxes): a box taller than this has
 *  grown with its words. To draw a kind differently, keep the old boards in mind. */
export const CELL_H = 64;
export const NOTE_H = 86;
export const SLOT_H: Partial<Record<Kind, number>> = { checklist: 70, excerpt: 240, slots: 84, prediction: 110, statement: 220 };
/** Where a writing place's hint stands, measured up from the foot of its box. */
export const HINT_UP = 20;

const WIDE_KINDS: Kind[] = ["table", "trials", "map", "figure", "cards", "writing"];
const INK = "#3a4047";
const MUTED = "#868e96";
export const FONT_PLAIN = 6; // Nunito: Bethel's own words
export const FONT_HAND = 5; // Excalifont: the student's

export const TIP = msg("Tick these off as you gather them. If you cannot get something, say so here:");
export const LOCK_HINT = msg("Write it, then lock it below before you begin");
/* the page a long answer lies on: white paper with a dark edge, as wide as its section */
export const PAGE_PAD = 32;
export const PAGE_SIZE = 20;
export const PAGE_MIN = 300;
export const PAGE_INK = "#1f2327";
export const PAGE_PAPER = { strokeColor: "#5d656c", backgroundColor: "#ffffff" };
export const PAGE_HINT = msg("Nothing written yet. Open the page below to write.");

/** A label that asks for a yes or a no ends in English, for the app to know it by; the student reads it in their own language. */
export const shownAsk = (label: string) => label.replace(/\(yes\/no\)\s*$/i, tr("(yes/no)"));

/** Good enough where no canvas is at hand (tests, the server). */
export const roughMeasure: Measure = (text, fontSize, width) => {
  const per = Math.max(8, Math.floor(width / (fontSize * 0.52)));
  const lines = text.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / per)), 0);
  return Math.ceil(lines * fontSize * 1.3);
};

/** `phone`: a board laid out for a phone keeps the trials narrow, so their stopwatches can be pressed. */
export function sectionWidth(kind: Kind, phone = false): number {
  if (phone && kind === "trials") return NARROW;
  return WIDE_KINDS.includes(kind) ? WIDE : NARROW;
}

type Ctx = { s: Section; x: number; y: number; w: number; out: Sk[]; measure: Measure };

const tag = (s: Section, k: string, extra: Partial<Tag> = {}): { bethel: Tag } => ({ bethel: { s: s.id, k, own: true, ...extra } });

/** A locked box of Bethel's words. Returns its height. */
function words(c: Ctx, key: string, text: string, o: { x?: number; w?: number; size?: number; bg?: string; stroke?: string; colour?: string; bold?: boolean } = {}): number {
  const size = o.size ?? 15;
  const w = o.w ?? c.w;
  const boxed = !!o.bg;
  const h = c.measure(text, size, w - (boxed ? 24 : 0)) + (boxed ? 20 : 0);
  if (boxed)
    c.out.push({ type: "rectangle", id: `${c.s.id}:${key}`, x: o.x ?? c.x, y: c.y, width: w, height: h, backgroundColor: o.bg, strokeColor: o.stroke ?? "#e0a526", fillStyle: "solid", strokeWidth: 1, roughness: 0, roundness: { type: 3, value: 6 }, locked: true, customData: tag(c.s, key), label: { text, fontSize: size, fontFamily: FONT_PLAIN, textAlign: "left", verticalAlign: "top", strokeColor: o.colour ?? INK } });
  else c.out.push({ type: "text", id: `${c.s.id}:${key}`, x: o.x ?? c.x, y: c.y, width: w, text, fontSize: size, fontFamily: FONT_PLAIN, strokeColor: o.colour ?? MUTED, locked: true, customData: tag(c.s, key) });
  return h;
}

/** A dashed box the student writes in (double-click it) or drops a photograph on. */
function place(c: Ctx, key: string, x: number, y: number, w: number, h: number, o: { hint?: string; solid?: boolean; bg?: string } = {}) {
  c.out.push({ type: "rectangle", id: `${c.s.id}:${key}`, x, y, width: w, height: h, strokeColor: "#9aa3a9", backgroundColor: o.bg ?? "#ffffff", fillStyle: "solid", strokeStyle: o.solid ? "solid" : "dashed", strokeWidth: 1, roughness: 0, roundness: { type: 3 }, customData: tag(c.s, key) });
  // a photograph's label sits at the top of its slot; a writing place's hint sits at the foot, out of the way of the words
  if (o.hint) c.out.push({ type: "text", id: `${c.s.id}:${key}:hint`, x: x + 8, y: o.bg ? y + 6 : y + h - HINT_UP, text: o.hint, fontSize: 12, fontFamily: FONT_PLAIN, strokeColor: MUTED, locked: true, customData: tag(c.s, `${key}:hint`) });
}

function body(c: Ctx) {
  const s = c.s;
  const { x, w } = c;
  switch (s.kind) {
    case "instruction":
      break;
    case "checklist":
      s.items.forEach((item, i) => {
        c.out.push({ type: "text", id: `${s.id}:check:${i}`, x, y: c.y, width: w, text: `☐  ${item}`, fontSize: 16, fontFamily: FONT_PLAIN, strokeColor: INK, locked: true, customData: tag(s, `check:${i}`) });
        c.y += c.measure(`☐  ${item}`, 16, w) + 8;
      });
      c.y += words(c, "tip", tr(TIP), { size: 12 }) + 6;
      place(c, "slot:0", x, c.y, w, SLOT_H.checklist!);
      c.y += SLOT_H.checklist!;
      break;
    case "excerpt":
      s.items.forEach((item, i) => {
        place(c, `slot:${i}`, x, c.y, w, SLOT_H.excerpt!, { hint: tr("{item} · paste the passage here, then mark it up", { item }) });
        c.y += SLOT_H.excerpt! + 12;
      });
      break;
    case "slots":
      s.items.forEach((item, i) => {
        place(c, `slot:${i}`, x, c.y, w, SLOT_H.slots!, { hint: shownAsk(item) });
        c.y += SLOT_H.slots! + 10;
      });
      break;
    case "prediction":
      place(c, "slot:0", x, c.y, w, SLOT_H.prediction!, { hint: tr(LOCK_HINT) });
      c.y += SLOT_H.prediction!;
      break;
    case "statement":
      place(c, "slot:0", x, c.y, w, SLOT_H.statement!, { hint: s.words ? tr("{words} words or fewer", { words: s.words }) : tr("Write here") });
      c.y += SLOT_H.statement!;
      break;
    case "writing": {
      c.out.push({ type: "rectangle", id: `${s.id}:page`, x, y: c.y, width: w, height: PAGE_MIN, ...PAGE_PAPER, fillStyle: "solid", strokeWidth: 1, roughness: 0, locked: true, customData: tag(s, "page") });
      c.out.push({ type: "text", id: `${s.id}:text`, x: x + PAGE_PAD, y: c.y + PAGE_PAD, width: w - 2 * PAGE_PAD, text: tr(PAGE_HINT), fontSize: 16, fontFamily: FONT_PLAIN, strokeColor: MUTED, locked: true, customData: tag(s, "text") });
      c.y += PAGE_MIN;
      break;
    }
    case "table": {
      const named = s.rows.some(Boolean);
      const first = named ? Math.round(w * 0.22) : 0;
      const cw = (w - first) / s.columns.length;
      const head = Math.max(...s.columns.map((h) => c.measure(h, 14, cw - 20))) + 20;
      const cell = (key: string, cx: number, cy: number, width: number, height: number, text: string | null) =>
        c.out.push({ type: "rectangle", id: `${s.id}:${key}`, x: cx, y: cy, width, height, strokeColor: "#9aa3a9", backgroundColor: text === null ? "#ffffff" : "#eef1f2", fillStyle: "solid", strokeWidth: 1, roughness: 0, locked: text !== null, customData: tag(s, key), ...(text ? { label: { text, fontSize: 14, fontFamily: FONT_PLAIN, textAlign: "left", verticalAlign: "middle", strokeColor: INK } } : {}) });
      if (named) cell("corner", x, c.y, first, head, "");
      s.columns.forEach((h, j) => cell(`head:${j}`, x + first + j * cw, c.y, cw, head, shownAsk(h)));
      c.y += head;
      s.rows.forEach((r, i) => {
        if (named) cell(`row:${i}`, x, c.y, first, CELL_H, r);
        s.columns.forEach((_, j) => cell(`cell:${i}:${j}`, x + first + j * cw, c.y, cw, CELL_H, null));
        c.y += CELL_H;
      });
      break;
    }
    case "trials": {
      const per = Math.min(w < NARROW ? 2 : 4, s.items.length);
      const gap = 14;
      const cw = (w - gap * (per - 1)) / per;
      const shots = s.photos.length;
      const ch = 44 + (s.timer ? 34 : 0) + (shots ? 118 : 0) + NOTE_H + 10;
      s.items.forEach((item, i) => {
        const cx = x + (i % per) * (cw + gap);
        const cy = c.y + Math.floor(i / per) * (ch + gap);
        c.out.push({ type: "rectangle", id: `${s.id}:card:${i}`, x: cx, y: cy, width: cw, height: ch, strokeColor: "#c9cfd3", backgroundColor: "#ffffff", fillStyle: "solid", strokeWidth: 1, roughness: 0, roundness: { type: 3 }, locked: true, customData: tag(s, `card:${i}`) });
        c.out.push({ type: "text", id: `${s.id}:name:${i}`, x: cx + 10, y: cy + 10, width: cw - 20, text: item, fontSize: 15, fontFamily: FONT_PLAIN, strokeColor: INK, locked: true, customData: tag(s, `name:${i}`) });
        let y = cy + 44;
        if (s.timer) {
          c.out.push({ type: "text", id: `${s.id}:time:${i}`, x: cx + 10, y, text: tr("⏱ not started"), fontSize: 15, fontFamily: FONT_PLAIN, strokeColor: "#0f5e8c", locked: true, customData: tag(s, `time:${i}`) });
          y += 34;
        }
        if (shots) {
          const pw = (cw - 20 - 8 * (shots - 1)) / shots;
          s.photos.forEach((p, j) => place(c, `photo:${i}:${j}`, cx + 10 + j * (pw + 8), y, pw, 108, { hint: p, bg: "#f5f7f8" }));
          y += 118;
        }
        place(c, `note:${i}`, cx + 10, y, cw - 20, NOTE_H, { hint: tr("What you saw") });
      });
      c.y += Math.ceil(s.items.length / per) * (ch + gap) - gap;
      break;
    }
    case "photos": {
      const per = Math.min(2, s.items.length);
      const pw = (w - 10 * (per - 1)) / per;
      s.items.forEach((item, j) => place(c, `photo:0:${j}`, x + (j % per) * (pw + 10), c.y + Math.floor(j / per) * 190, pw, 180, { hint: item, bg: "#f5f7f8" }));
      c.y += Math.ceil(s.items.length / per) * 190 - 10;
      break;
    }
    case "drawing":
      c.out.push({ type: "rectangle", id: `${s.id}:area`, x, y: c.y, width: w, height: 300, strokeColor: "transparent", backgroundColor: "transparent", locked: true, customData: tag(s, "area") });
      c.y += 300;
      break;
    case "cards": {
      const all = [...s.items, ...Array.from({ length: s.blank }, () => "")];
      const per = Math.min(5, all.length);
      const cw = Math.min(200, (w - 16 * (per - 1)) / per);
      all.forEach((text, i) => {
        // cards are the student's to move, so they are not locked and not "own"
        c.out.push({ type: "rectangle", id: `${s.id}:card:${i}`, x: x + (i % per) * (cw + 16), y: c.y + Math.floor(i / per) * 106, width: cw, height: 90, strokeColor: "#d9cfae", backgroundColor: text ? "#fffdf6" : "#fff6dc", fillStyle: "solid", strokeWidth: 1, roughness: 0, roundness: { type: 3 }, customData: { bethel: { s: s.id, k: `card:${i}` } }, ...(text ? { label: { text, fontSize: 16, fontFamily: FONT_HAND, strokeColor: INK } } : {}) });
      });
      // room below the cards to lay them out and join them with arrows
      c.y += Math.ceil(all.length / per) * 106 + 260;
      break;
    }
    case "figure": {
      const h = s.figure === "world" ? Math.round(w * 0.46) : 320;
      c.out.push({ type: "rectangle", id: `${s.id}:area`, x, y: c.y, width: w, height: h, strokeColor: "#cfe0ea", backgroundColor: s.figure === "world" ? "#eaf4fa" : "transparent", fillStyle: "solid", strokeWidth: 1, roughness: 0, locked: true, customData: tag(s, "area") });
      if (s.figure === "world") {
        // plain latitude and longitude, 60°S to 80°N: simple, and the pieces keep their familiar shapes
        const sx = w / 360;
        const sy = h / 140;
        const px = (lon: number) => x + (lon + 180) * sx;
        const py = (lat: number) => c.y + (80 - lat) * sy;
        for (const [lat, name] of [[0, tr("Equator")], [30, "30°N"], [-30, "30°S"], [60, "60°N"]] as const) {
          c.out.push({ type: "line", id: `${s.id}:lat:${lat}`, x, y: py(lat), points: [[0, 0], [w, 0]], strokeColor: "#bcd3e0", strokeWidth: 1, roughness: 0, locked: true, customData: tag(s, `lat:${lat}`) });
          c.out.push({ type: "text", id: `${s.id}:latname:${lat}`, x: x + 6, y: py(lat) - 16, text: name, fontSize: 11, fontFamily: FONT_PLAIN, strokeColor: "#8aa7b8", locked: true, customData: tag(s, `latname:${lat}`) });
        }
        (world as { lon: number; lat: number; name: string; pts: number[][] }[]).forEach((p, i) => {
          const x0 = px(p.pts[0][0]);
          const y0 = py(p.pts[0][1]);
          c.out.push({ type: "line", id: `${s.id}:piece:${i}`, x: x0, y: y0, points: p.pts.map(([lon, lat]) => [px(lon) - x0, py(lat) - y0]), strokeColor: "#b9ad8a", backgroundColor: "#e9e2cf", fillStyle: "solid", strokeWidth: 1, roughness: 0, customData: { bethel: { s: s.id, k: `piece:${i}`, name: p.name, home: [Math.round(x0), Math.round(y0)] } } });
        });
      } else {
        s.items.forEach((text, i) => c.out.push({ type: "rectangle", id: `${s.id}:piece:${i}`, x: x + 20 + (i % 5) * 190, y: c.y + 20 + Math.floor(i / 5) * 90, width: 170, height: 70, strokeColor: "#b9ad8a", backgroundColor: "#e9e2cf", fillStyle: "solid", strokeWidth: 1, roughness: 0, roundness: { type: 3 }, customData: { bethel: { s: s.id, k: `piece:${i}`, name: text, home: [x + 20 + (i % 5) * 190, c.y + 20 + Math.floor(i / 5) * 90] } }, label: { text, fontSize: 15, fontFamily: FONT_PLAIN, strokeColor: INK } }));
      }
      c.y += h;
      break;
    }
    case "map":
      // the live map shows through this window; marks made here are tied to the ground
      c.out.push({ type: "rectangle", id: `${s.id}:area`, x, y: c.y, width: w, height: MAP_H, strokeColor: "#9aa3a9", backgroundColor: "transparent", strokeWidth: 1, roughness: 0, locked: true, customData: tag(s, "area") });
      c.y += MAP_H;
      break;
  }
}

/** Room kept for the notes pinned in a section: drawn as nothing, found again by its id ("<section>:notes"). */
export const NOTE_W = 330;
const NOTE_EXTRA = 84; // a note's heading and padding, above what its words measure
const NOTE_GAP = 14;
function noteRoom(s: Section, x: number, y: number, width: number, height: number): Sk {
  return { type: "rectangle", id: `${s.id}:notes`, x, y, width, height, strokeColor: "transparent", backgroundColor: "transparent", locked: true, customData: tag(s, "notes") };
}

/** The opening view of a map section: centred where the plan says, wide enough to show widthKm. */
export function openingView(s: Section) {
  if (ownPlace(s)) return { lon: 15, lat: 25, z: 1.2 };
  return { lon: s.lon, lat: s.lat, z: Math.max(0.5, Math.min(17, zoomFor(s.widthKm, WIDE - 2 * PAD, s.lat))) };
}

/** The widest a row of sections may be: a narrow one beside a wide one, or three narrow ones. */
export const ROW = NARROW + GAP + WIDE;

/** Sections are set out like words on a page: left to right in rows, in the order of the plan, so the
 *  numbers always read 1, 2, 3 across and then down. With `row` 0 (a phone) they go one under another.
 *  `pinned`: the plain text of the notes pinned in a section (its Troubleshooting warnings), by section id. They are not
 *  drawn: an empty "notes" box keeps room for them, beside the directions in a wide section and under them in a narrow one. */
export function layout(spec: BoardSpec, measure: Measure = roughMeasure, row = ROW, pinned: Record<string, string[]> = {}): Sk[] {
  const out: Sk[] = [];
  let x = LEFT;
  let y = TOP;
  let rowH = 0;
  spec.sections.forEach((s, n) => {
    const width = sectionWidth(s.kind, row === 0);
    if (x > LEFT && x + width > LEFT + row) {
      y += rowH + GAP;
      x = LEFT;
      rowH = 0;
    }
    const fx = x;
    const fy = y;
    const mine: Sk[] = [];
    const c: Ctx = { s, x: fx + PAD, y: fy + PAD, w: width - 2 * PAD, out: mine, measure };
    const notes = pinned[s.id] || [];
    let besideGiven = false;
    const beside = notes.length > 0 && width >= WIDE;
    // each block of a note (a paragraph, a list item) has a little space around it, besides its words
    const room = (w: number) => notes.reduce((h, t) => h + measure(t, 14, w - 32) * 1.1 + NOTE_EXTRA + t.split("\n").length * 8, 0) + NOTE_GAP * (notes.length - 1);
    if (beside) {
      const nw = NOTE_W;
      const nh = room(nw);
      const dh = s.instructions ? words({ ...c, w: c.w - nw - 16 }, "do", s.instructions, { bg: "#fff6dc", w: c.w - nw - 16 }) : 0;
      mine.push(noteRoom(s, c.x + c.w - nw, c.y, nw, nh));
      // the Dossier boxes stand under the directions and end where the notes begin, so the notes never lie over them
      let left = dh ? dh + 12 : 0;
      s.given.forEach((g, i) => {
        left += words({ ...c, y: c.y + left, w: c.w - nw - 16 }, `given:${i}`, `${g.from}\n${g.text}`, { bg: "#e7f1f8", stroke: "#7fb0d0" }) + 12;
      });
      c.y += Math.max(left, nh + 12);
      besideGiven = true;
    } else {
      if (s.instructions) c.y += words(c, "do", s.instructions, { bg: "#fff6dc" }) + 12;
      if (notes.length) {
        const nh = room(c.w);
        mine.push(noteRoom(s, c.x, c.y, c.w, nh));
        c.y += nh + 12;
      }
    }
    if (!besideGiven) s.given.forEach((g, i) => {
      c.y += words(c, `given:${i}`, `${g.from}\n${g.text}`, { bg: "#e7f1f8", stroke: "#7fb0d0" }) + 12;
    });
    body(c);
    const height = c.y - fy + PAD;
    const state = s.kind === "map" ? { view: openingView(s), layer: s.layers.length ? 0 : -1, relief: s.relief } : {};
    out.push(...mine);
    out.push({ type: "frame", id: s.id, name: `${n + 1} · ${s.title}`, x: fx, y: fy, width, height, children: mine.map((e) => e.id), locked: true, customData: { bethel: { s: s.id, kind: s.kind, state, own: true } } });
    x += width + GAP;
    rowH = Math.max(rowH, height);
  });
  return out;
}

export { fromWorld, kmPerPx, toWorld };
