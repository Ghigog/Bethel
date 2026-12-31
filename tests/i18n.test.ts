import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { afterEach, describe, expect, it } from "vitest";
import { niceDate, quarterName, studySpan } from "@/lib/dates";
import { languageFrom, tr, trn } from "@/lib/i18n";
import { ES } from "@/lib/i18n/es";
import { renderMarkdown, shownHeading } from "@/lib/markdown";

const spanish = () => languageFrom(() => "es");
afterEach(() => languageFrom(() => "en"));

/** Every text handed to tr, trn or msg anywhere in the app. */
function keys(): Map<string, string> {
  const out = new Map<string, string>();
  const files = (fs.readdirSync("src", { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f));
  for (const f of files) {
    const sf = ts.createSourceFile(f, fs.readFileSync(path.join("src", f), "utf8"), ts.ScriptTarget.Latest, true, f.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const take = (n: ts.Node): void => {
      if (ts.isStringLiteralLike(n)) out.set(n.text, f);
      else if (ts.isConditionalExpression(n)) (take(n.whenTrue), take(n.whenFalse));
      else if (ts.isBinaryExpression(n)) take(n.right);
    };
    const walk = (n: ts.Node): void => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && /^(tr|trn|msg)$/.test(n.expression.text)) n.arguments.forEach(take);
      ts.forEachChild(n, walk);
    };
    walk(sf);
  }
  return out;
}

const blanks = (s: string) => [...new Set(s.match(/\{\w+\}/g) || [])].sort();

describe("Bethel's own words in Spanish", () => {
  it("has a Spanish text for every one, and none left over", () => {
    const used = keys();
    expect(used.size).toBeGreaterThan(700);
    expect([...used].filter(([k]) => !Object.hasOwn(ES, k))).toEqual([]);
    expect(Object.keys(ES).filter((k) => !used.has(k))).toEqual([]);
  });

  it("keeps the same blanks to fill in", () => {
    expect(Object.entries(ES).filter(([en, es]) => `${blanks(en)}` !== `${blanks(es)}`)).toEqual([]);
  });

  it("leaves English as it stands", () => {
    expect(tr("Back to Study")).toBe("Back to Study");
    expect(tr("Sound~answer")).toBe("Sound");
    expect(trn(1, "{n} lesson", "{n} lessons")).toBe("1 lesson");
    expect(renderMarkdown("### 1. The Theoretical Anchor")).toContain("1. The Theoretical Anchor");
  });

  it("fills in names, and runs a preposition into the article", () => {
    spanish();
    expect(tr("Read {examiner}'s notes", { examiner: tr("the Examiner") })).toBe("Leer las notas del Examinador");
    expect(tr("Follow {the}", { the: tr("the Examiner") })).toBe("Seguir al Examinador");
    expect(tr("Follow {the}", { the: "Elena Ruiz" })).toBe("Seguir a Elena Ruiz");
    expect(trn(2, "{n} lesson", "{n} lessons")).toBe("2 lecciones");
    expect(tr("a text nobody translated")).toBe("a text nobody translated");
  });

  it("writes dates and hours the Spanish way", () => {
    spanish();
    expect(niceDate("2027-01-04")).toBe("lun 4 ene");
    expect(quarterName(2026 * 4 + 3)).toBe("oct – dic 2026");
    expect(studySpan(16 * 60, 80)).toBe("4:00 – 5:20 p. m.");
  });

  it("shows the fixed headings in Spanish, and leaves the student's and Claude's own alone", () => {
    spanish();
    const html = renderMarkdown("### 1. The Theoretical Anchor\n\nThe Practical Logic comes next.\n\n> [!quote] Pass with Distinction\n> *Bien.*\n\n## La sombra del mediodía");
    expect(html).toContain("1. El ancla teórica");
    expect(html).toContain("The Practical Logic comes next.");
    expect(html).toContain("Aprobado con distinción");
    expect(html).toContain("La sombra del mediodía");
    expect(shownHeading("Exercise II - El reloj")).toBe("Ejercicio II - El reloj");
    expect(shownHeading("Lessons from Rome")).toBe("Lessons from Rome");
  });
});
