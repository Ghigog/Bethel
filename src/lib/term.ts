/** One pill on the strip at the top of the Study: work done, a session to come, or a course at rest. */
export type TermPill = {
  key: string;
  kind: "done" | "session" | "rest";
  date: string;
  slug: string;
  /** the stop on the course's progress bar it belongs to (`m2`, `capstone`), when it belongs to one */
  stop: string | null;
  course: string;
  color: string;
  icon: string;
  title: string;
  what: string;
};

/** Sent to the course's progress bar when a pill is tapped for the course already on screen, so it opens on that stop. */
export const STOP_EVENT = "gu-stop";
