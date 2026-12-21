import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/* Runs the whole unlock (PROTOCOLUS plan, each lesson, Exercise I each) against a fake `claude` CLI. */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bb-unlock-"));
process.env.DATA_DIR = tmp;
const log = path.join(tmp, "calls.log");

const FAKE = `#!/usr/bin/env node
const fs = require("fs");
const a = process.argv.slice(2);
if (a[0] === "--version") { console.log("9 (Claude Code)"); process.exit(0); }
if (a[0] === "auth") { console.log(JSON.stringify({ loggedIn: true })); process.exit(0); }
let input = ""; process.stdin.on("data", (d) => (input += d)); process.stdin.on("end", () => {
  const sys = a[a.indexOf("--system-prompt") + 1];
  fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ sys: sys.slice(0, 80), input: input.slice(-200), model: a[a.indexOf("--model") + 1], brief: (/<lesson_brief[^>]*>\\n(.*)\\n<\\/lesson_brief>/.exec(input) || [])[1] }) + "\\n");
  const out = (o) => process.stdout.write(JSON.stringify(o) + "\\n");
  out({ type: "system", subtype: "init", model: "claude-" + a[a.indexOf("--model") + 1] + "-5-5" });
  let text, structured;
  if (a.includes("--json-schema") && /Pass 3/.test(input)) { structured = { sections: [ { kind: "slots", title: "Three facts", instructions: "Record three facts.", items: ["Fact 1", "Fact 2", "Fact 3"], columns: [], rows: [], photos: [], words: 0, timer: false, waitMinutes: 0, blank: 0, feed: "", figure: "", lat: 0, lon: 0, widthKm: 0, layers: [], circlesKm: [], pins: 0 }, { kind: "nonsense", title: "x" } ] }; text = JSON.stringify(structured); }
  else if (a.includes("--json-schema")) { structured = { lessons: [ { title: "Hear the Fifth", hours: 2, tags: ["ear"], focus: "f", brief: "Two strings, one fifth." }, { title: "Map the Circle", hours: 3, tags: ["keys"], focus: "g", brief: "Twelve fifths, one circle." } ] }; text = JSON.stringify(structured); }
  else if (/Exercise I for this lesson/.test(input)) text = "# Exercise I - Drill\\n\\n## Briefing\\n\\n> [!question] Why?\\n> Think.";
  else text = "## Scholar's Library\\n\\n- **Book** by Someone\\n\\n---\\n\\n# Lesson\\n\\n### 1. The Theoretical Anchor\\n$3:2$";
  out({ type: "result", subtype: "success", is_error: false, result: text, ...(structured ? { structured_output: structured } : {}) });
});
`;

beforeAll(() => {
  const bin = path.join(tmp, "claude");
  fs.writeFileSync(bin, FAKE, { mode: 0o755 });
  process.env.CLAUDE_BIN = bin;
  fs.cpSync(path.resolve(__dirname, "fixtures/vault"), path.join(tmp, "vault"), { recursive: true });
});

describe("unlocking a module", () => {
  it("plans, writes each lesson in full, then Exercise I for each, all from the original prompts", async () => {
    const { saveSettings } = await import("@/lib/server/settings");
    saveSettings({ provider: "cli" });
    const { unlockModule } = await import("@/lib/server/generate");
    const { getCourse } = await import("@/lib/server/vault");
    const stages: string[] = [];
    const by: string[] = [];
    const files = await unlockModule("weaving", 1, (e) => {
      if (e.type === "stage") stages.push(e.label);
      if (e.type === "model") by.push(e.model);
    });
    expect(files).toHaveLength(2);
    expect(stages).toEqual(["Laying out the lessons", "Writing Lesson 1: Hear the Fifth", "Laying out the Lab board for Lesson 1", "Writing Lesson 2: Map the Circle", "Laying out the Lab board for Lesson 2", "Writing Exercise I for Lesson 1", "Writing Exercise I for Lesson 2"]);
    // the version is the one Claude Code says it used
    expect(by).toEqual(["Opus 5.5", "Sonnet 5.5", "Sonnet 5.5", "Opus 5.5", "Sonnet 5.5", "Sonnet 5.5", "Sonnet 5.5"]);
    const lessons = getCourse("weaving")!.modules[0].lessons;
    expect(lessons.map((l) => l.exerciseCount)).toEqual([1, 1]);
    // a newly written lesson has its Lab board
    expect(lessons.map((l) => l.board)).toEqual([true, true]);
    const calls = fs.readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(calls).toHaveLength(7);
    expect(calls[0].sys).toContain("Lead Laboratory Instructor");
    expect(calls[5].sys).toContain("Senior Research Fellow");
    // Opus plans the module and writes its last lesson; Sonnet writes the rest. Each lesson gets its own brief.
    expect(calls.map((c) => c.model)).toEqual(["opus", "sonnet", "sonnet", "opus", "sonnet", "sonnet", "sonnet"]);
    expect([calls[1].brief, calls[3].brief]).toEqual(["Two strings, one fifth.", "Twelve fifths, one circle."]);
    // each lesson's board plan is kept beside it, cleaned of anything Bethel cannot lay out
    const { readSpec } = await import("@/lib/server/board");
    const spec = readSpec(lessons[0])!;
    expect(spec.sections.map((x) => [x.id, x.kind, x.items.length])).toEqual([["s1", "slots", 3]]);
  });

  it("keeps a half-written module out of the course map until every lesson is written", async () => {
    const { unlockModule } = await import("@/lib/server/generate");
    const { getCourse } = await import("@/lib/server/vault");
    const root = path.join(tmp, "vault/03_Courses/Weaving");
    fs.renameSync(path.join(root, "Module I"), path.join(tmp, "module-i-kept"));
    const seen: number[] = [];
    await unlockModule("weaving", 1, (e) => {
      if (e.type === "stage" && e.label.startsWith("Writing Lesson 2")) seen.push(getCourse("weaving")!.modules[0].lessons.length);
    });
    expect(seen).toEqual([0]);
    expect(getCourse("weaving")!.modules[0].lessons).toHaveLength(2);
    expect(fs.readdirSync(root).some((d) => d.endsWith("(writing)"))).toBe(false);
  });

  it("never writes a module that already has lessons", async () => {
    const { unlockModule } = await import("@/lib/server/generate");
    const { getCourse } = await import("@/lib/server/vault");
    const before = getCourse("weaving")!.modules[0].lessons.map((l) => l.path);
    await expect(unlockModule("weaving", 1)).rejects.toThrow(/already has lessons/);
    expect(getCourse("weaving")!.modules[0].lessons.map((l) => l.path)).toEqual(before);
    expect(fs.readdirSync(path.join(tmp, "vault/03_Courses/Weaving")).some((d) => d.includes("(replaced"))).toBe(false);
  });

  it("puts set-aside lessons back when a rewrite was cut off part way, and never undoes a finished one", async () => {
    const { restoreSetAside } = await import("@/lib/server/generate");
    const { getCourse } = await import("@/lib/server/vault");
    const root = path.join(tmp, "vault/03_Courses/Weaving");
    const before = getCourse("weaving")!.modules[0].lessons.map((l) => l.title);
    // a finished rewrite: Module I is there, so nothing moves
    expect(restoreSetAside("weaving", 1)).toBe(false);
    // the server stopped mid-rewrite: the module was set aside (twice in one second) and nothing came back
    fs.renameSync(path.join(root, "Module I"), path.join(root, "Module I (replaced 2099-01-01 000000 2)"));
    fs.mkdirSync(path.join(root, "Module I (writing)"));
    expect(getCourse("weaving")!.modules[0].lessons).toHaveLength(0);
    expect(restoreSetAside("weaving", 1)).toBe(true);
    expect(getCourse("weaving")!.modules[0].lessons.map((l) => l.title)).toEqual(before);
    fs.rmSync(path.join(root, "Module I (writing)"), { recursive: true });
  });

});

describe("background jobs", () => {
  it("keep running with nobody watching, and remember how they ended", async () => {
    const { startJob, getJob } = await import("@/lib/server/jobs");
    let finish!: () => void;
    startJob("t:1", async (send) => {
      send({ type: "stage", label: "Writing", step: 1, steps: 2 });
      await new Promise<void>((r) => (finish = r));
      return { ok: 1 };
    });
    expect(getJob("t:1")).toMatchObject({ status: "running", stage: { label: "Writing" } });
    // a second start while running joins the same job
    expect(startJob("t:1", async () => ({})).started).toBe(getJob("t:1")!.started);
    finish();
    await new Promise((r) => setTimeout(r, 10));
    expect(getJob("t:1")).toMatchObject({ status: "done", result: { ok: 1 } });
  });

  it("report a job cut off by a restart as interrupted, not as still running", async () => {
    const { getJob } = await import("@/lib/server/jobs");
    const f = path.join(tmp, "jobs.json");
    const saved = JSON.parse(fs.readFileSync(f, "utf8"));
    saved["t:gone"] = { key: "t:gone", status: "running", started: new Date().toISOString(), stage: { label: "x", step: 0, steps: 1 }, chars: 0, stageChars: 0 };
    fs.writeFileSync(f, JSON.stringify(saved));
    expect(getJob("t:gone")?.status).toBe("interrupted");
  });

  it("report failures with the reason", async () => {
    const { startJob, getJob } = await import("@/lib/server/jobs");
    startJob("t:2", async () => {
      throw new Error("Overloaded");
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(getJob("t:2")).toMatchObject({ status: "error" });
    expect(getJob("t:2")!.error).toBeTruthy();
  });
});
