import type { Kind } from "./board/spec";
import { msg } from "./i18n";

/* How long a lesson really takes, part by part: each slide of the lecture, each section of the board, each question of the
   Viva Voce. Counted by Bethel from what happens on the page. The student is never asked, and Claude is never told. Pure. */

/** No sign of the student for this long, and they are taken to have gone: none of the quiet counts then. */
export const AWAY_MS = 5 * 60_000;
/** A longer gap between two looks at the clock than this means that the computer slept. */
const GAP_MS = 5_000;

/** Where the student is. `id` is null when the time is not theirs (the professor is reading an answer).
 *  `live`: the lecture is being played, which needs no hand on the mouse. */
export type At = { id: string | null; live?: boolean };

/** Adds up active time, part by part. A quiet spell counts once the student stirs again (they were reading, or
 *  thinking) and is thrown away when they don't. */
export class Meter {
  private sure = new Map<string, number>();
  private quiet = new Map<string, number>();
  private stirred: number;
  private last: number;

  constructor(now: number) {
    this.stirred = this.last = now;
  }

  /** A look at the clock, about once a second. */
  tick(now: number, at: At) {
    const dt = now - this.last;
    this.last = now;
    if (!(dt > 0)) return;
    if (dt > GAP_MS) return this.leave(now); // asleep: whoever comes back starts afresh
    if (at.live) {
      this.keep();
      this.stirred = now;
      if (at.id) add(this.sure, at.id, dt);
    } else if (now - this.stirred > AWAY_MS) this.quiet.clear();
    else if (at.id) add(this.quiet, at.id, dt);
  }

  /** The student did something: moved the mouse, typed, scrolled. */
  stir(now: number) {
    // (a computer that slept is noticed here when it is the hand that wakes it)
    if (now - this.last > GAP_MS || now - this.stirred > AWAY_MS) return this.leave(now);
    this.keep();
    this.stirred = now;
  }

  /** The time so far, handed over once. */
  take(): Record<string, number> {
    const out = Object.fromEntries(this.sure);
    this.sure.clear();
    return out;
  }

  private keep() {
    for (const [id, ms] of this.quiet) add(this.sure, id, ms);
    this.quiet.clear();
  }
  private leave(now: number) {
    this.quiet.clear();
    this.stirred = this.last = now;
  }
}

const add = (m: Map<string, number>, id: string, ms: number) => void m.set(id, (m.get(id) || 0) + ms);

/** The part of a Viva Voce a question is: its follow-up is counted apart. */
export function questionPart(v: { id: string; status: string; current: number; questions: { followUp: string | null }[] }): string | null {
  const q = v.status === "open" ? v.questions[v.current] : null;
  return q ? `viva:${v.id}:${v.current + 1}${q.followUp ? ":more" : ""}` : null;
}

/* ---------- kinds of part ---------- */

export type PartKind = "lecture" | "reading" | "briefing" | "friction" | "exercise" | "evidence" | "board" | "stress" | "probe" | "more" | Kind;
export const KIND_NAMES: Record<PartKind, string> = {
  lecture: msg("Lecture slide"),
  reading: msg("Reading the lesson"),
  briefing: msg("Briefing"),
  friction: msg("Socratic Friction"),
  exercise: msg("Exercise text"),
  evidence: msg("Writing up the work"),
  board: msg("Whole board, no one section"),
  stress: msg("Viva: stress test"),
  probe: msg("Viva: Socratic probe"),
  more: msg("Viva: follow-up"),
  instruction: msg("Board: directions"),
  checklist: msg("Board: checklist"),
  excerpt: msg("Board: marked-up passage"),
  slots: msg("Board: short answers"),
  prediction: msg("Board: prediction"),
  statement: msg("Board: short statement"),
  writing: msg("Board: long writing"),
  table: msg("Board: table"),
  trials: msg("Board: trials"),
  photos: msg("Board: photographs"),
  drawing: msg("Board: drawing"),
  figure: msg("Board: pieces to move"),
  cards: msg("Board: cards to arrange"),
  map: msg("Board: map"),
};

export type PartTime = { lesson: string; part: string; kind: PartKind; title: string; seconds: number };
export type KindTime = { kind: PartKind; name: string; parts: number; typical: number; longest: PartTime; total: number };

export function median(ns: number[]): number {
  const s = [...ns].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return !s.length ? 0 : s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** The kinds of part, the slowest first. The typical time is the median, so one odd part does not move it. */
export function byKind(times: PartTime[]): KindTime[] {
  const groups = new Map<PartKind, PartTime[]>();
  for (const t of times) groups.set(t.kind, [...(groups.get(t.kind) || []), t]);
  return [...groups]
    .map(([kind, ts]) => ({
      kind,
      name: KIND_NAMES[kind] || kind,
      parts: ts.length,
      typical: median(ts.map((t) => t.seconds)),
      longest: ts.reduce((a, b) => (b.seconds > a.seconds ? b : a)),
      total: ts.reduce((n, t) => n + t.seconds, 0),
    }))
    .sort((a, b) => b.typical - a.typical);
}

/* ---------- pace ---------- */

/** A passed lesson, measured from its beginning. */
export type Measured = { hours: number; seconds: number; /** some of its work is done away from the screen, where Bethel can't see it */ away: boolean };

const LESSONS = 5;
/** With fewer lessons than this, one odd one would decide the pace by itself. */
export const PACE_FROM = 3;

/** Real time against the estimates: the median of the last five lessons, or null until there are three. A lesson with work
 *  away from the screen can show that more time is needed, but never that less is. */
export function paceOf(lessons: Measured[]): number | null {
  const ratios = lessons
    .filter((l) => l.hours > 0 && l.seconds > 0)
    .slice(-LESSONS)
    .map((l) => Math.min(3, Math.max(l.away ? 1 : 0.5, l.seconds / 3600 / l.hours)));
  return ratios.length < PACE_FROM ? null : +median(ratios).toFixed(2);
}

/** A lesson's hours at the student's pace, to the quarter hour. */
export const hoursAt = (hours: number, pace: number | null) => (pace === null ? hours : Math.max(0.5, Math.round(hours * pace * 4) / 4));

/** 45 s, 12 min, 1 h 05 */
export function spell(seconds: number): string {
  if (seconds < 59.5) return `${Math.round(seconds)} s`;
  const m = Math.round(seconds / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}
