/* Local-date helpers. Dates are plain YYYY-MM-DD strings in the server's time zone. */

export function ymd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseYmd(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s: string, n: number): string {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseYmd(b).getTime() - parseYmd(a).getTime()) / 86400000);
}

export function weekday(s: string): number {
  return parseYmd(s).getDay();
}

export const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const DAY_LETTER = ["S", "M", "T", "W", "T", "F", "S"];
export const DAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function niceDate(s: string): string {
  const d = parseYmd(s);
  return `${DAY_SHORT[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
}

/** "4:00 – 5:20 pm", or "11:30 am – 12:50 pm" when the session crosses noon. */
export function studySpan(start: number, dur: number): string {
  const end = (start + dur) % (24 * 60);
  const a = clock(start);
  const b = clock(end);
  return a.half === b.half ? `${a.t} – ${b.t} ${b.half}` : `${a.t} ${a.half} – ${b.t} ${b.half}`;
}

function clock(m: number) {
  const h = Math.floor(m / 60) % 24;
  const mm = m % 60;
  return { t: `${h % 12 || 12}:${String(mm).padStart(2, "0")}`, half: h < 12 ? "am" : "pm" };
}

/** A calendar quarter as one number, so the one after is always +1: 2026 Q4 is 2026 * 4 + 3. */
export function quarterOf(s: string): number {
  const d = parseYmd(s);
  return d.getFullYear() * 4 + Math.floor(d.getMonth() / 3);
}

/** "Oct – Dec 2026" */
export function quarterName(q: number): string {
  const m = (q % 4) * 3;
  return `${MONTHS[m].slice(0, 3)} – ${MONTHS[m + 2].slice(0, 3)} ${Math.floor(q / 4)}`;
}
