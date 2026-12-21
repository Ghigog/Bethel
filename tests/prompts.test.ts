import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { LOOKUP_NOTE } from "@/lib/server/generate";
import { systemPrompt } from "@/lib/server/prompts";

const orig = (f: string) => fs.readFileSync(path.join(process.cwd(), "prompts", "original", f), "utf8").trim();

describe("teaching prompts", () => {
  it.each([
    ["architectus", "1. ARCHITECTUS.md"],
    ["protocolus", "2. PROTOCOLUS.md"],
    ["exercitium", "3. EXERCITIUM.md"],
    ["viva", "4. VIVA VOCE.md"],
  ] as const)("%s carries the vault's original prompt word for word", (phase, file) => {
    const s = systemPrompt(phase);
    expect(s.startsWith(orig(file))).toBe(true);
    expect(s).toContain("Obsidian Structure Reference Guide");
    expect(s).toContain("Process for Experiential Pedagogy");
  });
  it("lessons argue in prose, with no labels for the parts of the argument", () => {
    const s = systemPrompt("protocolus");
    expect(s).toContain("continuous prose");
    expect(s).not.toMatch(/Point, Evidence|\*\*(Point|Evidence|Explain)\.?\*\*/);
  });
  it("a formula is only for what the student calculates, and no prompt hands one over to copy", () => {
    expect(systemPrompt("protocolus")).toContain("Formulas are tools, and most lessons have none.");
    expect(systemPrompt("exercitium")).toContain("only when a step of this exercise's Praxis has the student calculate");
    for (const p of ["architectus", "protocolus", "exercitium", "viva"] as const) expect(systemPrompt(p)).not.toMatch(/[φδ]/);
  });
  it("lessons draw only on the books the syllabus sets", () => {
    expect(systemPrompt("protocolus")).toContain("Never cite, quote or lean on a book that is not in the syllabus");
    expect(LOOKUP_NOTE).toContain("only for the books the syllabus sets");
  });
  it("exercises keep the embedded question callouts", () => {
    expect(systemPrompt("exercitium")).toContain("Embedded Inquiry");
  });
});
