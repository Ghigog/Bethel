/* A course's professor: who teaches it, with a face, a voice and a manner of their own. Written once by Claude when the
   course is drafted and kept in the course's folder as "Professor.json", so it leaves with the course. The face is four
   parts put together (eyes, a nose, a mouth and a hat), the voice is one of Pocket TTS's. Pure: used on both sides. */

import { type Language, readLanguage } from "./language";

/* ---------- the voices ---------- */

export type Kind = "woman" | "man";
/** The voices a professor may have, those the student has heard and liked first. The files are listed in public/voice/voices.mjs. */
export const VOICES: Record<string, { kind: Kind; sounds: string }> = {
  caro_davy: { kind: "woman", sounds: "British" },
  alba: { kind: "woman", sounds: "Scottish" },
  peter_yearsley: { kind: "man", sounds: "British" },
  stuart_bell: { kind: "man", sounds: "British" },
  bill_boerst: { kind: "man", sounds: "American" },
  paul: { kind: "man", sounds: "English" },
  fantine: { kind: "woman", sounds: "English" },
  george: { kind: "man", sounds: "American" },
  eponine: { kind: "woman", sounds: "Scottish" },
  charles: { kind: "man", sounds: "English" },
  jane: { kind: "woman", sounds: "American" },
  michael: { kind: "man", sounds: "American" },
  vera: { kind: "woman", sounds: "English" },
  anna: { kind: "woman", sounds: "English" },
  mary: { kind: "woman", sounds: "American" },
  eve: { kind: "woman", sounds: "American" },
  azelma: { kind: "woman", sounds: "Canadian" },
};
const HOUSE_VOICE = "caro_davy";

/** Whose voice a lecture is given in. A course with no professor has the house's. */
export const voiceOf = (p?: Pick<Professor, "voice"> | null) => (p && Object.hasOwn(VOICES, p.voice) ? p.voice : HOUSE_VOICE);

/** A voice no other professor has, as long as there is one: of the kind asked for if it can be. */
export function pickVoice(kind: Kind, taken: string[]): string {
  const uses = (v: string) => taken.filter((t) => t === v).length;
  const of = Object.keys(VOICES).filter((v) => VOICES[v].kind === kind);
  return of.reduce((best, v) => (uses(v) < uses(best) ? v : best));
}

/* ---------- the professor ---------- */

export const EYES = ["wide", "stern", "sleepy", "glasses", "monocle"] as const;
export const NOSES = ["button", "long", "round", "hook", "broad"] as const;
export const MOUTHS = ["smile", "line", "moustache", "beard"] as const;
export const HATS = ["straw", "top", "mortar", "beret", "felt", "pith", "wool", "pointed"] as const;
/** The colour of a professor's hat band and pen. Each is dark enough for white words on it. */
export const COLOURS = { blue: "#1f78ad", green: "#3a7d44", red: "#b8433a", purple: "#7a4fa3", teal: "#1b7f7f", orange: "#b35c12", pink: "#b23a78", navy: "#3a4f8f" } as const;

export type Colour = keyof typeof COLOURS;
export type Face = { eyes: (typeof EYES)[number]; nose: (typeof NOSES)[number]; mouth: (typeof MOUTHS)[number]; hat: (typeof HATS)[number]; colour: Colour };
export type Professor = {
  version: 1;
  /** "Professor Isolde Crook" */
  name: string;
  /** one line on who they are, for the course page */
  about: string;
  /** how they think, explain and speak: read by Claude whenever it writes their words */
  manner: string;
  /** what they say when they are first met */
  hello: string;
  voice: string;
  face: Face;
  /** the language `hello` is in; absent for English */
  language?: Language;
};

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const one = <T extends string>(v: unknown, of: readonly T[]): T => (of.includes(v as T) ? (v as T) : of[0]);

/** Whatever the file or Claude holds, as a professor; null if it is not one. */
export function readProfessor(raw: unknown): Professor | null {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const f = (o.face && typeof o.face === "object" ? o.face : {}) as Record<string, unknown>;
  const name = str(o.name, 60).replace(/[<>*_`=|[\]]/g, "");
  const manner = str(o.manner, 1500);
  if (!name || !manner) return null;
  return {
    version: 1,
    name,
    about: str(o.about, 240),
    manner,
    hello: str(o.hello, 400),
    voice: voiceOf({ voice: String(o.voice) }),
    face: { eyes: one(f.eyes, EYES), nose: one(f.nose, NOSES), mouth: one(f.mouth, MOUTHS), hat: one(f.hat, HATS), colour: one(f.colour, Object.keys(COLOURS) as Colour[]) },
    ...(readLanguage(o.language) === "en" ? {} : { language: readLanguage(o.language) }),
  };
}

/** What fits on a pen or a button: "Professor Crook". */
export function shortName(p: Pick<Professor, "name">): string {
  const w = p.name.split(" ");
  return w.length > 2 ? `${/^(professor|doctor|dr\.?|dame|sir|master|madam|brother|sister)$/i.test(w[0]) ? `${w[0]} ` : ""}${w[w.length - 1]}` : p.name;
}

/** The nearest face to the one wanted that no other professor has: another hat for choice, and another colour. */
export function ownFace(want: Face, others: Face[]): Face {
  const free = <T extends string>(all: readonly T[], mine: T, used: T[]) => (used.includes(mine) ? all.find((x) => !used.includes(x)) || mine : mine);
  const f: Face = { ...want, hat: free(HATS, want.hat, others.map((o) => o.hat)), colour: free(Object.keys(COLOURS) as Colour[], want.colour, others.map((o) => o.colour)) };
  const look = (x: Face) => [x.eyes, x.nose, x.mouth, x.hat].join();
  if (!others.some((o) => look(o) === look(f))) return f;
  for (const hat of [f.hat, ...HATS]) for (const nose of NOSES) for (const eyes of EYES) if (!others.some((o) => look(o) === look({ ...f, hat, nose, eyes }))) return { ...f, hat, nose, eyes };
  return f;
}
