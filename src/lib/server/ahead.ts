import { unlockModule, writeNextLesson } from "./generate";
import { aheadKey, clearJob, getJob, startJob, unlockKey } from "./jobs";
import { getCourse, Module } from "./vault";

/* Lessons are written just ahead of the student: a module opens with its outline and first lesson, and from then on
   there are always two lessons ready that have not been passed. Passing Lesson 1 has Lesson 3 written, passing Lesson 2
   has Lesson 4, and so on. A course left part way costs nothing more. */

/** Lessons kept ready beyond those passed. */
const READY = 2;

/** How many lessons of the outline should be written now. */
export function lessonsDue(mod: Module): number {
  if (!mod.lessons.length) return 0; // not opened yet: unlocking writes the first
  const passed = mod.lessons.filter((l) => l.completed).length;
  return Math.min(mod.planned.length, Math.max(0, passed + READY - mod.lessons.length));
}

/** Write the lessons that are due, in the background, one after another. Does nothing if none is, or if they are
 *  already being written: a run looks again after each lesson, so it picks up one that falls due meanwhile. */
export function writeAhead(slug: string, moduleNumber: number) {
  const due = () => {
    const mod = getCourse(slug)?.modules.find((m) => m.number === moduleNumber);
    return mod ? lessonsDue(mod) : 0;
  };
  const key = aheadKey(slug, moduleNumber);
  if (getJob(key)?.status === "running" || !due()) return;
  clearJob(key);
  startJob(key, async (send) => {
    while (due()) {
      await writeNextLesson(slug, moduleNumber, (e) => send(e));
      send({ type: "written" });
    }
  });
}

/** Open a module in the background: its outline and first lesson, and then the ones due after it. */
export function startUnlock(slug: string, n: number) {
  const key = unlockKey(slug, n);
  clearJob(key);
  startJob(key, async (send) => {
    await unlockModule(slug, n, (e) => send(e));
    writeAhead(slug, n);
    const mod = getCourse(slug)!.modules.find((m) => m.number === n)!;
    return { module: n, lessons: mod.lessons.map((l) => ({ id: l.id, title: l.title, hours: l.hours })) };
  });
}
