import { toCardinal } from "n2words/es-MX";
import type { Language } from "../language";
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

/** How a language says what is not a word. */
type Tongue = {
  units: Record<string, [string, string]>; compass: Record<string, string>; signs: Record<string, string>; money: Record<string, string>;
  to: string; minus: string;
  /** a number that is a year, in the figures it is said by */
  year: (n: string) => string;
  digits: (n: string) => string;
  /** a number put right for the word that follows it ("uno metro" is "un metro") */
  before?: (number: string, next: string) => string;
};

const HOURS: [string, string] = ["hora", "horas"];
const SPANISH: Tongue = {
  units: {
    "°": ["grado", "grados"], "°c": ["grado Celsius", "grados Celsius"], "°f": ["grado Fahrenheit", "grados Fahrenheit"], "%": ["por ciento", "por ciento"],
    mm: ["milímetro", "milímetros"], cm: ["centímetro", "centímetros"], m: ["metro", "metros"], km: ["kilómetro", "kilómetros"],
    "m²": ["metro cuadrado", "metros cuadrados"], "km²": ["kilómetro cuadrado", "kilómetros cuadrados"], "m³": ["metro cúbico", "metros cúbicos"], ha: ["hectárea", "hectáreas"],
    mg: ["miligramo", "miligramos"], g: ["gramo", "gramos"], kg: ["kilogramo", "kilogramos"], ml: ["mililitro", "mililitros"], l: ["litro", "litros"],
    s: ["segundo", "segundos"], min: ["minuto", "minutos"], h: HOURS, hz: ["hercio", "hercios"], "km/h": ["kilómetro por hora", "kilómetros por hora"], "m/s": ["metro por segundo", "metros por segundo"],
  },
  compass: { N: "norte", S: "sur", E: "este", O: "oeste", W: "oeste", NE: "noreste", NO: "noroeste", NW: "noroeste", SE: "sureste", SO: "suroeste", SW: "suroeste" },
  signs: { "=": "es igual a", "+": "más", "×": "por", "÷": "dividido entre", "≈": "es más o menos", "±": "más o menos", "<": "es menor que", ">": "es mayor que", "≤": "es como mucho", "≥": "es al menos", "&": "y", "/": "sobre", "→": "a", "-": "", "–": "", "—": "" },
  money: { $: "dólares", "£": "libras", "€": "euros" },
  to: "a",
  minus: "menos",
  year: (n) => n, // a year is said as any other number
  digits: (n) => {
    const [a, b] = n.replace(/,/g, "").split(".");
    const each = (x: string) => [...x].map((d) => toCardinal(d)).join(" ");
    return (a.length > 15 || (a.length > 1 && a[0] === "0") ? each(a) : toCardinal(a)) + (b ? ` punto ${b.length <= 2 && b[0] !== "0" ? toCardinal(b) : each(b)}` : "");
  },
  before: (number, next) => (/^(horas?|hectáreas?|libras?)$|^\p{Ll}{2,}as?$/u.test(next) ? number.replace(/uno$/, "una") : number.replace(/veintiuno$/, "veintiún").replace(/uno$/, "un")),
};

/** "1789" as "17 89", the way a year is said. */
function year(n: string): string {
  const [a, b] = [n.slice(0, 2), Number(n.slice(2))];
  return b === 0 ? `${a} hundred` : b < 10 ? `${a} oh ${b}` : `${a} ${b}`;
}

export type Spoken = { /** what to say for each word of the text, "" for nothing */ words: string[]; /** the pause after each: a comma, a full stop or nothing */ stops: string[] };

/** How each word is said aloud: numbers, degrees, units and signs in full. */
export function spoken(text: string, say: { word: string; as: string }[] = [], language: Language = "en"): Spoken {
  const t = language === "es" ? SPANISH : ENGLISH;
  const as = new Map(say.map((s) => [s.word.toLowerCase(), s.as]));
  const out: Spoken = { words: [], stops: [] };
  const all = tokens(text);
  all.forEach((raw, i) => {
    const before = all[i - 1] || "";
    const m = raw.match(/^(["'“”‘’([{«¿¡]*)(.*?)([.,;:!?…"'“”‘’)\]}»—–]*)$/u)!;
    let w = m[2];
    const tail = m[3];
    let stop = (tail.match(/[.!?…]/) || tail.match(/[;:]/) || tail.match(/[,—–]/) || (/[)\]]/.test(tail) ? [","] : [""]))[0].replace("–", "—");
    // a bracket opening on the next word is a small pause too
    if (!stop && /^[([]/.test(all[i + 1] || "")) stop = ",";
    if (/^[—–]$/.test(raw)) stop = "—";
    const known = as.get(w.toLowerCase()) ?? as.get(w.replace(/['’]s$/, "").toLowerCase());
    if (known) w = known + (/['’]s$/.test(w) && !as.has(w.toLowerCase()) ? "'s" : "");
    else if (w in t.signs) w = t.signs[w];
    else if (t.compass[w] && /°[)\]]?$/.test(before)) w = t.compass[w];
    else if (/^[^\d]/.test(w) && t.units[w.toLowerCase()] && w !== "S" && w !== "H" && /^[^A-Za-z]*\d[\d.,]*$/.test(before)) w = t.units[w.toLowerCase()][/^1$/.test(before) ? 0 : 1];
    else if (/\d/.test(w)) w = numeral(language === "es" ? w.replace(/(\d),(?=\d{1,2}(?!\d))/g, "$1.") : w, stop ? "" : all[i + 1] || "", t);
    else w = w.replace(/[_*|~^\\]/g, " ").replace(/\//g, " ").replace(/’/g, "'");
    w = w.trim();
    const said = w.replace(/\d[\d,]*(?:\.\d+)?/g, (n, at: number) => {
      const next = w.slice(at + n.length).match(/^ (\p{L}+)/u)?.[1] || (at + n.length === w.length && !stop ? (all[i + 1] || "").replace(/[^\p{L}]+$/u, "") : "");
      const unit = /^[^\d]*\d[\d.,]*$/.test(raw) ? t.units[next.toLowerCase()]?.[1] : undefined;
      return t.before && next.length + (unit ? 2 : 0) > 2 ? t.before(t.digits(n), unit || next) : t.digits(n);
    });
    out.words.push(said);
    out.stops.push(stop);
  });
  return out;
}

function numeral(w: string, next: string, t: Tongue): string {
  const money = w.match(/^([$£€])([\d.,]+)$/);
  if (money) return `${money[2].replace(/,/g, "")} ${t.money[money[1]]}`;
  const range = w.match(/^(\d[\d.,]*)[–-](\d[\d.,]*)(.*)$/);
  if (range) return `${numeral(range[1], "x", t)} ${t.to} ${numeral(range[2] + range[3], next, t)}`;
  const m = w.match(/^([−–-]?)([\d.,]*\d)(.*)$/);
  if (!m) return w.replace(/[−–]/g, "-");
  const n = m[2].replace(/,(?=\d{3})/g, "");
  const unit = m[3] && t.units[m[3].toLowerCase()];
  const bare = !m[1] && !m[3] && /^1[1-9]\d\d$/.test(m[2]) && !t.units[next.replace(/[.,;:!?)]+$/, "").toLowerCase()];
  return `${m[1] ? `${t.minus} ` : ""}${bare ? t.year(n) : n}${unit ? ` ${unit[n === "1" ? 0 : 1]}` : m[3].replace(/−/g, ` ${t.minus} `)}`;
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

const ENGLISH: Tongue = { units: UNITS, compass: COMPASS, signs: SIGNS, money: { $: "dollars", "£": "pounds", "€": "euros" }, to: "to", minus: "minus", year, digits };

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
