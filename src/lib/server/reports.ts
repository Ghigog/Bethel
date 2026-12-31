import { getDb } from "./db";
import { getCourse, getLesson } from "./vault";
import { REPORT_MAX, SLIPS_MAX, withoutSecrets, type Report, type Slip } from "../report";
import { tr } from "../i18n";

/* Problems students report, kept in app.db for whoever looks after Bethel. Nothing that writes, teaches or examines
   may read them: only the Reports page does. */

const cut = (v: unknown, n: number) => (typeof v === "string" ? withoutSecrets(v.trim()).slice(0, n) : "");

/** The lesson and course a page belongs to, read from its address. */
function placeOf(page: string): { lesson: string | null; place: string } {
  try {
    const u = new URL(page, "http://bethel");
    const [room, ...rest] = u.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    if (room === "lesson" || room === "viva") {
      const f = getLesson(rest.join("/"));
      if (f) return { lesson: f.lesson.id, place: `${f.course.name} · Module ${f.module.numeral} · Lesson ${f.lesson.number}: ${f.lesson.title}` };
    }
    const slug = room === "capstone" ? rest[0] : u.searchParams.get("course");
    return { lesson: null, place: (slug && getCourse(slug)?.name) || "" };
  } catch {
    // a report is worth keeping even when its address, or the vault, can't be read
    return { lesson: null, place: "" };
  }
}

export function saveReport(b: Record<string, unknown>, browser = ""): number {
  const text = cut(b.text, REPORT_MAX);
  if (!text) throw new Error(tr("Say what went wrong first."));
  const page = cut(b.page, 500);
  const slips: Slip[] = (Array.isArray(b.slips) ? b.slips : [])
    .slice(-SLIPS_MAX)
    .map((s) => ({ at: cut(s?.at, 30), text: cut(s?.text, 600), from: cut(s?.from, 300) }))
    .filter((s) => s.text);
  const { lesson, place } = placeOf(page);
  const r = getDb()
    .prepare(`INSERT INTO reports (at, text, page, view, lesson, place, slips, browser) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(new Date().toISOString(), text, page, cut(b.view, 200), lesson, place, JSON.stringify(slips), cut(browser, 300));
  return Number(r.lastInsertRowid);
}

/** Every report, the ones still to deal with first and the newest first in each. */
export function listReports(): Report[] {
  return (getDb().prepare(`SELECT * FROM reports ORDER BY done, id DESC`).all() as (Omit<Report, "slips" | "done"> & { slips: string; done: number })[]).map((r) => ({ ...r, slips: JSON.parse(r.slips) as Slip[], done: !!r.done }));
}

export function openReports(): number {
  return (getDb().prepare(`SELECT COUNT(*) AS n FROM reports WHERE done = 0`).get() as { n: number }).n;
}

export function markReport(id: number, done: boolean) {
  if (!getDb().prepare(`UPDATE reports SET done = ? WHERE id = ?`).run(done ? 1 : 0, id).changes) throw new Error(tr("That report isn't there."));
}
