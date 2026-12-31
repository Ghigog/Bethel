import type { Expr, Values } from "./expr";
import { cueOf, exprsOf, type Ink, inText, type Lecture, type Op, PAGE_H, PAGE_W, parseOp, parseValues, type Pen, TITLE, tokens } from "./lecture";
import GLYPHS from "./glyphs.json";

/* What is on the teacher's slides at any moment of the lecture. Everything is worked out from the time alone, so the
   lecture can be stopped, wound back or jumped through, and always shows the same drawing at the same word. */

export type Pt = [number, number];
type PenOp = Extract<Op, { kind: Pen }>;
/** When a line is said, and each word of it, in seconds from the start. */
export type LineTime = { start: number; words: number[]; end: number };
export type Item = { op: PenOp; slide: number; line: number; t0: number; t1: number; gone: number; /** how long after its word the pen got to it */ late: number; seed: number; fixed: Shape | null };
export type Scene = { items: Item[]; sets: { name: string; t0: number; t1: number; from: number; to: number }[]; looks: { t: number; slides: number[] }[]; /** the laser pointer, each time it is lit */ lasers: Laser[]; /** for each line, when the board is done with it: the last thing drawn, and a glance elsewhere long enough to be seen */ done: { drawn: number; seen: number }[]; base: { name: string; expr: Expr }[]; end: number };
export type Laser = { op: Extract<Op, { kind: "point" }>; slide: number; line: number; t0: number; t1: number; late: number };
export type Shape = { strokes: Pt[][]; fill: Pt[] | null; sun: { at: Pt; r: number } | null; width: number; /** letters the pen has no strokes for */ odd: { c: string; at: Pt }[]; size: number };

const G = GLYPHS as unknown as { adv: Record<string, number>; g: Record<string, Pt[][]> };
export const TEXT = 32;
const TITLE_GAP = 0.9;
/** The rest at the end of a section, with everything said and drawn, before the professor moves on to the next. */
export const REST = 2.5;
/** The same before going back to a slide already given. */
const TURN = 1;
/** A glance at other slides lasts at least this long, and no longer than that unless something is going on there. */
const GLANCE = { least: 2.2, most: 6 };

/** The letter the pen writes under an accent: "é" is an "e" with a stroke over it. Anything else is itself. */
const letter = (c: string) => {
  const [base, mark, more] = c.normalize("NFD");
  return !more && MARKS[mark] && G.g[base] ? base : c;
};
/** The marks over a letter, in the letter's own size, from the middle of it and the height it reaches. */
const MARKS: Record<string, Pt[][]> = {
  "\u0301": [[[0.07, -0.13], [-0.03, -0.04]]],
  "\u0303": [[[-0.12, -0.06], [-0.06, -0.11], [0.05, -0.05], [0.12, -0.1]]],
  "\u0308": [[[-0.08, -0.08], [-0.08, -0.07]], [[0.08, -0.08], [0.08, -0.07]]],
};
const accent = (c: string, width: number): Pt[][] => {
  const [base, mark] = c.normalize("NFD");
  const top = Math.min(...G.g[base].flat().map(([, y]) => y));
  // the dot of an i gives way to its accent, so the mark stands where the dot is
  return MARKS[mark].map((q) => q.map(([x, y]) => [x + width / 2, y + top] as Pt));
};
export const textWidth = (text: string, size: number) => [...text.normalize("NFC")].reduce((w, c) => w + (G.adv[letter(c)] ?? 0.58), 0) * size;
export const number = (n: number) => (Number.isFinite(n) ? (Math.abs(n) < 0.05 ? "0" : String(Math.round(n * 10) / 10)).replace("-", "−") : "");
export const said = (text: string, v: Values) => inText(text).map((p) => (typeof p === "string" ? p : number(p.at(v)))).join("").replace(/−/g, "-");

/* ---------- time ---------- */

/** A guess at how long each word takes, for a line the voice has not said yet (or when there is no voice). */
export function guessWords(text: string): { words: number[]; length: number } {
  let t = 0;
  const words = tokens(text).map((w) => {
    const at = t;
    t += 0.1 + 0.056 * w.length + (/\d/.test(w) ? 0.35 : 0) + (/[.;:?!]$/.test(w) ? 0.35 : /,$/.test(w) ? 0.18 : 0);
    return at;
  });
  return { words, length: t };
}

type Spoken = ({ words: number[]; length: number } | null)[];

/** The whole lecture worked out: when each line is said and when everything is drawn. The silence before a line is long
 *  enough for the board to be finished with the one before; where a section ends, it is then left to rest a moment. */
export function timeline(l: Lecture, spoken: Spoken): { times: LineTime[]; scene: Scene } {
  const first = clockOf(l, spoken);
  const { done } = compile(l, first);
  const times = clockOf(
    l,
    spoken,
    l.lines.map((x, i) => {
      if (!i) return 0.6;
      const after = (t: number) => Math.max(0, t - first[i - 1].end);
      const { drawn, seen } = done[i - 1];
      if (x.slide === l.lines[i - 1].slide) return Math.max(0.4, seen ? after(seen) + 0.5 : 0);
      const fresh = !l.lines.slice(0, i).some((y) => y.slide === x.slide);
      return after(Math.max(drawn, seen)) + (fresh ? REST : TURN) + TITLE_GAP;
    }),
  );
  return { times, scene: compile(l, times) };
}

/** Every line on one clock, from how long each takes (null where that is not known yet) and the silence before it. */
function clockOf(l: Lecture, spoken: Spoken, gaps: number[] = l.lines.map((_, i) => (i ? 0.4 : 0.6))): LineTime[] {
  let t = 0;
  return l.lines.map((x, i) => {
    const s = spoken[i] || guessWords(x.text);
    const start = t + gaps[i];
    t = start + s.length;
    return { start, words: s.words.map((w) => start + w), end: t };
  });
}

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export function valuesAt(s: Scene, t: number): Values {
  const v: Values = {};
  for (const { name, expr } of s.base) {
    v[name] = expr.at(v);
    for (const m of s.sets) if (m.name === name && m.t0 <= t) v[name] = mix(m.from, m.to, ease((t - m.t0) / (m.t1 - m.t0)));
  }
  return v;
}

/** Work out when everything happens. The pen does one thing at a time, so a drawing whose word comes too soon waits its turn. */
function compile(l: Lecture, times: LineTime[]): Scene {
  const s: Scene = { items: [], sets: [], looks: [], lasers: [], done: [], base: parseValues(l.values), end: 0 };
  const changes = new Set(l.lines.flatMap((x) => x.draw.map((d) => parseOp(d.do))).flatMap((o) => (o.kind === "set" ? [o.name] : [])));
  // names that move, and those worked out from them
  for (const b of s.base) if (b.expr.uses.some((u) => changes.has(u))) changes.add(b.name);
  let free = 0; // when the pen is next free
  let last = 0; // when the thing before ended
  let view = "";
  const titled = new Set<number>();

  const pen = (op: PenOp, slide: number, line: number, t: number, under = false) => {
    const live = exprsOf(op).some((e) => e.uses.some((u) => changes.has(u)));
    const seed = s.items.length * 7919 + 11;
    const shape = shapeOf(op, valuesAt(s, t), live ? 0 : seed);
    const t0 = Math.max(t, free);
    const late = t0 - t;
    const L = shape.strokes.reduce((n, p) => n + lengthOf(p) + 6, 0);
    const natural = op.over || (op.kind === "write" ? Math.max(0.15, L / (shape.size * (under ? 34 : 23))) : op.kind === "sun" || op.kind === "fill" || op.kind === "dot" ? 0.45 : Math.min(1.6, Math.max(0.15, L / 1150)));
    // a pen running behind the voice hurries
    const t1 = t0 + natural * (late > 0.8 && !op.over ? 0.65 : 1);
    s.items.push({ op, slide, line, t0, t1, gone: Infinity, late, seed, fixed: live ? null : shape });
    free = t1 + 0.09;
    last = t1;
  };
  const look = (t: number, slides: number[]) => {
    if (slides.join() === view) return;
    view = slides.join();
    s.looks.push({ t: Math.max(t, s.looks[s.looks.length - 1]?.t ?? 0), slides });
  };

  let glance: { at: number; /** when what is pointed at there is over */ busy: number } | null = null;
  l.lines.forEach((x, i) => {
    const time = times[i];
    /** From a glance elsewhere back to the slide being worked on. */
    const back = (t: number) => {
      look(t, [x.slide]);
      free = Math.max(free, t + 0.75);
      glance = null;
    };
    if (view !== String(x.slide)) {
      const t = i ? Math.max(times[i - 1].end + 0.1, s.done[i - 1].seen, time.start - TITLE_GAP) : 0;
      glance = null;
      look(t, [x.slide]);
      free = Math.max(free, t + (i ? 0.75 : 0.1));
    }
    last = Math.max(last, time.start);
    const sets = s.sets.length;
    if (!titled.has(x.slide)) {
      titled.add(x.slide);
      const title = l.slides[x.slide - 1].replace(/["{}]/g, "");
      const w = textWidth(title, TITLE.size);
      pen(parseOp(`write ${TITLE.x},${TITLE.y} "${title}" ${TITLE.size} blue`) as PenOp, x.slide, i, free, true);
      pen(parseOp(`line ${TITLE.x + 2},${TITLE.y + 20} ${TITLE.x + w / 2},${TITLE.y + 17} ${TITLE.x + w},${TITLE.y + 21} blue over=0.25`) as PenOp, x.slide, i, free);
    }
    for (const d of x.draw) {
      const op = parseOp(d.do);
      const cue = cueOf(x.text, d.on) ?? -1;
      const t = cue < 0 ? last : Math.max(0, time.words[cue] - 0.12);
      if (op.kind === "look") {
        // what is being drawn is finished first, in full view
        const at = Math.max(t, free - 0.09);
        look(at, op.slides.length ? op.slides.filter((n) => n <= l.slides.length) : l.slides.map((_, n) => n + 1));
        glance = view === String(x.slide) ? null : { at, busy: at };
        last = Math.max(last, at);
      } else if (op.kind === "point") {
        const seen = view.split(",").map(Number);
        const slide = op.slide && op.slide <= l.slides.length ? op.slide : seen.includes(x.slide) ? x.slide : seen[0];
        if (!seen.includes(slide)) slide === x.slide ? back(Math.max(t - 0.75, glance ? glance.at + GLANCE.least : 0)) : (look(Math.max(t, free - 0.09), [slide]), (glance = { at: Math.max(t, free - 0.09), busy: 0 }));
        const t0 = Math.max(t, free, seen.includes(slide) ? 0 : s.looks[s.looks.length - 1].t + 0.6);
        const t1 = t0 + (op.over || (op.round ? 2.2 : Math.min(5, Math.max(1.6, lengthOf(wayOf(op, valuesAt(s, t))) / 320))));
        s.lasers.push({ op, slide, line: i, t0, t1, late: t0 - t });
        if (glance) glance.busy = t1 + 0.3;
        free = t1 + 0.09;
        last = t1;
      } else if (op.kind === "rub") {
        for (const it of s.items) if (it.op.as === op.as && it.gone > t) it.gone = Math.max(t, it.t1);
        last = Math.max(last, t);
      } else if (op.kind === "set") {
        const v = valuesAt(s, t);
        // a move cut short by the next starts from where it had got to
        s.sets.push({ name: op.name, t0: t, t1: t + op.over, from: v[op.name], to: op.to.at(v) });
        last = t + op.over;
      } else {
        // nothing is drawn where it cannot be seen
        if (glance && !view.split(",").includes(String(x.slide))) back(Math.max(t - 0.75, glance.at + GLANCE.least, glance.busy));
        pen(op, x.slide, i, t);
      }
    }
    const drawn = Math.max(0, ...s.items.filter((it) => it.line === i).map((it) => it.t1), ...s.lasers.filter((z) => z.line === i).map((z) => z.t1), ...s.sets.slice(sets).map((m) => m.t1));
    // a glance is over once its point is made, though the line goes on
    const g = glance as { at: number; busy: number } | null;
    let seen = 0;
    if (g) {
      const over = Math.max(g.at + GLANCE.most, g.busy, drawn);
      if (over < time.end - 1) back(over);
      else seen = Math.max(g.at + GLANCE.least, g.busy);
    }
    s.done.push({ drawn, seen });
  });
  const spoken = times.length ? times[times.length - 1].end : 0;
  const drawn = Math.max(spoken, ...s.items.map((x) => x.t1), ...s.sets.map((x) => x.t1), ...s.lasers.map((x) => x.t1));
  if (l.slides.length > 1) look(drawn + REST, l.slides.map((_, n) => n + 1));
  s.end = drawn + REST + (l.slides.length > 1 ? 1.4 : 0);
  return s;
}

/* ---------- shapes, as strokes of the pen ---------- */

export function lengthOf(p: Pt[]): number {
  let l = 0;
  for (let i = 1; i < p.length; i++) l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return l;
}

function arcOf(x: number, y: number, rx: number, ry: number, from: number, to: number): Pt[] {
  const n = Math.max(6, Math.min(96, Math.ceil(Math.abs(to - from) / 6)));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = (mix(from, to, i / n) * Math.PI) / 180;
    return [x + rx * Math.cos(a), y - ry * Math.sin(a)];
  });
}

/** A smooth line through every point. */
function smooth(p: Pt[]): Pt[] {
  if (p.length < 3) return p;
  const out: Pt[] = [p[0]];
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [p[i - 1] || p[i], p[i], p[i + 1], p[i + 2] || p[i + 1]];
    const at = (t: number, k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
    for (let j = 1; j <= 12; j++) out.push([at(j / 12, 0), at(j / 12, 1)]);
  }
  return out;
}

/** Straight lines as a hand draws them: very slightly unsteady. */
function byHand(p: Pt[], seed: number): Pt[] {
  if (!seed) return p;
  let r = seed;
  const wob = () => ((r = (r * 16807) % 2147483647) / 2147483647 - 0.5) * 1.8;
  const out: Pt[] = [p[0]];
  for (let i = 1; i < p.length; i++) {
    const n = Math.max(1, Math.min(60, Math.round(Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) / 28)));
    for (let j = 1; j <= n; j++) out.push([mix(p[i - 1][0], p[i][0], j / n) + (j < n ? wob() : 0), mix(p[i - 1][1], p[i][1], j / n) + (j < n ? wob() : 0)]);
  }
  return out;
}

/** The part of a stroke up to a length along it. */
export function part(p: Pt[], L: number): Pt[] {
  const out: Pt[] = [p[0]];
  for (let i = 1; i < p.length; i++) {
    const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    if (l >= L) {
      const k = l ? L / l : 1;
      out.push([mix(p[i - 1][0], p[i][0], k), mix(p[i - 1][1], p[i][1], k)]);
      break;
    }
    out.push(p[i]);
    L -= l;
  }
  return out;
}

function dashed(p: Pt[]): Pt[][] {
  const out: Pt[][] = [];
  const total = lengthOf(p);
  const n = Math.max(1, Math.min(200, Math.round(total / 18)));
  // cut in one walk along the stroke
  let i = 1;
  let gone = 0;
  const at = (L: number): Pt => {
    while (i < p.length - 1 && gone + lengthOf([p[i - 1], p[i]]) < L) gone += lengthOf([p[i - 1], p[i++]]);
    const l = lengthOf([p[i - 1], p[i]]);
    const k = l ? Math.min(1, (L - gone) / l) : 0;
    return [mix(p[i - 1][0], p[i][0], k), mix(p[i - 1][1], p[i][1], k)];
  };
  for (let j = 0; j < n; j++) out.push([at((total * j) / n), at((total * (j + 0.55)) / n)]);
  return out;
}

const sound = (p: Pt[]) => p.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y));

/** A drawing as strokes, with the named numbers as they stand. Empty where a sum has no answer. */
export function shapeOf(op: PenOp, v: Values, seed: number): Shape {
  const out: Shape = { strokes: [], fill: null, sun: null, width: 0, odd: [], size: TEXT };
  const p = op.points.map(([x, y]) => [x.at(v), y.at(v)] as Pt);
  const n = op.numbers.map((e) => e.at(v));
  if (op.kind !== "graph" && (!sound(p) || n.some((x) => !Number.isFinite(x)))) return out;
  let lines: Pt[][] = [];
  switch (op.kind) {
    case "write": {
      const text = said(op.text, v);
      out.size = Math.min(90, Math.max(12, n[0] ?? TEXT));
      out.width = textWidth(text, out.size);
      let x = p[0][0] - (op.align === "center" ? out.width / 2 : op.align === "right" ? out.width : 0);
      for (const whole of text.normalize("NFC")) {
        const c = letter(whole);
        const g = G.g[c];
        if (g && c !== whole) out.strokes.push(...accent(whole, G.adv[c]).map((q) => q.map(([a, b]) => [x + a * out.size, p[0][1] + b * out.size] as Pt)));
        if (g) for (const q of g) out.strokes.push((q.length > 1 ? q : [q[0], q[0]]).map(([a, b]) => [x + a * out.size, p[0][1] + b * out.size]));
        else out.odd.push({ c, at: [x, p[0][1]] });
        x += (G.adv[c] ?? 0.58) * out.size;
      }
      return out;
    }
    case "line":
      lines = [byHand(p, seed)];
      break;
    case "curve":
      lines = [smooth(p)];
      break;
    case "arrow": {
      const path = p.length > 2 ? smooth(p) : byHand(p, seed);
      const to = p[p.length - 1];
      const from = p.length > 2 ? path[path.length - 4] : p[0];
      const L = lengthOf(path);
      const d = Math.atan2(to[1] - from[1], to[0] - from[0]);
      const h = Math.min(17 * Math.max(1, op.thick), L / 2);
      out.strokes = [...(op.dash ? dashed(path) : [path]), ...(L > 1 ? [[[to[0] - h * Math.cos(d - 0.5), to[1] - h * Math.sin(d - 0.5)], to, [to[0] - h * Math.cos(d + 0.5), to[1] - h * Math.sin(d + 0.5)]] as Pt[]] : [])];
      return out;
    }
    case "circle":
      lines = [arcOf(p[0][0], p[0][1], Math.abs(n[0]), Math.abs(n[0]), 100, -264)];
      break;
    case "ellipse":
      lines = [arcOf(p[0][0], p[0][1], Math.abs(p[1][0]), Math.abs(p[1][1]), 100, -264)];
      break;
    case "arc":
      lines = [arcOf(p[0][0], p[0][1], Math.abs(n[0]), Math.abs(n[0]), n[1], n[2])];
      break;
    case "box": {
      const [[x, y], [w, h]] = p;
      lines = [byHand([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], seed)];
      break;
    }
    case "graph": {
      const { name, from, to } = op.runs!;
      let run: Pt[] = [];
      for (let i = 0; i <= 72; i++) {
        const w = { ...v, [name]: mix(from.at(v), to.at(v), i / 72) };
        const q: Pt = [op.points[0][0].at(w), op.points[0][1].at(w)];
        if (sound([q])) run.push(q);
        else if (run.length) {
          lines.push(run);
          run = [];
        }
      }
      if (run.length) lines.push(run);
      lines = lines.filter((l) => l.length > 1);
      break;
    }
    case "dot":
      out.fill = arcOf(p[0][0], p[0][1], Math.abs(n[0] ?? 9), Math.abs(n[0] ?? 9), 0, 360);
      return out;
    case "fill":
      out.fill = p;
      return out;
    case "sun":
      out.sun = { at: p[0], r: Math.min(60, Math.max(8, n[0] ?? 23)) };
      return out;
  }
  out.strokes = op.dash ? lines.flatMap(dashed) : lines;
  return out;
}

/** The way the laser pointer goes. */
function wayOf(op: Laser["op"], v: Values): Pt[] {
  const p = op.points.map(([x, y]) => [x.at(v), y.at(v)] as Pt);
  const r = op.round && Math.abs(op.round.at(v));
  return r ? arcOf(p[0][0], p[0][1], r, r, 90, -630) : p;
}

/** Where the laser pointer is on the whole sheet, and how bright; null when it is not lit. */
export function laserAt(s: Scene, count: number, t: number): { at: Pt; light: number } | null {
  const z = s.lasers.find((x) => t >= x.t0 && t <= x.t1);
  if (!z) return null;
  const way = wayOf(z.op, valuesAt(s, t));
  if (!sound(way)) return null;
  const [x, y] = way.length > 1 ? part(way, lengthOf(way) * ease((t - z.t0) / (z.t1 - z.t0))).slice(-1)[0] : way[0];
  // a hand is never quite still
  const [ox, oy] = slideAt(z.slide, count);
  return { at: [x + ox + 1.6 * Math.sin(t * 7), y + oy + 1.6 * Math.cos(t * 5.3)], light: Math.min(1, (t - z.t0) / 0.18, (z.t1 - t) / 0.25) };
}

/* ---------- putting it on a canvas ---------- */

export const COLOURS: Record<Ink, string> = { ink: "#3a4047", blue: "#0f5e8c", gold: "#e0a526", green: "#2f8f5b", red: "#c23b3b", grey: "#7d868d" };

function stroke(g: CanvasRenderingContext2D, p: Pt[]) {
  g.beginPath();
  p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
}

function paintShape(g: CanvasRenderingContext2D, op: PenOp, s: Shape, k: number, alpha: number) {
  g.strokeStyle = g.fillStyle = COLOURS[op.ink];
  g.globalAlpha = alpha * (op.wide ? 0.32 : 1);
  g.lineWidth = op.kind === "write" ? s.size * 0.086 * (op.thick > 1 ? 1.35 : 1) : op.wide ? 30 : 4.5 * op.thick;
  if (s.strokes.length) {
    let L = k >= 1 ? Infinity : k * s.strokes.reduce((n, p) => n + lengthOf(p) + 6, 0);
    for (const p of s.strokes) {
      if (L <= 0) break;
      const l = L === Infinity ? 0 : lengthOf(p);
      stroke(g, L >= l ? p : part(p, L));
      L -= l + 6;
    }
  }
  if (s.odd.length && k > 0.5) {
    g.font = `${s.size}px Excalifont, Xiaolai, sans-serif`;
    for (const o of s.odd) g.fillText(o.c, ...o.at);
  }
  if (s.fill) {
    g.globalAlpha = alpha * ease(k) * (op.kind === "fill" ? 0.22 : 1);
    solid(g, s.fill);
  }
  if (s.sun) {
    const { at: [x, y], r } = s.sun;
    const e = ease(k);
    g.globalAlpha = alpha * e;
    g.beginPath();
    g.arc(x, y, r * e, 0, 7);
    g.fill();
    g.lineWidth = r * 0.17;
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5;
      const [from, to] = [r * 1.35, r * (1.35 + 0.48 * e)];
      stroke(g, [[x + from * Math.cos(a), y + from * Math.sin(a)], [x + to * Math.cos(a), y + to * Math.sin(a)]]);
    }
  }
  g.globalAlpha = 1;
}
function solid(g: CanvasRenderingContext2D, p: Pt[]) {
  g.beginPath();
  p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fill();
}

/** Where each slide lies: two or three to a row, 100 apart, from the top left corner given. */
export const GAP = 100;
export const columns = (n: number) => (n > 4 ? 3 : Math.min(2, n));
export const slideAt = (slide: number, count: number): Pt => [((slide - 1) % columns(count)) * (PAGE_W + GAP), Math.floor((slide - 1) / columns(count)) * (PAGE_H + GAP)];
export const sheetSize = (count: number) => ({ width: columns(count) * (PAGE_W + GAP) - GAP, height: Math.ceil(count / columns(count)) * (PAGE_H + GAP) - GAP });

/** Draw the slides as they stand at time t, on a canvas whose origin is the corner of the first slide.
 *  Returns where the pen is, or null once it has finished. */
export function paint(g: CanvasRenderingContext2D, s: Scene, count: number, t: number): Pt | null {
  g.lineCap = g.lineJoin = "round";
  const v = valuesAt(s, t);
  const shape = (it: Item, vals = v) => it.fixed || shapeOf(it.op, vals, 0);
  // washes of colour lie under the ink
  for (const under of [true, false])
    for (const it of s.items) {
      if (t < it.t0 || t > it.gone + 0.35 || (it.op.wide || it.op.kind === "fill") !== under) continue;
      const [ox, oy] = slideAt(it.slide, count);
      g.save();
      g.translate(ox, oy);
      paintShape(g, it.op, shape(it), Math.min(1, (t - it.t0) / (it.t1 - it.t0)), t > it.gone ? 1 - (t - it.gone) / 0.35 : 1);
      g.restore();
    }

  const ends = (it: Item, last: boolean): Pt => {
    const q = shape(it, last ? v : valuesAt(s, it.t0));
    const at = q.strokes.length ? (last ? q.strokes[q.strokes.length - 1].slice(-1)[0] : q.strokes[0][0]) : q.sun?.at || q.fill?.[0] || q.odd[0]?.at || [PAGE_W / 2, PAGE_H / 2];
    const [ox, oy] = slideAt(it.slide, count);
    return [at[0] + ox, at[1] + oy];
  };
  let i = s.items.findIndex((it) => it.t1 > t);
  if (i < 0) {
    if (!s.items.length || t >= s.end - 0.8) return null;
    i = s.items.length;
  }
  const cur = s.items[i];
  const before = s.items[i - 1];
  if (!cur) return ends(before, true);
  if (t >= cur.t0) {
    const q = shape(cur);
    let L = ((t - cur.t0) / (cur.t1 - cur.t0)) * q.strokes.reduce((n, p) => n + lengthOf(p) + 6, 0);
    const [ox, oy] = slideAt(cur.slide, count);
    for (const p of q.strokes) {
      const l = lengthOf(p) + 6;
      if (L <= l) {
        const [x, y] = part(p, L).slice(-1)[0];
        return [x + ox, y + oy];
      }
      L -= l;
    }
    return ends(cur, true);
  }
  // on its way to the next thing, just in time
  const b = ends(cur, false);
  const a = before ? ends(before, true) : ([b[0] + 120, b[1] + 160] as Pt);
  const lead = Math.min(0.9, 0.35 + Math.hypot(b[0] - a[0], b[1] - a[1]) / 2400);
  const from = Math.max(before ? before.t1 : 0, cur.t0 - lead);
  const k = ease((t - from) / (cur.t0 - from || 1));
  return [mix(a[0], b[0], k), mix(a[1], b[1], k)];
}
