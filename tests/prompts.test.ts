import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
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
    expect(systemPrompt("exercitium")).toContain("put it in that step, with each symbol in plain words");
    for (const p of ["architectus", "protocolus", "exercitium", "viva"] as const) expect(systemPrompt(p)).not.toMatch(/[φδ]/);
  });
  it("the Lab and KPI are notes for the exercise, and the board is built from the exercise", () => {
    const p = systemPrompt("protocolus");
    expect(p).toContain("The Lab Protocol and the KPI are notes for the exercise writer.");
    expect(p).toContain("Build it from the exercise you are given in `<exercise>`");
    expect(systemPrompt("exercitium")).toContain("The exercise is the Lab.");
  });
  it("exercises keep the embedded question callouts", () => {
    expect(systemPrompt("exercitium")).toContain("Embedded Inquiry");
  });
});
