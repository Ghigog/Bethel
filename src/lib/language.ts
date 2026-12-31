/* The languages Bethel can teach in. English is the language it was made in; the others are written by Claude, and need
   a voice (public/voice/voices.mjs) and a way of saying numbers (lecture/speech.ts). Pure: used on both sides. */

export const LANGUAGES = {
  en: { name: "English", prompt: "English" },
  es: { name: "Español (Latinoamérica)", prompt: "Latin American Spanish" },
} as const;
export type Language = keyof typeof LANGUAGES;

/** Whatever a file, a form or the settings hold, as a language Bethel knows. Anything else, and nothing at all, is English. */
export const readLanguage = (v: unknown): Language => (typeof v === "string" && Object.hasOwn(LANGUAGES, v) ? (v as Language) : "en");
