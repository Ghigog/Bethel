import type { Professor } from "../professor";
import { type Language, readLanguage } from "../language";
import { type Expr, parseExpr } from "./expr";

/* A lecture: what the professor says over the board, and what their pen draws on which word.
   It is written once by Claude, from the lesson's Theoretical Anchor and Practical Logic together, and kept beside the
   lesson as "Lesson N - Title.lecture.json". The professor explains the lesson in their own words (version 2), and each
   line names the sentences of the lesson it says, which it is checked against. In the first lectures (version 1) what is
   said is the lesson's own sentences, word for word. */

export const PAGE_W = 900;
export const PAGE_H = 700;
export const EDGE = 16; // nothing is drawn nearer the edge of a slide than this
export const TITLE = { x: 50, y: 72, size: 44 };
export const INKS = ["ink", "blue", "gold", "green", "red", "grey"] as const;
export type Ink = (typeof INKS)[number];

/** As it is kept in the file. */
export type Lecture = {
  version: 1 | 2;
  /** what it is given in, the language of its lesson; absent for English */
  language?: Language;
  /** the course's professor, who gives it; put in as the file is read, never kept in it */
  by?: Professor;
  /** how a name is said, where the voice would get it wrong: the word, and a spelling that sounds right */
  say: { word: string; as: string }[];
  /** the slides' titles: slide 1 is the first */
  slides: string[];
  /** named numbers the drawings are worked out from: "dec=12", or "up=dec-lat" from others */
  values: string[];
  lines: { text: string; /** the lesson's sentences this line says, in version 2 */ from?: string[]; slide: number; draw: { on: string; do: string }[] }[];
};

const line = { type: "object", additionalProperties: false, required: ["text", "from", "slide", "draw"], properties: { text: { type: "string", description: "What the professor says: one or two sentences." }, from: { type: "array", items: { type: "integer" }, description: "The numbers of the lesson's sentences this line says. Empty only for a greeting, a goodbye or a passing remark." }, slide: { type: "integer", description: "The slide the professor works on, from 1." }, draw: { type: "array", items: { type: "object", additionalProperties: false, required: ["on", "do"], properties: { on: { type: "string", description: "The word or words of this line it starts on, or empty to follow straight after the one before." }, do: { type: "string", description: "One drawing command." } } } } } };
export const LECTURE_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: ["slides", "values", "say", "lines"],
  properties: {
    slides: { type: "array", items: { type: "string" }, description: "The title of each slide." },
    values: { type: "array", items: { type: "string" }, description: 'Named numbers, such as "dec=12" or "up=dec-lat".' },
    say: { type: "array", items: { type: "object", additionalProperties: false, required: ["word", "as"], properties: { word: { type: "string" }, as: { type: "string" } } } },
    lines: { type: "array", items: line },
  },
};

/* ---------- drawing commands ---------- */

export type Point = [Expr, Expr];
export const PENS = ["write", "line", "arrow", "curve", "circle", "ellipse", "arc", "box", "graph", "dot", "sun", "fill"] as const;
export type Pen = (typeof PENS)[number];
export type Op =
  | { kind: Pen; points: Point[]; numbers: Expr[]; text: string; /** for graph: the name that runs, and its range */ runs: { name: string; from: Expr; to: Expr } | null; ink: Ink; thick: number; dash: boolean; wide: boolean; align: "left" | "center" | "right"; as: string; over: number }
  | { kind: "set"; name: string; to: Expr; over: number }
  | { kind: "look"; slides: number[] }
  | { kind: "rub"; as: string }
  /** the laser pointer: it rests on a spot, runs along a way, or goes round a spot (`round` away from it), and leaves nothing behind */
  | { kind: "point"; points: Point[]; round: Expr | null; /** the slide it points at; 0 for the one being looked at */ slide: number; over: number };

/** Split on spaces, but not inside quotes or brackets. */
function words(s: string): string[] {
  const out: string[] = [];
  let cur = "";
  let depth = 0;
  let quoted = false;
  for (const c of s.trim()) {
    if (c === '"') quoted = !quoted;
    else if (!quoted && c === "(") depth++;
    else if (!quoted && c === ")") depth--;
    if (/\s/.test(c) && !quoted) {
      if (depth <= 0 && cur) {
        out.push(cur);
        cur = "";
      }
      continue; // a space inside a sum means nothing
    }
    cur += c;
  }
  if (quoted) throw new Error("has a quotation mark left open");
  return cur ? [...out, cur] : out;
}

/** "a,b" as its two halves, leaving alone a comma inside brackets. */
function halves(s: string): string[] {
  const out = [""];
  let depth = 0;
  for (const c of s) {
    if (c === "(") depth++;
    if (c === ")") depth--;
    if (c === "," && !depth) out.push("");
    else out[out.length - 1] += c;
  }
  return out;
}

const NEEDS: Record<Pen, { points: [number, number]; numbers: [number, number] }> = {
  write: { points: [1, 1], numbers: [0, 1] },
  line: { points: [2, 40], numbers: [0, 0] },
  arrow: { points: [2, 12], numbers: [0, 0] },
  curve: { points: [3, 40], numbers: [0, 0] },
  circle: { points: [1, 1], numbers: [1, 1] },
  ellipse: { points: [2, 2], numbers: [0, 0] },
  arc: { points: [1, 1], numbers: [3, 3] },
  box: { points: [2, 2], numbers: [0, 0] },
  graph: { points: [1, 1], numbers: [0, 0] },
  dot: { points: [1, 1], numbers: [0, 1] },
  sun: { points: [1, 1], numbers: [0, 1] },
  fill: { points: [3, 40], numbers: [0, 0] },
};

/** Read one drawing command. Throws with what is wrong with it. */
export function parseOp(text: string): Op {
  const [kind, ...rest] = words(text);
  if (kind === "look") {
    if (rest.join() === "all") return { kind, slides: [] };
    const slides = rest.map(Number);
    if (!slides.length || slides.length > 3 || slides.some((n) => !Number.isInteger(n) || n < 1)) throw new Error("look takes one to three slide numbers, or all");
    return { kind, slides };
  }
  if (kind === "rub") {
    if (rest.length !== 1) throw new Error("rub takes the name of one thing drawn with as=name");
    return { kind, as: rest[0] };
  }
  let over = 0;
  const seconds = (t: string) => {
    const n = Number(t.slice(5));
    if (!(n > 0 && n <= 20)) throw new Error("over= takes a number of seconds up to 20");
    over = n;
  };
  if (kind === "set") {
    const left = rest.filter((t) => !t.startsWith("over=") || void seconds(t));
    if (left.length !== 2 || !/^[A-Za-z_]\w*$/.test(left[0])) throw new Error("set takes a name and a number, such as: set dec 23.44 over=1.5");
    return { kind, name: left[0], to: parseExpr(left[1]), over: over || 1 };
  }
  if (kind === "point") {
    const op = { kind, points: [] as Point[], round: null as Expr | null, slide: 0, over: 0 } as Extract<Op, { kind: "point" }>;
    for (const t of rest) {
      if (t.startsWith("over=")) seconds(t);
      else if (t.startsWith("slide=")) {
        op.slide = Number(t.slice(6));
        if (!Number.isInteger(op.slide) || op.slide < 1) throw new Error("slide= takes the number of a slide");
      } else {
        const h = halves(t);
        if (h.length === 2) op.points.push([parseExpr(h[0]), parseExpr(h[1])]);
        else if (h.length === 1 && !op.round) op.round = parseExpr(h[0]);
        else throw new Error(`"${t}" is not a point`);
      }
    }
    op.over = over;
    if (!op.points.length || op.points.length > 12) throw new Error("point takes 1 to 12 points (x,y with no space)");
    if (op.round && op.points.length > 1) throw new Error("point goes round one spot, or along several, not both");
    return op;
  }
  if (!(PENS as readonly string[]).includes(kind)) throw new Error(`there is no command "${kind}"`);
  const op = { kind: kind as Pen, points: [] as Point[], numbers: [] as Expr[], text: "", runs: null as { name: string; from: Expr; to: Expr } | null, ink: (kind === "sun" ? "gold" : "ink") as Ink, thick: 1, dash: false, wide: false, align: "left" as "left" | "center" | "right", as: "", over: 0 };
  for (const t of rest) {
    if (t.startsWith('"')) op.text = t.replace(/^"|"$/g, "").trim();
    else if ((INKS as readonly string[]).includes(t)) op.ink = t as Ink;
    else if (t === "thick") op.thick = 1.8;
    else if (t === "thin") op.thick = 0.65;
    else if (t === "dash") op.dash = true;
    else if (t === "wide") op.wide = true;
    else if (t === "left" || t === "center" || t === "right") op.align = t;
    else if (t.startsWith("as=")) op.as = t.slice(3);
    else if (t.startsWith("over=")) seconds(t);
    else if (/^[A-Za-z_]\w*=.+\.\..+$/.test(t)) {
      const [name, range] = [t.slice(0, t.indexOf("=")), t.slice(t.indexOf("=") + 1).split("..")];
      op.runs = { name, from: parseExpr(range[0]), to: parseExpr(range[1]) };
    } else {
      const h = halves(t);
      if (h.length === 1) op.numbers.push(parseExpr(h[0]));
      else if (h.length === 2) op.points.push([parseExpr(h[0]), parseExpr(h[1])]);
      else throw new Error(`"${t}" is not a point`);
    }
  }
  op.over = over;
  const need = NEEDS[op.kind];
  const count = ([a, b]: [number, number]) => (a === b ? `${a}` : `${a} to ${b}`);
  if (op.points.length < need.points[0] || op.points.length > need.points[1]) throw new Error(`${kind} takes ${count(need.points)} points (x,y with no space), not ${op.points.length}`);
  if (op.numbers.length < need.numbers[0] || op.numbers.length > need.numbers[1]) throw new Error(`${kind} takes ${count(need.numbers)} plain numbers, not ${op.numbers.length}`);
  if (op.kind === "write" && !op.text) throw new Error('write needs its words in quotation marks');
  if (op.kind === "graph" && !op.runs) throw new Error("graph needs the name that runs and its range, such as x=0..10");
  return op;
}

/** Every number a pen command is worked out from. */
export function exprsOf(op: Extract<Op, { kind: Pen }>): Expr[] {
  return [...op.points.flat(), ...op.numbers, ...(op.runs ? [op.runs.from, op.runs.to] : []), ...inText(op.text).flatMap((p) => (typeof p === "string" ? [] : [p]))];
}

/** Words with numbers in them that follow the drawing: "{up}°" is the sum up, then "°". */
export function inText(text: string): (string | Expr)[] {
  return text.split(/(\{[^{}]*\})/).filter(Boolean).map((p) => (p.startsWith("{") ? parseExpr(p.slice(1, -1)) : p));
}

/* ---------- the words said ---------- */

export const tokens = (text: string) => text.split(/\s+/).filter(Boolean);
/** A word without its punctuation, for finding it by. */
const bare = (w: string) => w.toLowerCase().replace(/[’]/g, "'").replace(/^[^\p{L}\p{N}−-]+|[^\p{L}\p{N}°%]+$/gu, "");

/** Which word of a line a drawing starts on: -1 for "straight after the one before", null if it is not in the line. */
export function cueOf(text: string, on: string): number | null {
  const want = tokens(on).map(bare).filter(Boolean);
  if (!want.length) return -1;
  const have = tokens(text).map(bare);
  const at = have.findIndex((_, i) => want.every((w, j) => have[i + j] === w));
  return at < 0 ? null : at;
}

/** A lesson's Markdown as the sentences it reads as, without the quotes set in boxes, headings, tables or formulas. */
export function plainLesson(md: string): string {
  return squash(
    md
      .replace(/```[\s\S]*?```|\$\$[\s\S]*?\$\$|<!--[\s\S]*?-->/g, "\n")
      .split(/\r?\n/)
      .filter((l) => !/^\s*(#{1,6}\s|>|\||-{3,}\s*$)/.test(l))
      .map((l) => l.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, ""))
      .join("\n")
      .replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\[\^[^\]]*\]/g, "")
      .replace(/(\*\*|__|==|`|~~)/g, "")
      .replace(/(^|[^\w*])[*_](?=\S)|(?<=\S)[*_](?=[^\w*]|$)/gm, "$1")
      .replace(/<[^>]+>/g, ""),
  );
}
const squash = (s: string) => s.replace(/\s+/g, " ").trim();
/** The same words, however their quotation marks and dashes were typed. */
export const same = (s: string) => squash(s).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[−–—]/g, "-").replace(/\s*\n\s*/g, " ");

/** A section's sentences, one by one. */
export const sentences = (text: string) => text.split(/(?<=[.!?:]["”’')\]]*)\s+(?=["“‘'([«¿¡]*[\p{Lu}\d])/u).map((s) => s.trim()).filter(Boolean);

/* ---------- making one safe ---------- */

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : []);

/** Whatever Claude or the file holds, as a lecture of the right shape. (What is wrong inside it, `faults` tells.) */
export function normaliseLecture(raw: unknown): Lecture {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const slides = list(o.slides, 14).map((s) => str(s, 60)).filter(Boolean);
  return {
    version: o.version === 2 ? 2 : 1,
    ...(readLanguage(o.language) === "en" ? {} : { language: readLanguage(o.language) }),
    say: list(o.say, 40).map((x) => ({ word: str((x as { word?: unknown })?.word, 40), as: str((x as { as?: unknown })?.as, 60) })).filter((x) => x.word && x.as),
    slides,
    values: list(o.values, 80).map((s) => str(s, 200)).filter(Boolean),
    lines: slides.length
      ? list(o.lines, 90)
          .map((l) => {
            const x = (l || {}) as { text?: unknown; from?: unknown; slide?: unknown; draw?: unknown };
            return {
              text: squash(str(x.text, 900)),
              ...(o.version === 2 ? { from: list(x.from, 8).map((s) => str(s, 1200)).filter(Boolean) } : {}),
              slide: Math.min(slides.length, Math.max(1, Math.round(Number(x.slide)) || 1)),
              draw: list(x.draw, 24).map((d) => ({ on: str((d as { on?: unknown })?.on, 120), do: str((d as { do?: unknown })?.do, 1200) })).filter((d) => d.do),
            };
          })
          .filter((l) => l.text)
      : [],
  };
}

/** The named numbers, in an order in which each can be worked out from those before it. Throws if one cannot. */
export function parseValues(values: string[]): { name: string; expr: Expr }[] {
  const out: { name: string; expr: Expr }[] = [];
  for (const v of values) {
    const m = v.match(/^\s*([A-Za-z_]\w*)\s*=\s*(.+)$/);
    if (!m) throw new Error(`the value "${v}" is not written as name=number`);
    if (out.some((x) => x.name === m[1])) throw new Error(`the value ${m[1]} is given twice`);
    const expr = parseExpr(m[2]);
    const missing = expr.uses.find((u) => !out.some((x) => x.name === u));
    if (missing) throw new Error(`the value ${m[1]} uses ${missing}, which is not given before it`);
    out.push({ name: m[1], expr });
  }
  return out;
}
