/* A problem the student reports: their words, where they were, and what had just gone wrong. It is kept on Bethel's own
   server for whoever looks after Bethel to read, and goes nowhere else: no prompt reads it, and it never changes how a
   course is taught. */

/** Something that went wrong: when (ISO), what it said, and where it came from (an address, or "on screen"). */
export type Slip = { at: string; text: string; from: string };

export type Report = {
  id: number;
  /** ISO, UTC */
  at: string;
  text: string;
  /** the page's address, as "/lesson/pottery/i/2" */
  page: string;
  /** what was open on that page, as "Slide: The firing"; may be empty */
  view: string;
  lesson: string | null;
  /** the lesson or course in words, as it was called then */
  place: string;
  slips: Slip[];
  browser: string;
  done: boolean;
};

export const REPORT_MAX = 4000;
export const SLIPS_MAX = 10;

/** Keys and tokens never belong in a report, whatever an error message or a pasted note says. */
export function withoutSecrets(s: string): string {
  return s.replace(/sk-ant-[\w-]+/g, "sk-ant-…");
}
