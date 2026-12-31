import type { PartKind } from "../times";
import { readSpec } from "./board";
import { getDb } from "./db";
import { nowTs } from "./events";
import { readLecture } from "./lecture";
import { getLesson, type Lesson } from "./vault";
import { getViva, vivaSubject } from "./viva";
import { msg } from "../i18n";

/* Keeps what the page counted (see lib/times.ts), part by part. The page says only which part and how many seconds;
   what kind of part it is, and its name, are read here from the lesson itself. */

/** The most one report can hold for all its parts together: pages report far more often than this. */
const MOST_S = 120;

function partOf(lessonId: string, lesson: Lesson | null, part: string): { kind: PartKind; title: string } | null {
  const viva = part.match(/^viva:([\w-]+):(\d+)(:more)?$/);
  if (viva) {
    const v = getViva(viva[1]);
    const q = v?.state.lessonId === lessonId ? v.state.questions[Number(viva[2]) - 1] : null;
    return q ? { kind: viva[3] ? "more" : q.kind, title: q.title } : null;
  }
  if (part === "evidence") return { kind: "evidence", title: msg("Evidence of work") };
  if (!lesson) return null;
  const slide = part.match(/^lecture:(\d+)$/);
  if (slide) {
    const title = readLecture(lesson)?.slides[Number(slide[1]) - 1];
    return title === undefined ? null : { kind: "lecture", title };
  }
  if (part === "reading") return { kind: "reading", title: msg("The lesson's text") };
  if (part === "briefing") return { kind: "briefing", title: msg("Briefing") };
  if (part === "friction") return { kind: "friction", title: msg("Socratic Friction") };
  if (part === "exercise") return { kind: "exercise", title: msg("The exercise") };
  if (part === "board") return { kind: "board", title: msg("The whole board") };
  const s = readSpec(lesson)?.sections.find((x) => x.id === part);
  return s ? { kind: s.kind, title: s.title } : null;
}

/** Add what a page counted. `whole`: the page was opened on a lesson nobody had touched. */
export function addTimes(lessonId: string, parts: Record<string, unknown>, whole: boolean): boolean {
  const lesson = getLesson(lessonId)?.lesson ?? null;
  if (!lesson && !vivaSubject(lessonId)) return false;
  const given = Object.entries(parts).filter((p): p is [string, number] => typeof p[1] === "number" && p[1] > 0 && Number.isFinite(p[1]));
  const sum = given.reduce((n, [, s]) => n + s, 0);
  const k = sum > MOST_S ? MOST_S / sum : 1;
  const db = getDb();
  const now = nowTs();
  // looking back at a lesson already passed is kept apart: it says nothing about how long the lesson took
  const again = lesson?.completed ? 1 : 0;
  const begin = db.prepare(`INSERT OR IGNORE INTO timed_lessons (lesson, whole) VALUES (?, ?)`);
  const add = db.prepare(`INSERT INTO times (lesson, part, again, kind, title, seconds, first, last) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (lesson, part, again) DO UPDATE SET seconds = seconds + excluded.seconds, kind = excluded.kind, title = excluded.title, last = excluded.last`);
  db.transaction(() => {
    for (const [part, seconds] of given) {
      const what = partOf(lessonId, lesson, part);
      if (!what) continue;
      begin.run(lessonId, whole && !again ? 1 : 0);
      add.run(lessonId, part, again, what.kind, what.title, seconds * k, now, now);
    }
  })();
  return true;
}
