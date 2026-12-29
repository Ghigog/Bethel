import { AsyncLocalStorage } from "node:async_hooks";
import { getDb } from "./db";
import { nowTs } from "./events";
import type { Step } from "./models";
import type { LessonTokens } from "../tokens";

/* What each request to Claude used, in tokens, kept so the student can see what a lesson took to make. */

/** One answer's tokens, as Claude counts them. `input` is what was read fresh; what was read again from its cache, or
 *  stored there for next time, is counted apart. `output` includes its thinking. */
export type Used = { model: string; input: number; cacheRead: number; cacheWrite: number; output: number };

const at = new AsyncLocalStorage<string>();

/** Count every request made inside `work` towards this place: a lesson ("weaving/i/1"), a module ("weaving/i"), a
 *  Capstone or a course. */
export function countFor<T>(place: string, work: () => Promise<T>): Promise<T> {
  return at.run(place, work);
}

/** Keeps the count for one step, wherever it is being done now. Never throws: a count is not worth losing a lesson for. */
export function counter(step: Step): (used: Used[]) => void {
  const place = at.getStore() ?? null;
  return (used) => {
    try {
      const add = getDb().prepare(`INSERT INTO usage (ts, place, step, model, input, cache_read, cache_write, output) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
      for (const u of used) if (u.input + u.cacheRead + u.cacheWrite + u.output > 0) add.run(nowTs(), place, step, u.model, u.input, u.cacheRead, u.cacheWrite, u.output);
    } catch (e) {
      console.error("The tokens of a request were not saved:", (e as Error).message);
    }
  };
}

/** Everything one lesson has used so far, step by step in the order they were first done. Null when nothing was counted. */
export function lessonTokens(lessonId: string): LessonTokens | null {
  const steps = getDb()
    .prepare(`SELECT step, SUM(input + cache_write) AS fresh, SUM(cache_read) AS again, SUM(output) AS written FROM usage WHERE place = ? GROUP BY step ORDER BY MIN(id)`)
    .all(lessonId) as LessonTokens["steps"];
  return steps.length ? { steps, total: steps.reduce((n, s) => n + s.fresh + s.again + s.written, 0) } : null;
}
