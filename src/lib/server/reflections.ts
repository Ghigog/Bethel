import path from "node:path";
import { ymd } from "../dates";
import { fileExists, Lesson, readFile, writeFile } from "./vault";
import { msg, tr } from "../i18n";

/* The closing reflection. After a session the Reading Room asks one question, and whatever the
   student writes is kept beside the lesson as "Lesson N - Reflections.md", so it exports with the
   vault and the Examiner can read it at the Viva Voce. It is never required and earns nothing. */

export const CLOSING_QUESTION = msg("What did you learn today, and where did you fall short?");

export type Reflection = { date: string; after: "read" | "exercise"; text: string };

export function reflectionsPath(lesson: Lesson): string {
  return `${path.posix.dirname(lesson.path)}/Lesson ${lesson.number} - Reflections.md`;
}

const LINE = /^- \*\*(\d{4}-\d{2}-\d{2})\*\* \((after reading|after the exercise)\): (.*)$/;

export function parseReflections(md: string): Reflection[] {
  const out: Reflection[] = [];
  for (const l of md.split(/\r?\n/)) {
    const m = l.match(LINE);
    if (m) out.push({ date: m[1], after: m[2] === "after reading" ? "read" : "exercise", text: m[3] });
  }
  return out;
}

export function lessonReflections(lesson: Lesson): Reflection[] {
  const rel = reflectionsPath(lesson);
  return fileExists(rel) ? parseReflections(readFile(rel)) : [];
}

export function addReflection(lesson: Lesson, after: "read" | "exercise", text: string, today = ymd(new Date())): Reflection {
  const clean = text.replace(/\s+/g, " ").trim().slice(0, 1000);
  if (!clean) throw new Error(tr("Write a line first."));
  const rel = reflectionsPath(lesson);
  const head = `# Reflections\n\n> [!question] ${CLOSING_QUESTION}\n> Lesson ${lesson.number}: ${lesson.title}\n`;
  const current = fileExists(rel) ? readFile(rel).trimEnd() : head;
  writeFile(rel, `${current}\n- **${today}** (${after === "read" ? "after reading" : "after the exercise"}): ${clean}\n`);
  return { date: today, after, text: clean };
}
