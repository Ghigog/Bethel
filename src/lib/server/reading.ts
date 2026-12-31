import { lessonPages, splitExercises } from "../markdown";
import { getDb } from "./db";
import { record } from "./events";
import { parseDoc } from "./frontmatter";
import { citedBook, Course, fileExists, getCourse, Lesson, Module, readFile, Reference, setReference, writeFile } from "./vault";
import { tr } from "../i18n";

/* A module's books: the References the syllabus gives it, and any other book its lessons quote. They are there for the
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

/** A book on a module's list. `refs` are its References in the syllabus; none means it is there because a lesson quotes it.
 *  `lessons` are the numbers of the lessons that brought it in, when it is lesson material; course material has none. */
export type ReadingBook = { key: string; title: string; author: string; state: Reference["state"]; refs: number[]; lessons: number[] };

/** Is this quoted book the one a citation names? A citation with no marks on its title may run on into the author:
 *  "The New Organic Grower, Eliot Coleman, the opening chapters". */
function names(citation: string, b: { title: string; author: string; key: string }): boolean {
  const cited = citedBook(citation).key;
  return cited === b.key || (!!b.author && cited.startsWith(citedBook(`${b.title} ${b.author}`).key));
}

/** The books the course was made from: the syllabus's Reading List (what the student named is in it) and every module's References. */
function courseMaterial(course: Course): string[] {
  const texts = course.modules.flatMap((m) => m.references.map((r) => r.text));
  const list = course.syllabusPath ? readFile(course.syllabusPath).match(/^##\s+.*reading list.*$([\s\S]*?)(?=^#{1,2}\s|(?![\s\S]))/im) : null;
  for (const line of list?.[1].split(/\r?\n/) || []) {
    const m = line.match(/^[-*]\s+(.+)$/);
    if (m) texts.push(m[1]);
  }
  return texts;
}

/** The module's reading list, one entry per book: its References, then every other book its lessons draw on. One of those
 *  is course material if the course was made from it, and otherwise belongs to the lessons that quote it. A book is
 *  read once every reference to it in the module is read, and set aside when every one is set aside. */
export function moduleReading(course: Course, mod: Module): ReadingBook[] {
  const set = uniqueBooks(mod.references.map((r) => r.text)).map((b) => {
    const refs = mod.references.filter((r) => citedBook(r.text).key === b.key);
    const state = refs.every((r) => r.state === "read") ? "read" : refs.every((r) => r.state === "aside") ? "aside" : "open";
    return { ...b, state: state as Reference["state"], refs: refs.map((r) => r.index), lessons: [] as number[] };
  });
  const marks = new Map(
    (getDb().prepare(`SELECT book, state FROM quoted_books WHERE course = ? AND module = ?`).all(course.name, mod.number) as { book: string; state: Reference["state"] }[]).map((r) => [r.book, r.state]),
  );
  const material = courseMaterial(course);
  const quoted = moduleBooks(mod)
    .filter((b) => !mod.references.some((r) => names(r.text, b)))
    .map(({ key, title, author, lessons }) => ({ key, title, author, state: marks.get(key) || ("open" as const), refs: [], lessons: material.some((t) => names(t, { key, title, author })) ? [] : lessons.map((l) => l.number) }));
  return [...set, ...quoted.filter((b) => !b.lessons.length), ...quoted.filter((b) => b.lessons.length)];
}

/** Mark a book that is on the list only because a lesson quotes it. */
export function markQuotedBook(slug: string, moduleNumber: number, key: string, state: Reference["state"]) {
  const course = getCourse(slug);
  const mod = course?.modules.find((m) => m.number === moduleNumber);
  const book = course && mod && moduleReading(course, mod).find((b) => b.key === key && !b.refs.length);
  if (!course || !book) throw new Error(tr("Book not found."));
  getDb()
    .prepare(`INSERT INTO quoted_books (course, module, book, state) VALUES (?, ?, ?, ?) ON CONFLICT(course, module, book) DO UPDATE SET state = excluded.state`)
    .run(course.name, moduleNumber, key, state);
  if (state === "read" && book.state !== "read") record("reading", { course: course.name, meta: { module: moduleNumber, ref: book.title } });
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
  if (!course || !mod || !ref) throw new Error(tr("Reference not found."));
  setReference(course, moduleNumber, index, state);
  if (state === "read" && ref.state !== "read") record("reading", { course: course.name, meta: { module: moduleNumber, ref: ref.text } });
}
