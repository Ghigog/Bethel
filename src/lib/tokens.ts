/** Tokens a lesson used, by step: read for the first time, read again from Claude's cache, and written (thinking included). */
export type LessonTokens = { total: number; steps: { step: string; fresh: number; again: number; written: number }[] };

const NAMES: Record<string, string> = { lesson: "Lesson", grandChallenge: "Lesson and exercise", exercise: "Exercise", board: "Whiteboard", lecture: "Lecture", professor: "Professor", viva: "Viva Voce" };
export const stepName = (step: string) => NAMES[step] || step;

/** 940, 12.3k, 184k, 1.2M */
export function shortCount(n: number): string {
  if (n < 1000) return String(n);
  const [v, unit] = n < 999_500 ? [n / 1000, "k"] : [n / 1_000_000, "M"];
  return `${v < 99.95 ? +v.toFixed(1) : Math.round(v)}${unit}`;
}
