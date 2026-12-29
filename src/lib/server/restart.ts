import { startUnlock } from "./ahead";
import { claudeReady } from "./claude";
import { getDb } from "./db";
import { aheadKey, clearJob, getJob, unlockKey } from "./jobs";
import { asideName } from "./update";
import { getCourse, listCourses, renamePath } from "./vault";

/*
 * Starting a module again from its outline, when the student asks for it. Never run by the app itself.
 *
 * - The old module folder (lessons, boards, Viva notes, Reflections) is set aside whole, under a name the course map
 *   doesn't read. Nothing is deleted.
 * - A lesson is known by its place in the course ("weaving/i/1"), so the new Lesson 1 would inherit what the student did on
 *   the old one. The old history moves to a name of its own ("weaving/i/1 (before …)"): the days studied still count,
 *   and the new lesson starts unread.
 * - Refused once a lesson of the module is passed: that is examined work.
 */

/** The one course whose name holds these words, whatever the case. */
export function findCourse(words: string) {
  const w = words.trim().toLowerCase();
  const hits = w ? listCourses().filter((c) => c.name.toLowerCase().includes(w)) : [];
  if (hits.length !== 1) throw new Error(`${hits.length} courses match that name; exactly one must.`);
  return hits[0];
}

/** Set the module aside. Returns the folder it is kept in and how many lessons it held. */
export function setModuleAside(slug: string, moduleNumber: number, when = new Date()): { aside: string; lessons: number } {
  const course = getCourse(slug);
  const mod = course?.modules.find((m) => m.number === moduleNumber);
  if (!course || !mod?.dir || !mod.lessons.length) throw new Error("This module has no lessons to set aside.");
  if (mod.lessons.some((l) => l.completed)) throw new Error("A lesson of this module is already passed, so it stays as it is.");
  for (const key of [unlockKey(slug, moduleNumber), aheadKey(slug, moduleNumber)]) {
    if (getJob(key)?.status === "running") throw new Error("This module is being written at the moment.");
    clearJob(key);
  }
  const name = asideName(mod, when);
  const aside = `${course.dir}/${name}`;
  const suffix = name.slice(name.indexOf(" ("));
  const db = getDb();
  db.transaction(() => {
    for (const l of mod.lessons) {
      const old = l.id + suffix;
      db.prepare(`UPDATE events SET lesson = ? WHERE lesson = ?`).run(old, l.id);
      db.prepare(`UPDATE usage SET place = ? WHERE place = ?`).run(old, l.id);
      db.prepare(`UPDATE times SET lesson = ? WHERE lesson = ?`).run(old, l.id);
      db.prepare(`UPDATE timed_lessons SET lesson = ? WHERE lesson = ?`).run(old, l.id);
      db.prepare(`UPDATE viva_sessions SET lesson = ? WHERE lesson = ?`).run(old, l.id);
      // blind spots a later Viva marked as resolved are named by lesson too
      db.prepare(`UPDATE events SET meta = replace(meta, ?, ?) WHERE type = 'viva' AND meta IS NOT NULL`).run(JSON.stringify(l.id), JSON.stringify(old));
    }
    // last, so that if the folder can't be moved the history stays as it was
    renamePath(mod.dir!, aside);
  })();
  return { aside, lessons: mod.lessons.length };
}

/** Set the module aside and write it again: its outline, then lessons just ahead of the student. */
export function restartModule(slug: string, moduleNumber: number) {
  if (!claudeReady()) throw new Error("Claude is not set up, so nothing could be written.");
  const kept = setModuleAside(slug, moduleNumber);
  startUnlock(slug, moduleNumber);
  return kept;
}
