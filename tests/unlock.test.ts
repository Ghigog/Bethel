import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/* Runs the unlock (PROTOCOLUS plan, the first lesson) and the lessons written ahead after it against a fake `claude` CLI. */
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
  fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ es: sys.includes("Write in Latin American Spanish"), sys: sys.slice(0, 80), input: input.slice(-200), exercise: /<exercise>\\n# Exercise I - Drill/.test(input), model: a[a.indexOf("--model") + 1], brief: (/<lesson_brief[^>]*>\\n(.*)\\n<\\/lesson_brief>/.exec(input) || [])[1] }) + "\\n");
  const out = (o) => process.stdout.write(JSON.stringify(o) + "\\n");
  out({ type: "system", subtype: "init", model: "claude-" + a[a.indexOf("--model") + 1] + "-5-5" });
  if (process.env.FAKE_FAIL && input.includes(process.env.FAKE_FAIL)) { out({ type: "result", subtype: "error", is_error: true, result: "Overloaded" }); return; }
  let text, structured;
  if (a.includes("--json-schema") && /Pass 3/.test(input)) { structured = { sections: [ { kind: "slots", title: "Three facts", instructions: "Record three facts.", items: ["Fact 1", "Fact 2", "Fact 3"], columns: [], rows: [], photos: [], words: 0, timer: false, waitMinutes: 0, blank: 0, feed: "", figure: "", lat: 0, lon: 0, widthKm: 0, layers: [], circlesKm: [], pins: 0 }, { kind: "nonsense", title: "x" } ] }; text = JSON.stringify(structured); }
  else if (/Pass 4/.test(input)) { if (process.env.FAKE_CHECK_FAIL) { out({ type: "result", subtype: "error", is_error: true, result: "Overloaded" }); return; } structured = /Genre Sort/.test(input.slice(input.indexOf("<board"))) || !process.env.FAKE_CHECK ? { required: [{ work: "Three facts", section: 1 }], add: [] } : JSON.parse(process.env.FAKE_CHECK); text = JSON.stringify(structured); }
  else if (/Plan the lecture|plan for this lesson's lecture/.test(input)) structured = JSON.parse(process.env.FAKE_LECTURE);
  else if (a.includes("--json-schema")) { structured = { lessons: [ { title: "Hear the Fifth", hours: 2, tags: ["ear"], focus: "f", brief: "Two strings, one fifth." }, { title: "Map the Circle", hours: 3, tags: ["keys"], focus: "g", brief: "Twelve fifths, one circle." }, { title: "Tune by Ear", hours: 2, tags: ["ear"], focus: "h", brief: "Beats slow to nothing." }, { title: "Tune a Lyre (Grand Challenge)", hours: 4, tags: ["lyre"], focus: "i", brief: "All of it at once." } ] }; text = JSON.stringify(structured); }
  else if (/Exercise I for this lesson/.test(input)) text = "# Exercise I - Drill\\n\\n## Briefing\\n\\n> [!question] Why?\\n> Think.";
  else if (process.env.FAKE_LESSON) text = process.env.FAKE_LESSON;
  else text = "## Scholar's Library\\n\\n- **Book** by Someone\\n\\n---\\n\\n# Lesson\\n\\n### 1. The Theoretical Anchor\\n$3:2$";
  out({ type: "result", subtype: "success", is_error: false, modelUsage: { ["claude-" + a[a.indexOf("--model") + 1] + "-5-5"]: { inputTokens: 100, cacheReadInputTokens: 20, cacheCreationInputTokens: 3, outputTokens: 1000 } }, result: text, ...(structured ? { structured_output: structured } : {}) });
});
`;

const calls = () => fs.readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l)) as { es: boolean; sys: string; model: string; input: string; exercise: boolean; brief?: string }[];

/** Wait for the lessons being written ahead. */
async function settled() {
  const { getJob, aheadKey } = await import("@/lib/server/jobs");
  while (getJob(aheadKey("weaving", 1))?.status === "running") await new Promise((r) => setTimeout(r, 20));
}

beforeAll(() => {
  const bin = path.join(tmp, "claude");
  fs.writeFileSync(bin, FAKE, { mode: 0o755 });
  process.env.CLAUDE_BIN = bin;
  fs.cpSync(path.resolve(__dirname, "fixtures/vault"), path.join(tmp, "vault"), { recursive: true });
});

describe("unlocking a module", () => {
  it("plans the module, then writes only its first lesson, its exercise and the board laid out from it", async () => {
    const { saveSettings } = await import("@/lib/server/settings");
    saveSettings({ provider: "cli" });
    const { unlockModule } = await import("@/lib/server/generate");
    const { getCourse } = await import("@/lib/server/vault");
    const { lessonsDue } = await import("@/lib/server/ahead");
    const stages: string[] = [];
    const half: number[] = [];
    await unlockModule("weaving", 1, (e) => {
      if (e.type === "stage") stages.push(e.label);
      if (e.type === "stage") half.push(getCourse("weaving")!.modules[0].lessons.length);
    });
    expect(stages).toEqual(["Laying out the lessons", "Writing Lesson 1: Hear the Fifth", "Writing the exercise for Lesson 1", "Laying out the whiteboard for Lesson 1"]);
    // the lesson shows only once all of it is there
    expect(half).toEqual([0, 0, 0, 0]);
    const mod = getCourse("weaving")!.modules[0];
    expect(mod.lessons.map((l) => [l.number, l.exerciseCount, l.board, l.hours])).toEqual([[1, 1, true, 2]]);
    expect(mod.planned.map((l) => [l.number, l.title, l.hours])).toEqual([[2, "Map the Circle", 3], [3, "Tune by Ear", 2], [4, "Tune a Lyre (Grand Challenge)", 4]]);
    expect(lessonsDue(mod)).toBe(1);
    const c = calls();
    expect(c.map((x) => x.model)).toEqual(["opus", "sonnet", "sonnet", "sonnet", "sonnet"]);
    expect(c[0].sys).toContain("Lead Laboratory Instructor");
    expect(c.some((x) => x.sys.includes("Senior Research Fellow"))).toBe(true);
    // the exercise is written from the lesson, and only then the board from the exercise
    expect(c.map((x) => x.exercise)).toEqual([false, false, false, true, true]);
    // and the board is then checked against both, once when nothing is missing
    expect(c[4].input).toContain("Pass 4.");
    expect(c[2].input).toContain("Write Exercise I");
    expect(fs.readdirSync(path.join(tmp, "vault/03_Courses/Weaving/Module I")).filter((f) => f.includes("draft"))).toEqual([]);
    expect(c[1].brief).toBe("Two strings, one fifth.");
    // the lesson's board plan is kept beside it, cleaned of anything Bethel cannot lay out
    const { readSpec } = await import("@/lib/server/board");
    const spec = readSpec(mod.lessons[0])!;
    expect(spec.sections.map((x) => [x.id, x.kind, x.items.length])).toEqual([["s1", "slots", 3]]);
    // what each step used is counted for the lesson; the module's outline is not one lesson's
    // (the board takes two: laying it out, and checking it)
    const { lessonTokens } = await import("@/lib/server/usage");
    const each = { fresh: 103, again: 20, written: 1000 };
    expect(lessonTokens("weaving/i/1")).toEqual({ total: 4492, steps: [{ step: "lesson", ...each }, { step: "exercise", ...each }, { step: "board", fresh: 206, again: 40, written: 2000 }] });
    expect(lessonTokens("weaving/i")?.steps).toEqual([{ step: "lessonMap", ...each }]);
    expect(lessonTokens("weaving/i/2")).toBeNull();
  });

  it("stays two lessons ahead of the ones passed, and ends with the Grand Challenge from Opus", async () => {
    const { writeAhead, lessonsDue } = await import("@/lib/server/ahead");
    const { getCourse, moduleFinished, isLastLesson, updateLessonField } = await import("@/lib/server/vault");
    const { modulesComplete } = await import("@/lib/server/plan");
    const mod = () => getCourse("weaving")!.modules[0];
    const pass = (n: number) => updateLessonField(mod().lessons[n - 1], "completed", true);
    const written = async () => {
      writeAhead("weaving", 1);
      await settled();
      return mod().lessons.map((l) => l.number);
    };
    expect(await written()).toEqual([1, 2]);
    // nothing more until a lesson is passed
    expect(await written()).toEqual([1, 2]);
    pass(1);
    expect(await written()).toEqual([1, 2, 3]);
    expect(isLastLesson(mod(), mod().lessons[2])).toBe(false);
    pass(2);
    pass(3);
    // every written lesson is passed, but the module is not finished while its outline holds more
    expect(moduleFinished(mod())).toBe(false);
    expect(modulesComplete(getCourse("weaving")!)).toBe(false);
    expect(await written()).toEqual([1, 2, 3, 4]);
    expect(lessonsDue(mod())).toBe(0);
    expect(isLastLesson(mod(), mod().lessons[3])).toBe(true);
    const last = calls().filter((c) => c.brief).pop()!;
    expect([last.brief, last.model]).toEqual(["All of it at once.", "opus"]);
    // the Grand Challenge is worked out in its exercise, so Opus writes that too
    expect(calls().slice(-4).map((c) => c.model)).toEqual(["opus", "opus", "sonnet", "sonnet"]);
    pass(4);
    expect(moduleFinished(mod())).toBe(true);
  });

  it("plans the time of lessons not written yet", async () => {
    const { getCourse } = await import("@/lib/server/vault");
    const { courseQueue } = await import("@/lib/server/plan");
    const c = getCourse("weaving")!;
    const m = c.modules[0];
    const [l] = m.lessons.splice(3, 1);
    m.planned = [{ number: 4, title: l.title, hours: 4, tags: [], focus: "", brief: "" }];
    expect(courseQueue(c, []).slice(0, 2).map((t) => [t.kind, t.lessonId, t.hours])).toEqual([["study", "weaving/i/4", 3.5], ["viva", "weaving/i/4", 0.5]]);
  });

  it("keeps the outline when a lesson fails, and goes on from it on the next try", async () => {
    const { unlockModule } = await import("@/lib/server/generate");
    const { getCourse } = await import("@/lib/server/vault");
    const root = path.join(tmp, "vault/03_Courses/Weaving");
    fs.renameSync(path.join(root, "Module I"), path.join(tmp, "module-i-kept"));
    process.env.FAKE_FAIL = "Pass 2";
    await expect(unlockModule("weaving", 1)).rejects.toThrow();
    delete process.env.FAKE_FAIL;
    expect(getCourse("weaving")!.modules[0]).toMatchObject({ lessons: [], planned: [{ number: 1 }, { number: 2 }, { number: 3 }, { number: 4 }] });
    const stages: string[] = [];
    await unlockModule("weaving", 1, (e) => e.type === "stage" && stages.push(e.label));
    expect(stages[0]).toBe("Writing Lesson 1: Hear the Fifth");
    expect(getCourse("weaving")!.modules[0].lessons).toHaveLength(1);
  });

  it.each([
    ["exercise", "Write Exercise I", ["Writing the exercise for Lesson 2", "Laying out the whiteboard for Lesson 2"]],
    ["whiteboard", "Pass 3", ["Laying out the whiteboard for Lesson 2"]],
  ])("opens no lesson without its %s, and keeps what was finished for the next try", async (_what, fail, rest) => {
    const { writeNextLesson } = await import("@/lib/server/generate");
    const { getCourse } = await import("@/lib/server/vault");
    const dir = path.join(tmp, "vault/03_Courses/Weaving/Module I");
    process.env.FAKE_FAIL = fail;
    await expect(writeNextLesson("weaving", 1)).rejects.toThrow();
    delete process.env.FAKE_FAIL;
    expect(getCourse("weaving")!.modules[0].lessons).toHaveLength(1);
    const stages: string[] = [];
    await writeNextLesson("weaving", 1, (e) => e.type === "stage" && stages.push(e.label));
    expect(stages).toEqual(rest);
    expect(getCourse("weaving")!.modules[0].lessons).toHaveLength(2);
    for (const f of fs.readdirSync(dir)) if (f.startsWith("Lesson 2")) fs.rmSync(path.join(dir, f));
  });

  it("gives work the board has no place for a section of its own, and opens the lesson even if the check fails", async () => {
    const { writeNextLesson } = await import("@/lib/server/generate");
    const { getCourse } = await import("@/lib/server/vault");
    const { readSpec } = await import("@/lib/server/board");
    const dir = path.join(tmp, "vault/03_Courses/Weaving/Module I");
    const made = async (env: Record<string, string>) => {
      const before = calls().length;
      Object.assign(process.env, env);
      await writeNextLesson("weaving", 1);
      for (const k of Object.keys(env)) delete process.env[k];
      const spec = readSpec(getCourse("weaving")!.modules[0].lessons[1])!;
      for (const f of fs.readdirSync(dir)) if (f.startsWith("Lesson 2")) fs.rmSync(path.join(dir, f));
      return { titles: spec.sections.map((s) => `${s.id} ${s.title}`), checks: calls().slice(before).filter((c) => c.input.includes("Pass 4.")).length };
    };
    const sort = { kind: "table", title: "Genre Sort", instructions: "One trait each.", columns: ["Defining trait"], rows: ["History", "Panegyric", "Invective", "Hagiography"], success: ["Four genres, one trait each"] };
    expect(await made({ FAKE_CHECK: JSON.stringify({ required: [{ work: "Genre Sort", section: 0 }], add: [{ after: 0, section: sort }] }) })).toEqual({ titles: ["s1 Genre Sort", "s2 Three facts"], checks: 2 });
    expect(await made({ FAKE_CHECK_FAIL: "1" })).toEqual({ titles: ["s1 Three facts"], checks: 2 });
  });

  it.each([["there when Claude plans it", ""], ["missing when Claude fails, and the lesson opens all the same", "Plan the lecture"]])("a new lesson's lecture is %s", async (_what, fail) => {
    const { writeNextLesson } = await import("@/lib/server/generate");
    const { getCourse } = await import("@/lib/server/vault");
    const dir = path.join(tmp, "vault/03_Courses/Weaving/Module I");
    const fixture = (f: string) => fs.readFileSync(path.resolve(__dirname, "fixtures/lectures", f), "utf8");
    Object.assign(process.env, { FAKE_LESSON: fixture("noon-sun.md"), FAKE_LECTURE: fixture("noon-sun.json"), FAKE_FAIL: fail });
    const stages: string[] = [];
    await writeNextLesson("weaving", 1, (e) => e.type === "stage" && stages.push(e.label));
    for (const k of ["FAKE_LESSON", "FAKE_LECTURE", "FAKE_FAIL"]) delete process.env[k];
    expect(stages.pop()).toBe("Preparing the lecture for Lesson 2");
    expect(getCourse("weaving")!.modules[0].lessons).toHaveLength(2);
    expect(fs.readdirSync(dir).filter((f) => f.endsWith(".lecture.json"))).toHaveLength(fail ? 0 : 1);
    for (const f of fs.readdirSync(dir)) if (f.startsWith("Lesson 2")) fs.rmSync(path.join(dir, f));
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

describe("writing a module again", () => {
  it("keeps the old module aside with its history, and starts the new one unread", async () => {
    const { findCourse, restartModule } = await import("@/lib/server/restart");
    const { getCourse, updateLessonField } = await import("@/lib/server/vault");
    const { lessonEvents, allEvents, record } = await import("@/lib/server/events");
    const { getJob, unlockKey } = await import("@/lib/server/jobs");
    const root = path.join(tmp, "vault/03_Courses/Weaving");
    const mod = () => getCourse("weaving")!.modules[0];
    expect(() => findCourse("nothing like it")).toThrow(/0 courses/);
    expect(findCourse("WEAV").slug).toBe("weaving");
    const id = mod().lessons[0].id;
    record("read", { course: "Weaving", lesson: id });
    record("viva", { course: "Weaving", lesson: "weaving/ii/1", meta: { resolved: [id, "weaving/i/10"] } });

    // examined work is never set aside
    updateLessonField(mod().lessons[0], "completed", true);
    expect(() => restartModule("weaving", 1)).toThrow(/already passed/);
    expect(lessonEvents(id)).toHaveLength(1);
    updateLessonField(mod().lessons[0], "completed", false);

    const old = fs.readdirSync(path.join(root, "Module I")).sort();
    const kept = restartModule("weaving", 1);
    expect(kept.lessons).toBeGreaterThan(0);
    expect(fs.readdirSync(path.join(tmp, "vault", kept.aside)).sort()).toEqual(old);
    expect(() => restartModule("weaving", 1)).toThrow();
    while (getJob(unlockKey("weaving", 1))?.status === "running") await new Promise((r) => setTimeout(r, 20));
    await settled();
    expect(mod().lessons.map((l) => l.number)).toEqual([1, 2]);
    expect(lessonEvents(id)).toEqual([]);
    expect(allEvents().some((e) => e.type === "read" && e.lesson?.startsWith(`${id} (before`))).toBe(true);
    const resolved = allEvents().pop()!.meta!.resolved as string[];
    expect(resolved[0]).toMatch(/^weaving\/i\/1 \(before/);
    expect(resolved[1]).toBe("weaving/i/10");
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

describe("a lesson in the student's own language", () => {
  const md = `> [!quote] The Proctor's Statement\n> Teje.\n\n## Modules\n\n> [!info]- Module I: La urdimbre (Tensión)\n> ### Anchor\n> El hilo.\n> ### Challenge\n> **La faja.** Teje una.\n`;
  it("is written in Spanish from first to last, says so in its file, and is added to in Spanish after the setting has changed", async () => {
    const { saveSettings } = await import("@/lib/server/settings");
    const { unlockModule, writeExercise } = await import("@/lib/server/generate");
    const { getCourse, readFile } = await import("@/lib/server/vault");
    fs.mkdirSync(path.join(tmp, "vault/03_Courses/Telar"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "vault/03_Courses/Telar/Telar Grand Syllabus.md"), `# Telar Grand Syllabus\n\n${md}`);
    fs.rmSync(log);
    saveSettings({ language: "es" });
    await unlockModule("telar", 1);
    expect(calls().map((c) => c.es)).toEqual([true, true, true, true, true]);
    const lesson = getCourse("telar")!.modules[0].lessons[0];
    expect(readFile(lesson.path)).toMatch(/^---\n[\s\S]*\nlanguage: es\n---/);
    fs.rmSync(log);
    saveSettings({ language: "en" });
    await writeExercise(lesson.id, "", () => {});
    expect(calls().map((c) => c.es)).toEqual([true]);
  });
});
