import fs from "node:fs";
import type { Section } from "../board/spec";
import { type Measured, type PartTime, paceOf } from "../times";
import { boardPath, readSpec } from "./board";
import { getDb } from "./db";
import { type GameEvent, lessonEvents } from "./events";
import { safeVaultPath } from "./paths";
import type { Course, Lesson } from "./vault";

/* What was counted of the student's time (kept by meter.ts), and the pace that follows from it. */

/** Work of these kinds is done, at least in part, away from the screen. */
const AWAY: Section["kind"][] = ["checklist", "trials", "photos"];

/** Nothing has been done on a lesson yet, so what is counted from now on is the whole of it. */
export function untouched(lesson: Pick<Lesson, "id" | "path" | "completed">): boolean {
  return !lesson.completed && !fs.existsSync(safeVaultPath(boardPath(lesson))) && !lessonEvents(lesson.id).length;
}

/** Every part measured while its lesson was being worked, in the order they were first come to. */
export function allTimes(): PartTime[] {
  return getDb().prepare(`SELECT lesson, part, kind, title, seconds FROM times WHERE again = 0 ORDER BY first, rowid`).all() as PartTime[];
}

/** The lessons measured from their very beginning. */
export function wholeLessons(): Set<string> {
  return new Set((getDb().prepare(`SELECT lesson FROM timed_lessons WHERE whole = 1`).all() as { lesson: string }[]).map((r) => r.lesson));
}

const workedAway = (l: Lesson) => {
  const spec = l.board ? readSpec(l) : null;
  // without a board there is no telling where the exercise is done
  return !spec || spec.sections.some((s) => AWAY.includes(s.kind) || s.waitMinutes > 0);
};

/** Each course's pace, from the lessons passed in it, in the order they were passed. */
export function paces(courses: Course[], events: GameEvent[]): Map<string, number | null> {
  const spent = new Map<string, number>();
  for (const t of allTimes()) spent.set(t.lesson, (spent.get(t.lesson) || 0) + t.seconds);
  const whole = wholeLessons();
  const passed = new Map<string, number>();
  events.forEach((e, i) => e.type === "viva" && e.lesson && e.meta?.verdict !== "Re-examine" && passed.set(e.lesson, i));
  return new Map(
    courses.map((c) => {
      const done: Measured[] = c.modules
        .flatMap((m) => m.lessons)
        .filter((l) => l.completed && passed.has(l.id) && whole.has(l.id) && spent.has(l.id))
        .sort((a, b) => passed.get(a.id)! - passed.get(b.id)!)
        .map((l) => ({ hours: l.hours, seconds: spent.get(l.id)!, away: workedAway(l) }));
      return [c.name, paceOf(done)];
    }),
  );
}
