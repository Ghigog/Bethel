import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { lecturePrompt, systemPrompt } from "@/lib/server/prompts";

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
  it("lessons start from something the student can picture, with the weight the matter deserves", () => {
    const p = systemPrompt("protocolus");
    expect(p).toContain("**Something the student can picture.**");
    expect(p).toContain("The principle must decide the outcome.");
    expect(p).toContain("**Good to read from the first line to the last.**");
    expect(p).toContain("never from strong\nadjectives, scandal");
    expect(p).toContain("it never counts as evidence for a claim");
    expect(lecturePrompt()).toContain("Stop just before the outcome");
    expect(systemPrompt("viva")).toContain("### The idea, away from its example");
  });
  it("the two parts of a lesson are heard as one lecture", () => {
    expect(lecturePrompt().replace(/\s+/g, " ")).toContain("Never name them, announce a new part or start again in the middle.");
  });
  it("exercises keep the embedded question callouts", () => {
    expect(systemPrompt("exercitium")).toContain("Embedded Inquiry");
  });
  it("the Examiner is strict about missing work, and never about the person", () => {
    const s = systemPrompt("viva");
    expect(s).toContain("Missing work\nis a grave matter");
    expect(s).toContain("Never aim it at the\nstudent's worth, intelligence or ability.");
    expect(s).toContain("praise the work, never the person");
    expect(s).toContain("cannot be passed on the strength of talk");
    expect(s).toContain("handed in empty, the verdict is Re-examine");
    expect(s).toContain("not an automatic failure");
  });
  it("the Examiner never holds against the student what the board had no place for", () => {
    const s = systemPrompt("viva");
    expect(s).toContain("a fault in the board and never the student's");
    expect(s).toContain("Do not explain another fault by its absence");
  });
  it("the Viva is answered in the Viva, and never sends the student back to the board", () => {
    const s = systemPrompt("viva");
    expect(s).toContain("Never ask, tell or invite the student to write, add, correct, fill in, move or redraw anything on the board");
    expect(s).toContain("take what they typed as the whole answer");
    expect(s).toContain("the student reads it with the verdict, once the Viva is over");
    expect(s).toContain("Never ask\nthe student how long the work took, what they think of the course");
  });
  it("the Examiner marks the board in three pens, by number, in few words", () => {
    const s = systemPrompt("viva");
    for (const pen of ["**green**, with a `tick`", "**red**, with a `cross`", "**blue**"]) expect(s).toContain(pen);
    expect(s).toContain("4 of 6 within half a degree.");
    expect(s).toContain("`loud` is only for work that is missing outright.");
    expect(s).toContain("The first question starts from the worst thing on the board");
    expect(fs.readFileSync(path.join(process.cwd(), "prompts/adapters/viva.md"), "utf8")).not.toContain("—");
  });
});
