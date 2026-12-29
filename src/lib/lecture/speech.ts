import { tokens } from "./lecture";

/* From a sentence as it is written to the words that are said, keeping one entry for every written word: that is how the
   pen knows when a word is said. The voice (public/voice/) is given only words, so numbers and signs are spelled out. */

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
    out.words.push(w.trim().replace(/\d[\d,]*(?:\.\d+)?/g, digits));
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

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "- - twenty thirty forty fifty sixty seventy eighty ninety".split(" ");

function whole(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "");
  for (const [size, name] of [[1e12, "trillion"], [1e9, "billion"], [1e6, "million"], [1000, "thousand"], [100, "hundred"]] as const) {
    if (n < size) continue;
    const rest = n % size;
    return `${whole(Math.floor(n / size))} ${name}${rest ? ` ${rest < 100 ? "and " : ""}${whole(rest)}` : ""}`;
  }
  return "";
}

/** A number in words: "23.44" is "twenty-three point four four". */
function digits(n: string): string {
  const [a, b] = n.replace(/,/g, "").split(".");
  const front = a.length > 15 || (a.length > 1 && a[0] === "0") ? [...a].map((d) => ONES[Number(d)]).join(" ") : whole(Number(a));
  return front + (b ? ` point ${[...b].map((d) => ONES[Number(d)]).join(" ")}` : "");
}

/** What the voice is given to read: each word with the stop that follows it. "" where nothing is said. */
export function script(s: Spoken): string[] {
  const out = s.words.map((w, i) => (w ? w + s.stops[i].replace("—", ",") : ""));
  // a stop after a word that is not said belongs to the word before it
  s.words.forEach((w, i) => {
    if (w || !s.stops[i]) return;
    let k = i - 1;
    while (k >= 0 && !out[k]) k--;
    if (k >= 0 && !/[.,;:!?…]$/.test(out[k])) out[k] += s.stops[i].replace("—", ",");
  });
  return out;
}
