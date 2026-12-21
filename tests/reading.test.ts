import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/* A module's books: course material (what the course was made from) and lesson material (what its lessons brought in). */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bb-reading-"));
process.env.DATA_DIR = tmp;
const DIR = path.join(tmp, "vault/03_Courses/Garden");

const SYLLABUS = `# Garden Grand Syllabus

## Reading List

- **The New Organic Grower** by Eliot Coleman
\t- *The method.*
- **The Histories** by Herodotus
\t- *Water.*

## Modules

> [!info]- Module I: Ground
> ### Anchor
> Soil.
> ### References
> - [ ] *The New Organic Grower*, Eliot Coleman, Chapter 2
`;
const lesson = (quotes: string[]) => `---\ntotal time (hrs): 2\ncompleted: false\n---\n\n# Lesson\n\n${quotes.map((q) => `> [!quote] ${q}\n> Words.\n`).join("\n")}`;

beforeAll(() => {
  fs.mkdirSync(path.join(DIR, "Module I"), { recursive: true });
  fs.writeFileSync(path.join(DIR, "Garden Grand Syllabus.md"), SYLLABUS);
  fs.writeFileSync(path.join(DIR, "Module I/Lesson 1 - Look.md"), lesson(["Eliot Coleman, *The New Organic Grower*", "Herodotus, *The Histories*, Book II", "Masanobu Fukuoka, *The One-Straw Revolution*"]));
  fs.writeFileSync(path.join(DIR, "Module I/Lesson 2 - Dig.md"), lesson(["Masanobu Fukuoka, *The One-Straw Revolution*", "Cato, *De Agri Cultura*"]));
});

describe("a module's books", () => {
  it("keeps course material apart from the books its lessons brought in", async () => {
    const { getCourse } = await import("@/lib/server/vault");
    const { moduleReading } = await import("@/lib/server/reading");
    const c = getCourse("garden")!;
    expect(moduleReading(c, c.modules[0]).map((b) => [b.title, b.author, b.refs, b.lessons])).toEqual([
      ["The New Organic Grower", "Eliot Coleman", [0], []],
      ["The Histories", "Herodotus", [], []],
      ["The One-Straw Revolution", "Masanobu Fukuoka", [], [1, 2]],
      ["De Agri Cultura", "Cato", [], [2]],
    ]);
  });

  it("finds the title and author of a reference, however it is written", async () => {
    const { citedBook } = await import("@/lib/server/vault");
    const of = (t: string) => { const b = citedBook(t); return [b.title, b.author]; };
    expect(of("*The New Organic Grower*, Eliot Coleman, the opening chapters on choosing land")).toEqual(["The New Organic Grower", "Eliot Coleman"]);
    expect(of("*On Glass*, Chapter 2")).toEqual(["On Glass", ""]);
    expect(of("**Guns, Germs, and Steel** by Jared Diamond (Ch. 8)")).toEqual(["Guns, Germs, and Steel", "Jared Diamond"]);
    expect(of("*Genesis* & *Exodus*.")).toEqual(["Genesis & Exodus", ""]);
    expect(of("*The Histories*, Book II")).toEqual(["The Histories", ""]);
    // no marks on the title: a lesson quoting the book still counts as the same book
    const { getCourse } = await import("@/lib/server/vault");
    const { moduleReading } = await import("@/lib/server/reading");
    const c = getCourse("garden")!;
    c.modules[0].references[0].text = "The New Organic Grower, Eliot Coleman, the opening chapters";
    expect(moduleReading(c, c.modules[0]).filter((b) => /Organic/.test(b.title))).toHaveLength(1);
  });

  it("ticks a lesson's book without touching the syllabus, and only a book that is on the list", async () => {
    const { getCourse } = await import("@/lib/server/vault");
    const { markQuotedBook, moduleReading } = await import("@/lib/server/reading");
    const { allEvents } = await import("@/lib/server/events");
    const state = () => {
      const c = getCourse("garden")!;
      return moduleReading(c, c.modules[0]).find((b) => b.title === "De Agri Cultura")!;
    };
    markQuotedBook("garden", 1, state().key, "read");
    expect(state().state).toBe("read");
    expect(allEvents().filter((e) => e.type === "reading").map((e) => e.meta?.ref)).toEqual(["De Agri Cultura"]);
    markQuotedBook("garden", 1, state().key, "open");
    expect(state().state).toBe("open");
    expect(fs.readFileSync(path.join(DIR, "Garden Grand Syllabus.md"), "utf8")).toBe(SYLLABUS);
    expect(() => markQuotedBook("garden", 1, "no such book", "read")).toThrow(/not found/);
  });
});
