import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/* Bringing a module written before the current lesson rules up to them, against a fake `claude` CLI.
   One lesson passed, one started (read, reflected on, two exercises), one never opened. */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bb-update-"));
process.env.DATA_DIR = tmp;
const log = path.join(tmp, "calls.log");
const failFlag = path.join(tmp, "fail");

const NEW_LESSON = "# Lesson\n\n### 1. The Theoretical Anchor\n\n**Point.** Stone bears load.\n\n**Evidence.**\n> [!quote] Vitruvius, *De architectura*\n> Firmness.\n\n**Explain.** " + "So the wall stands. ".repeat(120) + "\n\n---\n\n# Exercise I - Should be dropped\n\nNot kept.";

const FAKE = `#!/usr/bin/env node
const fs = require("fs");
const a = process.argv.slice(2);
if (a[0] === "--version") { console.log("9 (Claude Code)"); process.exit(0); }
if (a[0] === "auth") { console.log(JSON.stringify({ loggedIn: true })); process.exit(0); }
let input = ""; process.stdin.on("data", (d) => (input += d)); process.stdin.on("end", () => {
  fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ input: input.slice(-300), existing: /<existing_lesson>/.test(input) }) + "\\n");
  const out = (o) => process.stdout.write(JSON.stringify(o) + "\\n");
  let text, structured;
  if (a.includes("--json-schema") && /Pass 3/.test(input)) { structured = { sections: [ { kind: "statement", title: "Claim", instructions: "State it.", items: [], columns: [], rows: [], photos: [], words: 60, timer: false, waitMinutes: 0, blank: 0, feed: "", figure: "", lat: 0, lon: 0, widthKm: 0, layers: [], circlesKm: [], pins: 0, keep: "", bring: "", blindSpot: false, success: [] } ] }; text = JSON.stringify(structured); }
  else if (/Exercise I for this lesson/.test(input)) text = "# Exercise I - Board drill\\n\\n## Briefing\\n\\nOn the board.";
  else if (/Pass 2, an update/.test(input)) {
    if (fs.existsSync(${JSON.stringify(failFlag)}) && /Lesson 3 of/.test(input)) { out({ type: "result", subtype: "error", is_error: true, result: "boom" }); process.exit(1); }
    text = ${JSON.stringify(NEW_LESSON)};
  } else text = "?";
  out({ type: "result", subtype: "success", is_error: false, result: text, ...(structured ? { structured_output: structured } : {}) });
});
`;

const dir = () => path.join(tmp, "vault/03_Courses/Masonry");
const mod = () => path.join(dir(), "Module I");
const OLD = (n: number, extra = "") =>
  `---\ntags:\n  - lesson\ntotal time (hrs): 2\ndeadline: 2027-01-0${n}\ncompleted: ${n === 1}\n---\n\n## Scholar's Library\n\n- **Old book**\n\n# Lesson ${n}\n\n### 1. The Theoretical Anchor\n\n$F = ma$ old teaching ${n}.\n${extra}`;

function seed() {
  fs.rmSync(dir(), { recursive: true, force: true });
  fs.mkdirSync(mod(), { recursive: true });
  fs.writeFileSync(path.join(dir(), "Masonry Grand Syllabus.md"), "# Masonry Grand Syllabus\n\n> [!info]- Module I: Dry Stone\n> ### Anchor\n> Build a wall.\n");
  fs.writeFileSync(path.join(mod(), "Lesson 1 - Lay the Footing.md"), OLD(1, "\n---\n\n# Exercise I - Old\n\nDone long ago.\n"));
  fs.writeFileSync(path.join(mod(), "Lesson 1 - Viva Voce.md"), "> [!quote] Pass\n");
  fs.writeFileSync(path.join(mod(), "Lesson 2 - Raise the Courses.md"), OLD(2, "\n---\n\n# Exercise I - Started\n\nMy work so far.\n\n---\n\n# Exercise II - Again\n\nAfter a Re-examine.\n"));
  fs.writeFileSync(path.join(mod(), "Lesson 2 - Reflections.md"), "# Reflections\n\n- **2026-12-10** (after reading): Heavy.\n");
  fs.writeFileSync(path.join(mod(), "Lesson 3 - Cap the Wall.md"), OLD(3, "\n---\n\n# Exercise I - Unseen\n\nNever opened.\n"));
}

beforeAll(async () => {
  const bin = path.join(tmp, "claude");
  fs.writeFileSync(bin, FAKE, { mode: 0o755 });
  process.env.CLAUDE_BIN = bin;
  seed();
  const { saveSettings } = await import("@/lib/server/settings");
  saveSettings({ provider: "cli" });
  const { record } = await import("@/lib/server/events");
  record("read", { course: "Masonry", lesson: "masonry/i/2" });
});

describe("updating a module to the new lesson rules", () => {
  it("offers only lessons that predate the rules and are not passed", async () => {
    const { getCourse } = await import("@/lib/server/vault");
    const { lessonsToUpdate, untouched } = await import("@/lib/server/update");
    const m = getCourse("masonry")!.modules[0];
    expect(lessonsToUpdate(m).map((l) => l.number)).toEqual([2, 3]);
    expect(m.lessons.map((l) => untouched(l))).toEqual([false, false, true]);
  });

  it("changes nothing when Claude fails part way", async () => {
    fs.writeFileSync(failFlag, "1");
    const before = fs.readdirSync(mod()).map((f) => [f, fs.readFileSync(path.join(mod(), f), "utf8")]);
    const { updateModule } = await import("@/lib/server/update");
    await expect(updateModule("masonry", 1)).rejects.toThrow();
    expect(fs.readdirSync(mod()).map((f) => [f, fs.readFileSync(path.join(mod(), f), "utf8")])).toEqual(before);
    expect(fs.readdirSync(dir()).filter((d) => d.includes("before the new rules"))).toEqual([]);
    fs.rmSync(failFlag);
  });

  it("re-lays the lessons, keeps the student's work attached and the old module aside", async () => {
    fs.writeFileSync(log, "");
    const { updateModule } = await import("@/lib/server/update");
    const { getCourse } = await import("@/lib/server/vault");
    const stages: string[] = [];
    const r = await updateModule("masonry", 1, (e) => e.type === "stage" && stages.push(e.label));
    expect(stages).toEqual([
      "Updating Lesson 2: Raise the Courses",
      "Laying out the Lab board for Lesson 2",
      "Updating Lesson 3: Cap the Wall",
      "Laying out the Lab board for Lesson 3",
      "Writing Exercise I for Lesson 3",
    ]);
    expect(r.noExercise).toEqual([]);
    const calls = fs.readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(calls.filter((c) => c.existing)).toHaveLength(2);

    const [l1, l2, l3] = getCourse("masonry")!.modules[0].lessons;
    // the passed lesson is exactly as it was
    expect(fs.readFileSync(path.join(mod(), "Lesson 1 - Lay the Footing.md"), "utf8")).toBe(OLD(1, "\n---\n\n# Exercise I - Old\n\nDone long ago.\n"));
    expect(l1.board).toBe(false);
    // same ids, titles and deadlines; board on; Scholar's Library gone
    expect([l2.id, l2.title, l2.deadline, l2.board]).toEqual(["masonry/i/2", "Raise the Courses", "2027-01-02", true]);
    expect([l3.id, l3.title, l3.deadline, l3.board]).toEqual(["masonry/i/3", "Cap the Wall", "2027-01-03", true]);
    const t2 = fs.readFileSync(path.join(mod(), "Lesson 2 - Raise the Courses.md"), "utf8");
    expect(t2).toContain("**Point.**");
    expect(t2).not.toContain("Scholar's Library");
    expect(t2).not.toContain("Should be dropped");
    // the started lesson keeps its exercises word for word, and its reflections
    expect(t2).toContain("# Exercise I - Started\n\nMy work so far.");
    expect(t2).toContain("# Exercise II - Again\n\nAfter a Re-examine.");
    expect(l2.exerciseCount).toBe(2);
    expect(fs.existsSync(path.join(mod(), "Lesson 2 - Reflections.md"))).toBe(true);
    // the unopened lesson gets a fresh Exercise I for the board
    const t3 = fs.readFileSync(path.join(mod(), "Lesson 3 - Cap the Wall.md"), "utf8");
    expect(t3).not.toContain("Never opened");
    expect(t3).toContain("# Exercise I - Board drill");
    expect(l3.exerciseCount).toBe(1);
    // board plans beside the lessons
    const { readSpec } = await import("@/lib/server/board");
    expect(readSpec(l2)!.sections[0].kind).toBe("statement");
    // the module as it was, beside it, and not read as a module
    const aside = fs.readdirSync(dir()).filter((d) => d.includes("before the new rules"));
    expect(aside).toHaveLength(1);
    expect(fs.readFileSync(path.join(dir(), aside[0], "Lesson 3 - Cap the Wall.md"), "utf8")).toContain("Never opened");
    expect(getCourse("masonry")!.modules).toHaveLength(1);
  });

  it("has nothing left to do afterwards", async () => {
    const { updateModule, lessonsToUpdate } = await import("@/lib/server/update");
    const { getCourse } = await import("@/lib/server/vault");
    expect(lessonsToUpdate(getCourse("masonry")!.modules[0])).toEqual([]);
    await expect(updateModule("masonry", 1)).rejects.toThrow(/already up to date or passed/);
  });

  it("runs over every course once, leaving a report on the server and returning counts only", async () => {
    seed();
    const { updateAll } = await import("@/lib/server/update");
    const r = await updateAll();
    expect(r).toEqual({ modules: 1, modulesUpdated: 1, modulesFailed: 0, lessonsUpdated: 2, lessonsWithoutExercise: 0 });
    const report = JSON.parse(fs.readFileSync(path.join(tmp, "lesson-update-report.json"), "utf8"));
    expect(report.outcomes[0].lessons).toEqual(["Lesson 2 - Raise the Courses", "Lesson 3 - Cap the Wall"]);
    expect(await updateAll()).toEqual({ modules: 0, modulesUpdated: 0, modulesFailed: 0, lessonsUpdated: 0, lessonsWithoutExercise: 0 });
  });
});
