import { lessonPages, splitExercises } from "../markdown";
import { record } from "./events";
import { parseDoc } from "./frontmatter";
import { citedBook, Course, fileExists, getCourse, Lesson, Module, readFile, Reference, setReference, writeFile } from "./vault";

/* A module's books: the References the syllabus gives it, and the books its lessons quote. They are there for the
   student's own reference, ticked off on the course as they are read. Nothing plans or examines them. */

/** One book a lesson draws on. Older lessons list them in a `## Scholar's Library` at the top (title and author, then its
 *  utility in italics); newer ones have no such section and quote each book as evidence, in a `> [!quote] Author, *Title*` callout. */
export type LibraryBook = { book: string; utility: string };

/** The books a lesson's Scholar's Library names. The lesson file is read, never changed. */
export function scholarsLibrary(md: string): LibraryBook[] {
  const sec = md.match(/^##\s+Scholar[’']s Library\s*$([\s\S]*?)(?=^---\s*$|^#{1,2}\s)/m);
  if (!sec) return quotedBooks(md);
  const out: LibraryBook[] = [];
  for (const line of sec[1].split(/\r?\n/)) {
    const top = line.match(/^[-*]\s+(.+?)\s*$/);
    if (top) { out.push({ book: top[1], utility: "" }); continue; }
    const sub = line.match(/^\s+[-*]\s+(.+?)\s*$/);
    if (sub && out.length) out[out.length - 1].utility = [out[out.length - 1].utility, sub[1].replace(/^[*_](.*)[*_]$/, "$1")].filter(Boolean).join(" ");
  }
  return out;
}

/** The books a lesson quotes as evidence, once each, in the order it first quotes them. Only the lesson
 *  itself is read: exercises EXERCITIUM appends after it are left out. */
function quotedBooks(md: string): LibraryBook[] {
  const out: LibraryBook[] = [];
  const seen = new Set<string>();
  for (const line of splitExercises(md).main.split(/\r?\n/)) {
    // "Author, *Title*", also "Author, in *Edited Volume*" and "Author, *Title*, Book VIII"
    const m = line.match(/^>\s*\[!quote\][-+]?\s+(.+?),\s*(?:in\s+)?[*_]([^*_]+)[*_](?:[\s,;:.(].*)?$/i);
    if (!m) continue;
    const key = m[2].trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ book: `**${m[2].trim()}** by ${m[1].trim()}`, utility: "" });
  }
  return out;
}

/** Each lesson of a module with the books it draws on. */
export function moduleLibrary(mod: Module): { lesson: Lesson; books: LibraryBook[] }[] {
  return mod.lessons
    .map((lesson) => ({ lesson, books: fileExists(lesson.path) ? scholarsLibrary(parseDoc(readFile(lesson.path)).body) : [] }))
    .filter((x) => x.books.length);
}

export type ModuleBook = { title: string; author: string; key: string; lessons: Lesson[] };

/** One entry per book across a list of citations: the same book cited with different chapters, translators or
 *  notes is one book. The shortest title and the first author given are kept. */
export function uniqueBooks(texts: string[]): Omit<ModuleBook, "lessons">[] {
  const out = new Map<string, Omit<ModuleBook, "lessons">>();
  for (const t of texts) {
    const b = citedBook(t);
    const had = out.get(b.key);
    if (!had) out.set(b.key, b);
    else out.set(b.key, { key: b.key, title: b.title.length < had.title.length ? b.title : had.title, author: had.author || b.author });
  }
  return [...out.values()];
}

/** The books a module's lessons draw on, one entry per book, with the lessons that cite it. */
export function moduleBooks(mod: Module): ModuleBook[] {
  const out = new Map<string, ModuleBook>();
  for (const { lesson, books } of moduleLibrary(mod)) {
    for (const b of uniqueBooks(books.map((x) => x.book))) {
      const had = out.get(b.key);
      if (!had) out.set(b.key, { ...b, lessons: [lesson] });
      else {
        if (b.title.length < had.title.length) had.title = b.title;
        had.author ||= b.author;
        if (!had.lessons.includes(lesson)) had.lessons.push(lesson);
      }
    }
  }
  return [...out.values()];
}

/** The module's own introduction: the `# Module …` heading and Cartographer's Directive that PROTOCOLUS
 *  writes at the top of the first lesson. Shown with the module on the course sheet, not inside the lesson. */
export function moduleIntroduction(mod: Module): { title: string; md: string } | null {
  const first = mod.lessons[0];
  if (!first || !fileExists(first.path)) return null;
  return lessonPages(splitExercises(parseDoc(readFile(first.path)).body).main).module;
}

/** Mark one reference read, set it aside, or reopen it. */
export function markReference(slug: string, moduleNumber: number, index: number, state: Reference["state"]) {
  const course = getCourse(slug);
  const mod = course?.modules.find((m) => m.number === moduleNumber);
  const ref = mod?.references[index];
  if (!course || !mod || !ref) throw new Error("Reference not found.");
  setReference(course, moduleNumber, index, state);
  if (state === "read" && ref.state !== "read") record("reading", { course: course.name, meta: { module: moduleNumber, ref: ref.text } });
}
