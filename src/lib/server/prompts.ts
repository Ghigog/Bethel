import fs from "node:fs";
import path from "node:path";
import { type Language, LANGUAGES } from "../language";
import { cleanPlace, getSettings } from "./settings";

/**
 * The teaching prompts are the vault's originals, word for word (prompts/original, copied from
 * 02_Prompts, 01_Templates and 04_Documentation). The only additions are a short adapter that explains
 * how the app handles files instead of the AI, a note on where the student lives, and, for a student who does not learn in
 * English, a note on the language to write in. Nothing in the originals is trimmed or rewritten.
 */

const DIR = path.join(process.cwd(), "prompts");
const read = (...p: string[]) => fs.readFileSync(path.join(DIR, ...p), "utf8").trim();

export type Phase = "architectus" | "protocolus" | "exercitium" | "viva";

const ORIGINAL: Record<Phase, { prompt: string; template: string }> = {
  architectus: { prompt: "1. ARCHITECTUS.md", template: "Grand Syllabus Template.md" },
  protocolus: { prompt: "2. PROTOCOLUS.md", template: "Lesson Template.md" },
  exercitium: { prompt: "3. EXERCITIUM.md", template: "Excercise Template.md" },
  viva: { prompt: "4. VIVA VOCE.md", template: "Viva Voce Template.md" },
};

const APP_NOTE = `## How this runs inside the app

The prompt above was written for an AI working directly inside the student's Obsidian vault. Here, the Benedictine
Bethel app does the file handling: it finds the course, reads the files you need and gives them to you, applies the
template's frontmatter, and saves what you write in the right place. So ignore only the instructions about finding
folders, creating, appending to or editing files, and using tools. Everything else in the prompt applies in full: the
structure, every section, the callouts, the LaTeX, the tone and the constraints. The template, the Obsidian Structure
Reference Guide and the method document are included below because the original prompt refers to them.`;

/** Where the student lives (Settings), and how to teach for it. Without a place, Claude must not assume one. */
export function placeNote(place: string): string {
  const p = cleanPlace(place);
  return [
    read("adapters", "place.md"),
    p
      ? `<student_place note="where the student lives, in their own words">\n${p}\n</student_place>\n\nWork out its hemisphere, approximate latitude, altitude and climate yourself. When a Lab map is about the place where the student lives, it can open there instead of at 0, 0.`
      : "The student has not said where they live. Do not assume a hemisphere, a climate or a country: teach what holds everywhere, show how the answer changes with latitude and climate, and have the student work it out for their own place.",
  ].join("\n\n");
}

/** What to write in (Settings). Nothing for English, the language of the prompts themselves. `shape` adds the words of a file
 *  that must stay in English because the app reads it by them. */
function languageNote(language: Language, shape: boolean): string[] {
  if (language === "en") return [];
  return [read("adapters", "language.md"), read("adapters", `language-${language}.md`), ...(shape ? [read("adapters", "language-shape.md")] : [])].map((t) => t.replaceAll("{language}", LANGUAGES[language].prompt));
}

/** `language`: the lesson's own where one is being added to; else what the student has chosen. */
export function systemPrompt(phase: Phase, language: Language = getSettings().language): string {
  const o = ORIGINAL[phase];
  return [
    read("original", o.prompt),
    APP_NOTE,
    `<method_document name="Process for Experiential Pedagogy">\n${read("original", "Process for Experiential Pedagogy.md")}\n</method_document>`,
    `<template name="${o.template.replace(/\.md$/, "")}">\n${read("original", o.template)}\n</template>`,
    `<reference name="Obsidian Structure Reference Guide">\n${read("original", "Obsidian Structure Reference Guide.md")}\n</reference>`,
    placeNote(getSettings().place),
    `## Output for the app\n\n${read("adapters", `${phase}.md`)}`,
    ...languageNote(language, true),
  ].join("\n\n");
}

/** A finished lesson from the vault (Civilization, Module I, Lesson 1, with its Exercise I): the house standard. */
export function exampleLessonFile(): string {
  return read("examples", "lesson.md");
}

export function exampleVivaFile(): string {
  return read("examples", "viva.md");
}

/** Appointing a course's professor. Bethel's own, with no original in the vault. */
export function professorPrompt(language: Language = getSettings().language): string {
  return [`# The professor\n\n${read("adapters", "professor.md")}`, ...languageNote(language, false)].join("\n\n");
}

/** The professor at the whiteboard. Bethel's own, with no original in the vault: it teaches nothing the lesson does not. */
export function lecturePrompt(language: Language = "en"): string {
  const note = languageNote(language, false);
  if (note.length)
    note.push(
      `The professor speaks ${LANGUAGES[language].prompt}, and so do the slides' titles and every word the pen writes. The voice is a ${LANGUAGES[language].prompt} one: \`say\` is for names and foreign words it would mangle, each respelled as ${LANGUAGES[language].prompt} spells its sounds. Drawing commands and their colours stay in English, with a point for decimals.`,
    );
  return [`# The lecture\n\n${read("adapters", "lecture.md")}`, ...note].join("\n\n");
}
