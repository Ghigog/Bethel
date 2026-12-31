import fs from "node:fs";
import path from "node:path";
import { COURSES, safeVaultPath, vaultDir } from "./paths";
import { asDate, asNumber, parseDoc, setField, wikiTarget } from "./frontmatter";
import { fromRoman, toRoman } from "./roman";
import { parseRecovery } from "../recovery";
import { tr } from "../i18n";

export type Verdict = "Pass with Distinction" | "Pass" | "Re-examine";

export type Lesson = {
  id: string; // courseSlug/moduleNumeral/lessonNumber
  course: string;
  courseSlug: string;
  module: number;
  numeral: string;
  number: number;
  title: string;
  path: string; // vault-relative
  hours: number;
  deadline: string | null;
  completed: boolean;
  image: string | null;
  board: boolean; // the Lab is done on a whiteboard kept beside the lesson (lessons written since the board exists)
  exerciseCount: number;
  vivaPath: string | null;
  verdict: Verdict | null;
  recoveryHours: number | null; // the lesson's Recovery Period, before the next lesson
  recoveryText: string | null;
};

/** One line of a module's References in the syllabus: an Obsidian checkbox. "aside" is `- [-]`, a source you cannot get hold of. */
export type Reference = { index: number; text: string; state: "open" | "read" | "aside"; line: number };

/** A lesson the module's outline holds that has not been written yet. */
export type PlannedLesson = { number: number; title: string; hours: number; tags: string[]; focus: string; brief: string };

export type Module = {
  number: number;
  numeral: string;
  title: string;
  subtitle: string;
  anchor: string;
  challenge: string;
  heuristic: string;
  /** what to get hold of for this module (Markdown list), from its `### Apparatus`; empty in syllabi written before modules had one */
  apparatus: string;
  references: Reference[];
  lessons: Lesson[];
  /** the rest of the outline, still to be written; empty once every lesson is, and in modules written before outlines were kept */
  planned: PlannedLesson[];
  dir: string | null;
};

export type Course = {
  name: string;
  slug: string;
  dir: string;
  syllabusPath: string | null;
  totalHours: number | null;
  modules: Module[];
  capstone: string | null;
  capstoneTitle: string | null;
  capstoneVivaPath: string | null;
  capstoneVerdict: Verdict | null;
  color: string;
  icon: CourseIcon;
};

export type CourseIcon = "globe" | "flask" | "eye" | "book" | "leaf" | "compass" | "music" | "atom";

const PALETTE = ["#2FA9DE", "#8A7BDB", "#4DBE86", "#F0A040", "#E57FA0", "#3BB8B0", "#6C8EEF", "#D9A13B"];
const KNOWN: Record<string, string> = { civilization: "#2FA9DE", hierology: "#8A7BDB", alchemy: "#4DBE86" };

export function slugify(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function hash(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

export function courseColor(name: string): string {
  return KNOWN[slugify(name)] || PALETTE[hash(name) % PALETTE.length];
}

export function courseIcon(name: string, text = ""): CourseIcon {
  return iconFrom(name.toLowerCase()) || iconFrom(text.slice(0, 2000).toLowerCase()) || "book";
}

function iconFrom(t: string): CourseIcon | null {
  if (/civili|histor|empire|geograph/.test(t)) return "globe";
  if (/alchem|chem|cook|kitchen|molecul/.test(t)) return "flask";
  if (/hierolog|relig|sacred|myth|spirit|god/.test(t)) return "eye";
  if (/botan|plant|garden|ecolog/.test(t)) return "leaf";
  if (/music|sound|rhythm/.test(t)) return "music";
  if (/physic|quantum|math/.test(t)) return "atom";
  if (/architect|design|engineer/.test(t)) return "compass";
  return null;
}

function read(rel: string): string {
  return fs.readFileSync(safeVaultPath(rel), "utf8");
}

function exists(rel: string): boolean {
  return fs.existsSync(safeVaultPath(rel));
}

type SyllabusModule = Omit<Module, "lessons" | "planned" | "dir">;

/** Parse the Grand Syllabus module callouts. */
export function parseSyllabus(text: string): { modules: SyllabusModule[]; totalHours: number | null; capstone: string | null } {
  const lines = text.split(/\r?\n/);
  const modules: SyllabusModule[] = [];
  let cur: SyllabusModule | null = null;
  let section = "";
  for (let li = 0; li < lines.length; li++) {
    const raw = lines[li];
    const head = raw.match(/^>\s*\[!\w+\][-+]?\s*Module\s+([IVXLC]+|\d+)\s*[:.\-–]\s*(.+)$/i);
    if (head) {
      const num = /^\d+$/.test(head[1]) ? parseInt(head[1], 10) : fromRoman(head[1]);
      const full = head[2].trim();
      const sub = full.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
      cur = { number: num, numeral: toRoman(num), title: sub ? sub[1] : full, subtitle: sub ? sub[2] : "", anchor: "", challenge: "", heuristic: "", apparatus: "", references: [] };
      modules.push(cur);
      section = "";
      continue;
    }
    if (!cur) continue;
    if (!raw.startsWith(">")) {
      if (raw.trim() !== "") cur = null;
      continue;
    }
    const body = raw.replace(/^>\s?/, "");
    const h = body.match(/^###\s*(.+)/);
    if (h) {
      const k = h[1].toLowerCase();
      section = k.includes("anchor") ? "anchor" : k.includes("challenge") ? "challenge" : k.includes("heuristic") ? "heuristic" : k.includes("apparatus") ? "apparatus" : k.includes("reference") ? "references" : "";
      continue;
    }
    if (section === "references") {
      const r = body.match(/^\s*[-*]\s+(?:\[([ xX-])\]\s*)?(.+)$/);
      if (r) cur.references.push({ index: cur.references.length, text: r[2].trim(), state: !r[1] || r[1] === " " ? "open" : r[1] === "-" ? "aside" : "read", line: li });
      continue;
    }
    if (section === "apparatus") {
      // a list, kept as written (its indented detail lines too)
      if (body.trim()) cur.apparatus = (cur.apparatus ? cur.apparatus + "\n" : "") + body.replace(/\s+$/, "");
      continue;
    }
    if (section && body.trim()) {
      const key = section as "anchor" | "challenge" | "heuristic";
      cur[key] = (cur[key] ? cur[key] + "\n" : "") + body.trim();
    }
  }
  const tot = text.match(/Total Hours\s*\**\s*[-–:]\s*\**\s*~?\s*(\d+)/i);
  const capIdx = lines.findIndex((l) => /^#\s+The Final Capstone/i.test(l));
  let capstone: string | null = null;
  if (capIdx >= 0) {
    const rest = lines.slice(capIdx + 1);
    const end = rest.findIndex((l) => /^#\s/.test(l));
    capstone = tidyCapstone(rest.slice(0, end < 0 ? undefined : end).join("\n").trim());
  }
  return { modules, totalHours: tot ? parseInt(tot[1], 10) : null, capstone };
}

/** The body of the syllabus's `> [!quote] The Proctor's Statement` callout, as Markdown. */
export function proctorStatement(md: string): string | null {
  const lines = md.split("\n");
  const at = lines.findIndex((l) => /^>\s*\[!quote\][-+]?\s*The Proctor.s Statement/i.test(l));
  if (at < 0) return null;
  const body: string[] = [];
  for (const l of lines.slice(at + 1)) {
    if (!l.startsWith(">")) break;
    body.push(l.replace(/^>\s?/, ""));
  }
  const text = body.join("\n").trim();
  return text || null;
}

const LESSON_RE = /^Lesson\s+(\d+)\s*-\s*(.+)\.md$/i;

function readLesson(course: string, courseSlug: string, moduleNum: number, moduleDir: string, file: string, all: string[]): Lesson | null {
  const m = file.match(LESSON_RE);
  if (!m) return null;
  const title = m[2].trim();
  if (/^viva voce/i.test(title) || /^reflections$/i.test(title)) return null; // notes kept beside a lesson, not lessons
  const number = parseInt(m[1], 10);
  const rel = `${moduleDir}/${file}`;
  const text = read(rel);
  const { data, body } = parseDoc(text);
  const vivaFile = all.find((f) => new RegExp(`^Lesson\\s+${number}\\s*-\\s*Viva Voce\\.md$`, "i").test(f));
  const vivaPath = vivaFile ? `${moduleDir}/${vivaFile}` : null;
  const recovery = parseRecovery(body.split(/^#\s+Exercise\s+[IVXLC]+\b/im)[0]);
  const exerciseCount = (body.match(/^#\s+Exercise\s+[IVXLC]+\b/gim) || []).length;
  return {
    id: `${courseSlug}/${toRoman(moduleNum).toLowerCase()}/${number}`,
    course,
    courseSlug,
    module: moduleNum,
    numeral: toRoman(moduleNum),
    number,
    title,
    path: rel,
    hours: asNumber(data["total time (hrs)"]) ?? 2,
    deadline: asDate(data.deadline),
    completed: data.completed === true || String(data.completed).toLowerCase() === "true",
    image: wikiTarget(data.image),
    board: data.board === true || String(data.board).toLowerCase() === "true",
    exerciseCount,
    vivaPath,
    verdict: vivaPath ? parseVerdict(read(vivaPath)) : null,
    recoveryHours: recovery ? recovery.hours : null,
    recoveryText: recovery ? recovery.text : null,
  };
}

/** The module's outline, kept beside its lessons: they are written from it one at a time, as the student reaches them. */
const OUTLINE = "Lesson Map.json";

/** Every lesson of the module's outline, written or not. Empty if the module has none. */
export function readOutline(moduleDir: string): PlannedLesson[] {
  if (!exists(`${moduleDir}/${OUTLINE}`)) return [];
  try {
    const { lessons } = JSON.parse(read(`${moduleDir}/${OUTLINE}`)) as { lessons: Omit<PlannedLesson, "number">[] };
    return lessons.map((l, i) => ({ number: i + 1, title: String(l.title), hours: Number(l.hours) || 2, tags: (l.tags || []).map(String), focus: String(l.focus || ""), brief: String(l.brief || "") }));
  } catch {
    return [];
  }
}

export function writeOutline(moduleDir: string, lessons: Omit<PlannedLesson, "number">[]) {
  writeFile(`${moduleDir}/${OUTLINE}`, JSON.stringify({ lessons }, null, 2) + "\n");
}

/** Every lesson of the module is written and passed. */
export function moduleFinished(m: Module): boolean {
  return m.lessons.length > 0 && !m.planned.length && m.lessons.every((l) => l.completed);
}

/** Is this the module's last lesson, where its Grand Challenge is met? */
export function isLastLesson(m: Module, l: Lesson): boolean {
  return !m.planned.length && m.lessons[m.lessons.length - 1]?.id === l.id;
}

/** Tick, untick or set aside one reference: the checkbox on its own line of the syllabus, as Obsidian would. */
export function setReference(course: Course, moduleNumber: number, index: number, state: Reference["state"]) {
  const ref = course.modules.find((m) => m.number === moduleNumber)?.references[index];
  if (!ref || !course.syllabusPath) throw new Error(tr("Reference not found."));
  const lines = read(course.syllabusPath).split("\n");
  const mark = state === "read" ? "x" : state === "aside" ? "-" : " ";
  const m = lines[ref.line]?.match(/^(>\s*[-*]\s+)(?:\[[ xX-]\]\s*)?(.*)$/);
  if (!m) throw new Error(tr("The syllabus has changed. Reload and try again."));
  lines[ref.line] = `${m[1]}[${mark}] ${m[2]}`;
  writeFile(course.syllabusPath, lines.join("\n"));
}

/** The book a reference points into: its italic title, or the text before the first comma. */
export function referenceBook(text: string): string {
  const it = text.match(/\*([^*]+)\*/);
  return (it ? it[1] : text.split(/[,(:]/)[0]).replace(/[.\s]+$/, "").trim();
}

/** A book cited by a lesson or the syllabus, cut down to its title and author: no chapter, part, book number,
 *  translator, edition or note. "Guns, Germs, and Steel by Jared Diamond (Ch. 8, ...)" and
 *  "Guns, Germs, and Steel, Part 1 & 2." both give the title "Guns, Germs, and Steel". */
export function citedBook(text: string): { title: string; author: string; key: string } {
  const plain = text.replace(/[*_`]/g, "").replace(/\s*\([^()]*\)/g, "").replace(/\s+/g, " ").trim();
  const by = plain.match(/^(.*?)\s+by\s+(.+)$/);
  let title = by ? by[1] : plain;
  let author = by ? by[2] : "";
  const tail = /\s*(?:[,;]\s*(?:part|parts|chapter|chapters|ch\.?|book|books|vol\.?|volume|trans\.?|translated|ed\.|edited|with|in|pp?\.|§|["“'‘]|https?:|[a-z0-9-]+\.[a-z]{2,}\b).*|\s+(?:book|part|chapter|ch\.)\s+[ivxlc\d]+.*)$/i;
  for (let i = 0; i < 4; i++) title = title.replace(tail, "");
  // a title set in italics or bold ends where the marks do, and a name may follow it: "*The Histories*, Herodotus, the opening chapters"
  const marked = text.match(/^\s*(?:\*{1,3}|_{1,3})([^*_]+)[*_]{1,3}\s*((?:[,.;:(]|by\b).*|)$/);
  if (marked) {
    title = marked[1].replace(/\s*\([^()]*\)/g, "").trim();
    const name = marked[2].match(/^,\s*(\p{Lu}[\p{L}.'’-]*(?:\s+(?:and\s+|de\s+|von\s+|van\s+)?\p{Lu}[\p{L}.'’-]*){0,4})(?=\s*(?:[,;:(]|$))/u);
    if (!author && name && !/^(?:part|parts|chapters?|ch|books?|vol|volume|trans|ed|edited|introduction|preface|sections?|appendix|pages?)\b/i.test(name[1])) author = name[1];
  }
  author = author.replace(tail, "");
  title = title.replace(/^["“'‘]+|["”'’]+$/g, "").replace(/[.\s]+$/, "").trim();
  author = author.replace(/[.\s]+$/, "").trim();
  const key = title.toLowerCase().split(":")[0].replace(/^the\s+/, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return { title: title || plain, author, key: key || plain.toLowerCase() };
}

/** Books read through: every reference to them in the course has been read. */
export function readingSummary(c: Course): { read: number; total: number; through: string[] } {
  const all = c.modules.flatMap((m) => m.references);
  const books = new Map<string, Reference[]>();
  for (const r of all) books.set(referenceBook(r.text), [...(books.get(referenceBook(r.text)) || []), r]);
  return { read: all.filter((r) => r.state === "read").length, total: all.length, through: [...books].filter(([, refs]) => refs.every((r) => r.state === "read")).map(([b]) => b) };
}

/**
 * The syllabus template writes the Capstone's name as a LaTeX block under an empty heading
 * ("## $$", "The \\ Codex \\ of \\ Origins", "$$"). Read as Markdown that leaves a "$$" heading and
 * swallows the brief into maths, so turn it back into a plain heading. Other maths is left alone.
 */
export function tidyCapstone(text: string): string {
  return text.replace(/^(#{1,4})?[ \t]*\$\$[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*\$\$[ \t]*$/m, (all, hashes: string | undefined, body: string, offset: number) => {
    if (!hashes && text.slice(0, offset).trim()) return all;
    const name = body.replace(/\\text\{([^}]*)\}/g, "$1").replace(/\\[ ,;:!]?/g, " ").replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
    return name ? `${hashes || "##"} ${name}` : all;
  });
}

export const CAPSTONE_NOTE = "Capstone - Viva Voce.md";

/** The Capstone's name: its first heading, or the first line of a LaTeX title block as the template writes it. */
export function capstoneTitle(text: string): string {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const h = lines.find((l) => /^#{1,4}\s+\S/.test(l) && !/^#{1,4}\s*\$\$/.test(l));
  let t = h ? h.replace(/^#+\s+/, "") : lines.find((l) => !/^[#$]+$/.test(l) && !/^#+\s*\$\$/.test(l)) || "The Final Capstone";
  t = t.replace(/\\\s?/g, " ").replace(/[$*_`]/g, "").replace(/\s+/g, " ").trim();
  return t.slice(0, 90) || "The Final Capstone";
}

export function parseVerdict(text: string): Verdict | null {
  const m = text.match(/\[!quote\][-+]?\s*(Pass with Distinction|Pass|Re-?examine)/i);
  if (!m) return null;
  const v = m[1].toLowerCase();
  if (v.includes("distinction")) return "Pass with Distinction";
  if (v.startsWith("re")) return "Re-examine";
  return "Pass";
}

export function listCourses(): Course[] {
  const root = path.join(vaultDir(), COURSES);
  if (!fs.existsSync(root)) return [];
  const out: Course[] = [];
  for (const name of fs.readdirSync(root).sort()) {
    const dirRel = `${COURSES}/${name}`;
    const full = path.join(root, name);
    if (!fs.statSync(full).isDirectory()) continue;
    out.push(loadCourse(name, dirRel));
  }
  return out;
}

function loadCourse(name: string, dirRel: string): Course {
  const files = fs.readdirSync(safeVaultPath(dirRel));
  const syl = files.find((f) => /Grand Syllabus\.md$/i.test(f));
  const sylText = syl ? read(`${dirRel}/${syl}`) : "";
  const parsed = parseSyllabus(sylText);
  const slug = slugify(name);
  const capNote = files.find((f) => f === CAPSTONE_NOTE) || null;
  const moduleDirs = files.filter((f) => /^Module\s+([IVXLC]+|\d+)$/i.test(f) && fs.statSync(safeVaultPath(`${dirRel}/${f}`)).isDirectory());
  const byNum = new Map<number, string>();
  for (const d of moduleDirs) {
    const t = d.replace(/^Module\s+/i, "");
    byNum.set(/^\d+$/.test(t) ? parseInt(t, 10) : fromRoman(t), `${dirRel}/${d}`);
  }
  const modules: Module[] = parsed.modules.map((m) => ({ ...m, lessons: [], planned: [], dir: byNum.get(m.number) || null }));
  // module folders not mentioned in the syllabus still count
  for (const [num, dir] of byNum) {
    if (!modules.find((m) => m.number === num))
      modules.push({ number: num, numeral: toRoman(num), title: `Module ${toRoman(num)}`, subtitle: "", anchor: "", challenge: "", heuristic: "", apparatus: "", references: [], lessons: [], planned: [], dir });
  }
  modules.sort((a, b) => a.number - b.number);
  for (const mod of modules) {
    if (!mod.dir) continue;
    const all = fs.readdirSync(safeVaultPath(mod.dir));
    mod.lessons = all
      .map((f) => readLesson(name, slug, mod.number, mod.dir!, f, all))
      .filter((l): l is Lesson => !!l)
      .sort((a, b) => a.number - b.number);
    mod.planned = readOutline(mod.dir).filter((p) => !mod.lessons.some((l) => l.number === p.number));
  }
  return {
    name,
    slug,
    dir: dirRel,
    syllabusPath: syl ? `${dirRel}/${syl}` : null,
    totalHours: parsed.totalHours,
    modules,
    capstone: parsed.capstone,
    capstoneTitle: parsed.capstone ? capstoneTitle(parsed.capstone) : null,
    capstoneVivaPath: capNote ? `${dirRel}/${capNote}` : null,
    capstoneVerdict: capNote ? parseVerdict(read(`${dirRel}/${capNote}`)) : null,
    color: courseColor(name),
    icon: courseIcon(name, sylText),
  };
}

export function getCourse(slug: string): Course | null {
  return listCourses().find((c) => c.slug === slug) || null;
}

export function allLessons(courses = listCourses()): Lesson[] {
  return courses.flatMap((c) => c.modules.flatMap((m) => m.lessons));
}

export function getLesson(id: string): { course: Course; module: Module; lesson: Lesson } | null {
  const [cs] = id.split("/");
  const course = getCourse(cs);
  if (!course) return null;
  for (const module of course.modules) {
    const lesson = module.lessons.find((l) => l.id === id);
    if (lesson) return { course, module, lesson };
  }
  return null;
}

export function readFile(rel: string): string {
  return read(rel);
}

export function writeFile(rel: string, text: string) {
  const full = safeVaultPath(rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, text, "utf8");
}

export function fileExists(rel: string): boolean {
  return exists(rel);
}

export function updateLessonField(lesson: Lesson, key: string, value: unknown) {
  writeFile(lesson.path, setField(read(lesson.path), key, value));
}

/** Course progress: share of lessons in the whole syllabus that are done, estimated by module. */
export function courseProgress(c: Course): { done: number; total: number; pct: number; modulesDone: number } {
  const lessons = c.modules.flatMap((m) => m.lessons);
  const done = lessons.filter((l) => l.completed).length;
  const modulesDone = c.modules.filter(moduleFinished).length;
  // modules not yet broken into lessons are assumed to be the size of an average known module
  const known = c.modules.filter((m) => m.lessons.length > 0);
  const outlined = known.reduce((n, m) => n + m.lessons.length + m.planned.length, 0);
  const avg = known.length ? outlined / known.length : 3;
  const total = outlined + c.modules.filter((m) => m.lessons.length === 0).length * avg;
  return { done, total: Math.round(total), pct: total ? Math.round((done / total) * 100) : 0, modulesDone };
}

/** Rename a file or folder inside the vault. */
export function listDir(rel: string): string[] {
  return fs.readdirSync(safeVaultPath(rel));
}

export function removePath(rel: string) {
  fs.rmSync(safeVaultPath(rel), { recursive: true, force: true });
}

export function renamePath(fromRel: string, toRel: string) {
  fs.renameSync(safeVaultPath(fromRel), safeVaultPath(toRel));
}
