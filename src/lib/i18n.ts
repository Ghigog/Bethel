/* Bethel's own words in the student's language. The English text is the key: `tr("Back to {name}", { name })` gives it in
   the language chosen in Settings, or as it stands where there is no translation. Words that are kept in a table made
   once, when the file loads, are marked with `msg` there and go through `tr` where they are shown.
   In the browser the language is the one the page was made in (<html data-language>; not `lang`, which Excalidraw
   writes over); on the server it is the setting. */

import { type Language, readLanguage } from "./language";
import { ES } from "./i18n/es";

type Source = () => unknown;
const shared = globalThis as typeof globalThis & { __bethelLanguage?: Source };

/** Tells the server's side where to read the language from. */
export function languageFrom(source: Source) {
  shared.__bethelLanguage = source;
}

export function uiLanguage(): Language {
  if (typeof document !== "undefined") return readLanguage(document.documentElement.dataset.language);
  return readLanguage(shared.__bethelLanguage?.());
}

/** For dates and times written out by the browser or Node. */
export const uiLocale = () => (uiLanguage() === "es" ? "es-419" : "en-GB");

/** Marks words for translation without translating them yet. */
export const msg = (text: string) => text;

/** Every way a text may stand in something already saved, whichever language it was saved in. */
export const everyWay = (text: string) => [text, ES[text]].filter(Boolean);

export function tr(text: string, vars?: Record<string, unknown>): string {
  const es = uiLanguage() === "es";
  // "Sound~answer" is the word "Sound" said of an answer: what follows the ~ only tells two meanings apart
  const said = (es && Object.hasOwn(ES, text) && ES[text]) || text.replace(/~\w+$/, "");
  if (!vars) return said;
  const full = said.replace(/\{(\w+)\}/g, (whole, k) => (k in vars ? String(vars[k] ?? "") : whole));
  // a name that begins with "el" runs into the word before it: "de el Examinador" is "del Examinador"
  return es ? full.replace(/\b(de|a) el (?=\p{L})/gu, (_, w) => `${w}l `) : full;
}

/** `tr` for words that change with a number: `{n}` is the number itself. */
export const trn = (n: number, one: string, many: string, vars?: Record<string, unknown>) => tr(n === 1 ? one : many, { n, ...vars });
