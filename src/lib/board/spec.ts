/* The Lab board's plan: the list of sections the lesson generator writes for a lesson's Lab.
   Bethel lays the sections out on the whiteboard; the student fills them; the Examiner reads them back.
   Shared by the server (generation, the Viva) and the browser (layout, the controls). */

export const KINDS = [
  "instruction", // a box of directions and nothing else
  "checklist", // what to bring, ticked off
  "excerpt", // paste a passage and mark it up
  "slots", // a few numbered answers ("three facts")
  "prediction", // one answer, written first and then locked
  "statement", // a short piece written on the board, with a word limit
  "writing", // a long piece, typed on a page that sits on the board
  "table", // headers given, cells empty
  "trials", // one card per trial: stopwatch, photographs, a note
  "photos", // photographs or screenshots as evidence
  "drawing", // an empty area with a prompt
  "figure", // pieces to pick up and move
  "cards", // cards to arrange and join
  "map", // a live map to draw on in layers
] as const;
export type Kind = (typeof KINDS)[number];

export type Layer = { name: string; colour: string };

export type Section = {
  id: string; // s1, s2 ... given by Bethel, stable for the life of the board
  kind: Kind;
  title: string;
  instructions: string;
  items: string[]; // checklist: things to bring · slots, photos: labels · excerpt: sources · trials: trial names · cards: cards already written · figure: piece labels
  columns: string[]; // table
  rows: string[]; // table: row names ("" for a nameless row)
  photos: string[]; // trials: the photographs wanted of each trial
  words: number; // statement, writing: the limit (0 for none)
  timer: boolean; // trials: a stopwatch on each card, for how long something takes (never for a time of day)
  waitMinutes: number; // trials: a wait Bethel counts down (0 for none)
  blank: number; // cards: empty cards to add
  feed: string; // table: id of the trials or map section that fills it, or ""
  figure: "" | "world"; // figure: a set of pieces Bethel can supply
  lat: number; // map: where it opens
  lon: number;
  widthKm: number; // map: how much ground the opening view shows, side to side
  layers: Layer[]; // map: one pencil colour each
  circlesKm: number[]; // map: the compass radii the Lab asks for
  pins: number; // map: how many places to pin (0 for none)
  relief: boolean; // map: open with hill shading and contour lines
  keep: string; // the name this section's work goes into the course Dossier under, or ""
  bring: string; // the Dossier name whose earlier work is shown here, or ""
  blindSpot: boolean; // show the Examiner's open blind spots here, for the student to answer
  success: string[]; // the lesson's KPI (Success State) items met in this section, shown to the student as "Done when"
  troubleshooting: string[]; // the titles of the exercise's Troubleshooting items pinned beside this section
  /* filled in by Bethel when the board is opened, never by the generator */
  given: { from: string; text: string }[]; // earlier work and the Examiner's notes, shown under the directions
  startPins: { lon: number; lat: number; name: string }[]; // map: pins carried in from the Dossier
};
/** `notes`: the plan was written for the exercise to be pinned beside it as notes (its sections name their
 *  Troubleshooting items). Older plans copied the warnings and the Socratic Friction into sections instead. */
export type BoardSpec = { version: 1; sections: Section[]; notes?: boolean };

/** What the generator is asked for: every field present, unused ones empty, so the schema stays flat. */
export const SPEC_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["sections"],
  properties: {
    sections: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "title", "instructions", "items", "columns", "rows", "photos", "words", "timer", "waitMinutes", "blank", "feed", "figure", "lat", "lon", "widthKm", "layers", "circlesKm", "pins", "relief", "keep", "bring", "blindSpot", "success", "troubleshooting"],
        properties: {
          kind: { type: "string", enum: [...KINDS] },
          title: { type: "string" },
          instructions: { type: "string" },
          items: { type: "array", items: { type: "string" } },
          columns: { type: "array", items: { type: "string" } },
          rows: { type: "array", items: { type: "string" } },
          photos: { type: "array", items: { type: "string" } },
          words: { type: "number" },
          timer: { type: "boolean" },
          waitMinutes: { type: "number" },
          blank: { type: "number" },
          feed: { type: "string" },
          figure: { type: "string", enum: ["", "world"] },
          lat: { type: "number" },
          lon: { type: "number" },
          widthKm: { type: "number" },
          layers: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "colour"], properties: { name: { type: "string" }, colour: { type: "string" } } } },
          circlesKm: { type: "array", items: { type: "number" } },
          pins: { type: "number" },
          relief: { type: "boolean" },
          keep: { type: "string" },
          bring: { type: "string" },
          blindSpot: { type: "boolean" },
          success: { type: "array", items: { type: "string" } },
          troubleshooting: { type: "array", items: { type: "string" } },
        },
      },
    },
  },
} as const;

/** Pencil colours a layer may ask for by name; anything else falls back to the next unused one. */
export const PENCILS: Record<string, string> = { black: "#1e1e1e", blue: "#1971c2", brown: "#8a5a2b", green: "#2f9e44", red: "#e03131", purple: "#9c36b5", orange: "#e8590c", grey: "#868e96" };

const str = (v: unknown, max: number) => (typeof v === "string" ? v : v == null ? "" : String(v)).replace(/\s+\n/g, "\n").trim().slice(0, max);
const list = (v: unknown, max: number, each: number) => (Array.isArray(v) ? v : []).slice(0, max).map((x) => str(x, each));
const num = (v: unknown, lo: number, hi: number, dflt: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt);

function pencil(colour: string, used: Set<string>): string {
  const c = colour.trim().toLowerCase();
  let hex = /^#[0-9a-f]{6}$/.test(c) ? c : PENCILS[Object.keys(PENCILS).find((k) => c.includes(k)) || ""];
  if (!hex || used.has(hex)) hex = Object.values(PENCILS).find((h) => !used.has(h)) || PENCILS.black;
  used.add(hex);
  return hex;
}

/** Whether a slot's label or a column's header asks for a yes or a no ("Board level (yes/no)", "Sprouted (yes)"): the board
 *  then puts a checkbox there. Not where more than that is wanted ("yes/no, and why"). */
export function isCheck(label: string): boolean {
  return /(\(\s*(yes|yes\s*(\/|or)\s*no|y\s*\/\s*n|tick)\s*\)|\byes\s*(\/|\bor\b)\s*no)\s*[?.:]?\s*$/i.test(label);
}

/** What a yes/no place says: a tick is kept as the word "yes" in the box, as if the student had typed it. */
export function checkAnswer(text: string): "yes" | "no" | "" | null {
  const t = text.trim().toLowerCase().replace(/[.!]$/, "");
  if (!t) return "";
  if (/^(yes|y|sí|si|✓|✔|☑|x)$/.test(t)) return "yes";
  return /^(no|n|☐)$/.test(t) ? "no" : null; // null: words of the student's own, left to stand
}

/** The column of a table that a stopwatch's time belongs in, or -1. A column for a time of day ("Planned time",
 *  "Start time", "Clock time") is the student's to write: a stopwatch only knows how long something took. */
export function durationColumn(columns: string[]): number {
  const guessed = /\b(plan\w*|predict\w*|expect\w*|estimat\w*|target|previst\w*|esperad\w*|estimad\w*|predic\w*|pronostic\w*)\b/i; // set down beforehand, not measured
  const lasting = /durat|elapsed|how long|\btime (to|taken|until|between|since)\b|duraci|transcurrid|cuánto (tard|dur)|\btiempo (de|hasta|entre|desde|empleado|que)\b/i;
  const ofDay = /clock|\b(actual|local|solar|noon|sunrise|sunset|start\w*|began|end\w*|finish\w*|time (of (day|reading|mark|observation)|at)|hora|reloj|inicio|fin)\b/i;
  const timed = /\btime\b|\btiempo\b|\bminutos\b|\bsegundos\b|separat|\bminutes\b|\bseconds\b|\bmins?\b|\bsecs?\b/i;
  const sure = columns.findIndex((c) => lasting.test(c) && !guessed.test(c));
  return sure >= 0 ? sure : columns.findIndex((c) => timed.test(c) && !guessed.test(c) && !ofDay.test(c));
}

/** More than any Lab needs. What is over the limit is lost, so it leaves room for sections added after the first plan. */
const MAX_SECTIONS = 24;

/** Make whatever came back from the generator (or from disk) safe to lay out: known kinds only, sane sizes,
 *  nothing a kind cannot use. Sections that would be empty are dropped. Never throws. */
export function normaliseSpec(raw: unknown): BoardSpec {
  const src = raw && typeof raw === "object" && Array.isArray((raw as { sections?: unknown }).sections) ? (raw as { sections: unknown[] }).sections : [];
  const sections: Section[] = [];
  for (const r of src.slice(0, MAX_SECTIONS)) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const kind = KINDS.includes(o.kind as Kind) ? (o.kind as Kind) : null;
    if (!kind) continue;
    const used = new Set<string>();
    const s: Section = {
      id: `s${sections.length + 1}`,
      kind,
      title: str(o.title, 90) || kind[0].toUpperCase() + kind.slice(1),
      instructions: str(o.instructions, 2400),
      items: list(o.items, 12, 200).filter(Boolean),
      columns: kind === "table" ? list(o.columns, 7, 60).filter(Boolean) : [],
      rows: kind === "table" ? list(o.rows, 12, 60) : [],
      photos: kind === "trials" ? list(o.photos, 3, 40).filter(Boolean) : [],
      words: kind === "statement" || kind === "writing" ? Math.round(num(o.words, 0, 5000, 0)) : 0,
      timer: kind === "trials" && o.timer === true,
      waitMinutes: kind === "trials" ? Math.round(num(o.waitMinutes, 0, 24 * 60, 0)) : 0,
      blank: kind === "cards" ? Math.round(num(o.blank, 0, 12, 0)) : 0,
      feed: kind === "table" ? str(o.feed, 90) : "",
      figure: kind === "figure" && o.figure === "world" ? "world" : "",
      lat: kind === "map" ? num(o.lat, -85, 85, 0) : 0,
      lon: kind === "map" ? num(o.lon, -180, 180, 0) : 0,
      widthKm: kind === "map" ? num(o.widthKm, 0.5, 20000, 200) : 0,
      layers: kind === "map" ? (Array.isArray(o.layers) ? o.layers : []).slice(0, 8).map((l) => ({ name: str((l as Layer)?.name, 50), colour: pencil(str((l as Layer)?.colour, 20), used) })).filter((l) => l.name) : [],
      circlesKm: kind === "map" ? (Array.isArray(o.circlesKm) ? o.circlesKm : []).slice(0, 4).map((k) => num(k, 0.05, 5000, 0)).filter(Boolean) : [],
      pins: kind === "map" ? Math.round(num(o.pins, 0, 12, 0)) : 0,
      relief: kind === "map" && o.relief === true,
      keep: str(o.keep, 60),
      bring: str(o.bring, 60),
      blindSpot: o.blindSpot === true,
      success: list(o.success, 8, 240).filter(Boolean),
      troubleshooting: list(o.troubleshooting, 6, 120).filter(Boolean),
      given: [],
      startPins: [],
    };
    // each kind needs something to stand on
    if (kind === "instruction" && !s.instructions) continue;
    // one column is a table when its rows are named: "four genres, one trait each"
    if (kind === "table" && s.columns.length < (s.rows.some(Boolean) ? 1 : 2)) continue;
    if (kind === "table" && !s.rows.length) s.rows = ["", "", ""];
    if ((kind === "checklist" || kind === "trials") && !s.items.length) continue;
    if (kind === "slots" && !s.items.length) s.items = ["1", "2", "3"];
    if (kind === "photos" && !s.items.length) s.items = ["Photograph"];
    if (kind === "excerpt" && !s.items.length) s.items = ["Excerpt"];
    if (kind === "cards" && !s.items.length && !s.blank) s.blank = 4;
    if (kind === "figure" && !s.figure && !s.items.length) continue;
    sections.push(s);
  }
  // a table is fed by a section named by its title in the generator's answer: turn that into the section's id
  for (const s of sections) {
    if (!s.feed) continue;
    const want = s.feed.toLowerCase();
    const from = sections.find((x) => (x.kind === "trials" || x.kind === "map") && (x.id === s.feed || x.title.toLowerCase() === want));
    // stopwatches give durations: without a watch, or a column that holds a duration, there is nothing to fill in
    s.feed = from && (from.kind === "map" || (from.timer && durationColumn(s.columns) >= 0)) ? from.id : "";
  }
  // a plan that knows the field at all was written to have the exercise pinned beside it, even if no section uses it
  const notes = src.some((r) => !!r && typeof r === "object" && Array.isArray((r as { troubleshooting?: unknown }).troubleshooting));
  return { version: 1, sections, ...(notes ? { notes: true } : {}) };
}

/** Put more sections into a plan nobody has worked on yet: `after` is the number of the section each one follows (0 for the
 *  start). The sections are numbered again. One that cannot be laid out, or that finds the board full, is left out. */
export function addSections(spec: BoardSpec, more: { after: number; section: unknown }[]): BoardSpec {
  const fresh = more.flatMap((m) => normaliseSpec({ sections: [m.section] }).sections.map((s) => ({ after: num(m.after, 0, spec.sections.length, spec.sections.length), s }))).slice(0, Math.max(0, MAX_SECTIONS - spec.sections.length));
  if (!fresh.length) return spec;
  // a success item belongs to the section where its work is done: the new one, if that is what it was added for
  const moved = new Set(fresh.flatMap((f) => f.s.success));
  const from = (n: number) => fresh.filter((f) => Math.trunc(f.after) === n).map((f) => ({ was: "", s: f.s }));
  const order = [...from(0), ...spec.sections.flatMap((s, i) => [{ was: s.id, s: { ...s, success: s.success.filter((x) => !moved.has(x)) } }, ...from(i + 1)])];
  const now = new Map(order.map((o, i) => [o.was, `s${i + 1}`]));
  return { ...spec, sections: order.map((o, i) => ({ ...o.s, id: `s${i + 1}`, feed: (o.s.feed && now.get(o.s.feed)) || "" })) };
}

export function words(text: string): number {
  return (text.trim().match(/\S+/g) || []).length;
}

/** A map whose place is the student's to choose: the plan gives no coordinates (0, 0), so it opens on the whole world. */
export function ownPlace(s: Section): boolean {
  return s.kind === "map" && s.lat === 0 && s.lon === 0 && !s.startPins.length;
}

/** 0:47, 6:10, 1:02:05 */
export function clock(ms: number): string {
  const t = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/* What a section remembers that is not drawn: kept on its frame, so it travels inside the board file. */
export type SectionState = {
  ticks?: boolean[]; // checklist
  locked?: string; // prediction: when it was locked (ISO)
  text?: string; // writing
  timers?: ({ start?: number; ms?: number } | null)[]; // trials: running since `start`, or stopped at `ms`
  waitFrom?: number; // trials: when the wait began
  view?: { lon: number; lat: number; z: number }; // map
  layer?: number; // map: the layer being drawn on (-1 for the base)
  hidden?: number[]; // map: layers switched off
  relief?: boolean; // map: hill shading and contour lines shown
  pins?: { lon: number; lat: number; name: string }[]; // map
  head?: number; // room kept for the controls between the directions and the work (map)
  foot?: number; // room kept for the controls under the work
};
export type Tag = { s: string; k?: string; kind?: Kind; state?: SectionState; layer?: number; own?: boolean; /** a writing place: the height its section has made room for */ h?: number };
