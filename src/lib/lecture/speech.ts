import { tokens } from "./lecture";
import VOCAB from "./phonemes.json";

/* From a sentence as it is written to the sounds the voice is given, keeping track of which sound belongs to which
   word: that is how the pen knows when a word is said. The sounds themselves come from eSpeak and the voice from Kokoro,
   both in the browser (public/voice/worker.mjs). */

const UNITS: Record<string, [string, string]> = {
  "°": ["degree", "degrees"], "°c": ["degree Celsius", "degrees Celsius"], "°f": ["degree Fahrenheit", "degrees Fahrenheit"], "%": ["percent", "percent"],
  mm: ["millimetre", "millimetres"], cm: ["centimetre", "centimetres"], m: ["metre", "metres"], km: ["kilometre", "kilometres"],
  "m²": ["square metre", "square metres"], "km²": ["square kilometre", "square kilometres"], "m³": ["cubic metre", "cubic metres"], ha: ["hectare", "hectares"],
  mg: ["milligram", "milligrams"], g: ["gram", "grams"], kg: ["kilogram", "kilograms"], ml: ["millilitre", "millilitres"], l: ["litre", "litres"],
  s: ["second", "seconds"], min: ["minute", "minutes"], h: ["hour", "hours"], hz: ["hertz", "hertz"], "km/h": ["kilometre an hour", "kilometres an hour"], "m/s": ["metre a second", "metres a second"],
};
const COMPASS: Record<string, string> = { N: "north", S: "south", E: "east", W: "west", NE: "north east", NW: "north west", SE: "south east", SW: "south west" };
const SIGNS: Record<string, string> = { "=": "equals", "+": "plus", "×": "times", "÷": "divided by", "≈": "is about", "±": "plus or minus", "<": "is less than", ">": "is more than", "≤": "is at most", "≥": "is at least", "&": "and", "/": "over", "→": "to", "-": "", "–": "", "—": "" };

/** "1789" as "17 89", the way a year is said. */
function year(n: string): string {
  const [a, b] = [n.slice(0, 2), Number(n.slice(2))];
  return b === 0 ? `${a} hundred` : b < 10 ? `${a} oh ${b}` : `${a} ${b}`;
}

export type Spoken = { /** what to say for each word of the text, "" for nothing */ words: string[]; /** the pause after each: a comma, a full stop or nothing */ stops: string[] };

/** How each word is said aloud: numbers, degrees, units and signs in full. */
export function spoken(text: string, say: { word: string; as: string }[] = []): Spoken {
  const as = new Map(say.map((s) => [s.word.toLowerCase(), s.as]));
  const out: Spoken = { words: [], stops: [] };
  const all = tokens(text);
  all.forEach((raw, i) => {
    const before = all[i - 1] || "";
    const m = raw.match(/^(["'“”‘’([{«]*)(.*?)([.,;:!?…"'“”‘’)\]}»—–]*)$/u)!;
    let w = m[2];
    const tail = m[3];
    let stop = (tail.match(/[.!?…]/) || tail.match(/[;:]/) || tail.match(/[,—–]/) || (/[)\]]/.test(tail) ? [","] : [""]))[0].replace("–", "—");
    // a bracket opening on the next word is a small pause too
    if (!stop && /^[([]/.test(all[i + 1] || "")) stop = ",";
    if (/^[—–]$/.test(raw)) stop = "—";
    const known = as.get(w.toLowerCase()) ?? as.get(w.replace(/['’]s$/, "").toLowerCase());
    if (known) w = known + (/['’]s$/.test(w) && !as.has(w.toLowerCase()) ? "'s" : "");
    else if (w in SIGNS) w = SIGNS[w];
    else if (COMPASS[w] && /°[)\]]?$/.test(before)) w = COMPASS[w];
    else if (/^[^\d]/.test(w) && UNITS[w.toLowerCase()] && w !== "S" && w !== "H" && /^[^A-Za-z]*\d[\d.,]*$/.test(before)) w = UNITS[w.toLowerCase()][/^1$/.test(before) ? 0 : 1];
    else if (/\d/.test(w)) w = numeral(w, all[i + 1] || "");
    else w = w.replace(/[_*|~^\\]/g, " ").replace(/\//g, " ").replace(/’/g, "'");
    out.words.push(w.trim());
    out.stops.push(stop);
  });
  return out;
}

function numeral(w: string, next: string): string {
  const money = w.match(/^([$£€])([\d.,]+)$/);
  if (money) return `${money[2].replace(/,/g, "")} ${{ $: "dollars", "£": "pounds", "€": "euros" }[money[1]]}`;
  const range = w.match(/^(\d[\d.,]*)[–-](\d[\d.,]*)(.*)$/);
  if (range) return `${numeral(range[1], "x")} to ${numeral(range[2] + range[3], next)}`;
  const m = w.match(/^([−–-]?)([\d.,]*\d)(.*)$/);
  if (!m) return w.replace(/[−–]/g, "-");
  const n = m[2].replace(/,(?=\d{3})/g, "");
  const unit = m[3] && UNITS[m[3].toLowerCase()];
  const bare = !m[1] && !m[3] && /^1[1-9]\d\d$/.test(m[2]) && !UNITS[next.replace(/[.,;:!?)]+$/, "").toLowerCase()];
  return `${m[1] ? "minus " : ""}${bare ? year(n) : n}${unit ? ` ${unit[n === "1" ? 0 : 1]}` : m[3].replace(/−/g, " minus ")}`;
}

/* ---------- sounds ---------- */

/** The stretches between pauses, each spoken in one breath. */
export function clauses(s: Spoken): { from: number; to: number; text: string; stop: string }[] {
  const out: { from: number; to: number; text: string; stop: string }[] = [];
  let from = 0;
  s.words.forEach((_, i) => {
    if (!s.stops[i] && i < s.words.length - 1) return;
    const text = s.words.slice(from, i + 1).filter(Boolean).join(" ");
    if (text) out.push({ from, to: i + 1, text, stop: s.stops[i] });
    else if (out.length && s.stops[i]) out[out.length - 1].stop = s.stops[i];
    from = i + 1;
  });
  return out;
}

/** eSpeak's American English in the letters Kokoro learned from. */
export function toKokoro(p: string): string {
  return p
    .replace(/(?<=nˈaɪn)ti(?!ː)/g, "di")
    .replace(/ z(?=\s|$)/g, "z")
    // small words run together are given back their space, and "three hundred" too
    .replace(/(?<=[^\s])(?=ðə(?:\s|$))/g, " ")
    .replace(/(?<=[^\sˈˌ])(?=hˈʌndɹɪd)/g, " ")
    .replace(/ðɪ(?=\s|$)/g, "ði")
    .replace(/ɾ(?=\s|$)/g, "t")
    .replace(/[\u0303\u0329\u200d͡^_-]/g, "")
    .replace(/eɪ/g, "A").replace(/aɪ/g, "I").replace(/aʊ/g, "W").replace(/oʊ/g, "O").replace(/ɔɪ/g, "Y")
    .replace(/dʒ/g, "ʤ").replace(/tʃ/g, "ʧ")
    .replace(/ɚ/g, "əɹ").replace(/ɜːɹ|ɜː|ɝ/g, "ɜɹ").replace(/ɪə/g, "iə").replace(/əl(?=\s|$)/g, "ᵊl")
    .replace(/ʲ/g, "").replace(/[xç]/g, "k").replace(/ɬ/g, "l").replace(/r/g, "ɹ").replace(/ɐ/g, "ə").replace(/ɾ/g, "T").replace(/ʔ/g, "t")
    .replace(/ɹ+(?=ɹ)/g, "")
    .replace(/ː/g, "").replace(/e/g, "A").replace(/o/g, "ɔ").replace(/g/g, "ɡ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Which word each sound of a clause belongs to. eSpeak runs small words together ("does not" comes out as one), so
 *  the clause is laid against its words said one at a time, and each sound goes with the one it matches best. */
export function owners(whole: string, single: string[]): number[] {
  const a = [...whole];
  const b: string[] = [];
  const of: number[] = [];
  single.forEach((w, i) => [...w].filter((c) => !/[\sˈˌ]/.test(c)).forEach((c) => (b.push(c), of.push(i))));
  const sounds = a.map((c, i) => ({ c, i })).filter((x) => !/[\sˈˌ]/.test(x.c));
  const [n, m] = [sounds.length, b.length];
  const vowel = (c: string) => /[AIOWYaeiouæɑɔəɛɜɪʊʌᵊᵻ]/.test(c);
  const cost = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    if (!i || !j) cost[i][j] = (i + j) * 0.9;
    else cost[i][j] = Math.min(cost[i - 1][j - 1] + (sounds[i - 1].c === b[j - 1] ? 0 : vowel(sounds[i - 1].c) === vowel(b[j - 1]) ? 0.6 : 1.4), cost[i - 1][j] + 0.9, cost[i][j - 1] + 0.9);
  }
  const got = new Array<number>(n).fill(-1);
  for (let i = n, j = m; i > 0 && j > 0; ) {
    const c = cost[i][j];
    const step = cost[i - 1][j - 1] + (sounds[i - 1].c === b[j - 1] ? 0 : vowel(sounds[i - 1].c) === vowel(b[j - 1]) ? 0.6 : 1.4);
    if (Math.abs(c - step) < 1e-9) got[--i] = of[--j];
    else if (Math.abs(c - cost[i - 1][j] - 0.9) < 1e-9) i--;
    else j--;
  }
  // sounds that matched nothing go with the word before them
  let last = single.findIndex((w) => w);
  const out = new Array<number>(a.length).fill(-1);
  sounds.forEach((s, i) => (out[s.i] = last = got[i] >= 0 ? got[i] : last));
  // stress marks and spaces go with the sound that follows
  for (let i = a.length - 1, next = last; i >= 0; i--) out[i] < 0 ? (out[i] = next) : (next = out[i]);
  return out;
}

export type Breath = { ids: number[]; /** the word each id belongs to; -1 for a pause */ words: number[] };
const V = VOCAB as Record<string, number>;
const MOST = 380; // sounds Kokoro is given at once (it takes 510, and is best well under that)

/** A whole line as what Kokoro is given, in one piece or, when it is very long, a few. */
export function breaths(s: Spoken, sounds: { whole: string; single: string[] }[]): Breath[] {
  const out: Breath[] = [{ ids: [], words: [] }];
  clauses(s).forEach((c, n) => {
    const whole = toKokoro(sounds[n].whole);
    const own = owners(whole, sounds[n].single.map(toKokoro));
    let b = out[out.length - 1];
    if (b.ids.length && b.ids.length + whole.length > MOST) out.push((b = { ids: [], words: [] }));
    if (b.ids.length) (b.ids.push(V[" "]), b.words.push(-1));
    [...whole].slice(0, 500).forEach((ch, i) => {
      if (V[ch] === undefined) return;
      b.ids.push(V[ch]);
      b.words.push(c.from + own[i]);
    });
    if (c.stop && V[c.stop] !== undefined) (b.ids.push(V[c.stop]), b.words.push(-1));
  });
  return out.filter((b) => b.ids.length);
}

/** When each word starts, from how long every sound took. A word that makes no sound starts with the one after it. */
export function wordTimes(count: number, spans: { breath: Breath; durations: ArrayLike<number>; seconds: number }[]): number[] {
  const at = new Array<number>(count).fill(NaN);
  let start = 0;
  for (const { breath, durations, seconds } of spans) {
    let total = 0;
    for (let i = 0; i < durations.length; i++) total += Number(durations[i]);
    // (the first and last durations are the silence Kokoro is given around the sounds)
    let t = Number(durations[0]);
    breath.words.forEach((w, i) => {
      if (w >= 0 && w < count && Number.isNaN(at[w])) at[w] = start + (t / total) * seconds;
      t += Number(durations[i + 1]);
    });
    start += seconds;
  }
  for (let i = count - 1, next = start; i >= 0; i--) Number.isNaN(at[i]) ? (at[i] = next) : (next = at[i]);
  for (let i = 1; i < count; i++) at[i] = Math.max(at[i], at[i - 1]);
  return at;
}
