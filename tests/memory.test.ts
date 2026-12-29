import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseRecovery, restDays } from "@/lib/recovery";
import { parseVivaNote } from "@/lib/vivanote";
import { buildPlan, PlanTask } from "@/lib/schedule";

/* The Examiner's memory and the Recovery Period, end to end against a fake `claude` CLI. */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bb-memory-"));
process.env.DATA_DIR = tmp;
const log = path.join(tmp, "calls.log");

const FAKE = `#!/usr/bin/env node
const fs = require("fs");
const a = process.argv.slice(2);
if (a[0] === "--version") { console.log("9 (Claude Code)"); process.exit(0); }
if (a[0] === "auth") { console.log(JSON.stringify({ loggedIn: true })); process.exit(0); }
let input = ""; process.stdin.on("data", (d) => (input += d)); process.stdin.on("end", () => {
  const schema = a.includes("--json-schema") ? a[a.indexOf("--json-schema") + 1] : "";
  fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ input, schema: schema.slice(0, 40) }) + "\\n");
  let s = null, text = "## Scholar's Library\\n\\n---\\n\\n# Lesson\\n\\n### 7. Recovery Period\\n48 hours.";
  if (/blindSpotTitle/.test(schema)) s = { opening: "Sit.", precision: "p", deviation: "d", questions: [{ title: "A", text: "a?" }, { title: "B", text: "b?" }, { title: "C", text: "c?" }], probe: "why?", blindSpotTitle: "Glaze chemistry", blindSpot: "Review fluxes." };
  else if (/followUp/.test(schema)) s = { feedback: "Sound.", mood: "satisfied", followUp: "" };
  else if (/timingNote/.test(schema)) s = { timingNote: "Half as long again; the kiln was the friction.", timeRatio: 1.5, verdict: "Pass", summary: "Sound work.", closing: "Go.", resolved: ["pottery/i/1", "not/a/lesson"] };
  else if (/lessons/.test(schema)) s = { lessons: [{ title: "Centre the Clay", hours: 2, tags: ["wheel"], focus: "f" }] };
  else if (/Pass 3/.test(input)) s = { sections: [{ kind: "slots", title: "Facts", instructions: "Three facts.", items: ["1", "2", "3"] }] };
  else if (/Exercise I for this lesson/.test(input)) text = "# Exercise I - Drill\\n\\n## Briefing\\n\\nDo it.";
  process.stdout.write(JSON.stringify({ type: "result", subtype: "success", is_error: false, result: s ? JSON.stringify(s) : text, ...(s ? { structured_output: s } : {}) }) + "\\n");
});
`;

const L1_VIVA = "03_Courses/Pottery/Module I/Lesson 1 - Viva Voce.md";

beforeAll(async () => {
  const bin = path.join(tmp, "claude");
  fs.writeFileSync(bin, FAKE, { mode: 0o755 });
  process.env.CLAUDE_BIN = bin;
  fs.cpSync(path.resolve(__dirname, "fixtures/vault"), path.join(tmp, "vault"), { recursive: true });
  // the first lesson's note, as the Examiner would have left it
  fs.appendFileSync(
    path.join(tmp, "vault", L1_VIVA),
    "\n---\n\n# Blind Spot\n\n> [!tip] Review Before Moving On\n> **Curing.**\n\nYou trust the feel of the clay. Review drying times.\n\n---\n\n# Reflective Timing Audit\n\n> [!question] For Your Records\n> How long?\n\nFour hours, not two.\n\n==**Examiner's Note:** Twice the estimate; the apparatus was the friction.==\n",
  );
  const { saveSettings } = await import("@/lib/server/settings");
  saveSettings({ provider: "cli" });
});

const calls = () => fs.readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l) as { input: string; schema: string });

describe("the Recovery Period", () => {
  it("reads the lengths lessons actually write", () => {
    expect(parseRecovery("- Recovery Period: 24h")?.hours).toBe(24);
    expect(parseRecovery("**The Recovery Period:** 2 Hours (Rest your arm).")?.hours).toBe(2);
    expect(parseRecovery("### 7. Recovery Period\n4 Hours.\n\n---")?.hours).toBe(4);
    expect(parseRecovery("### 6. Recovery Period\nOvernight. Let the unfairness of the distribution sink in.")?.hours).toBe(12);
    expect(parseRecovery("### 7. Recovery Period\nRest well.\n\n- Deep Work Block: 3h\n- Recovery Period: 7 days")?.hours).toBe(168);
    expect(parseRecovery("**The Recovery Period:** 0 Hours. You are done.")?.hours).toBe(0);
    expect(parseRecovery("No such section")).toBeNull();
    expect([0, 4, 12, 24, 48, 168].map(restDays)).toEqual([0, 0, 1, 1, 2, 7]);
  });

  it("keeps the rest between lessons and gives the hours to another course", () => {
    const t = (title: string, kind: PlanTask["kind"], extra: Partial<PlanTask> = {}): PlanTask => ({ course: "C", courseSlug: "c", color: "#000", kind, lessonId: title, module: 1, title, hours: kind === "viva" ? 0.5 : 1, ...extra });
    const other: PlanTask[] = [1, 2, 3, 4, 5, 6].map((n) => ({ ...t(`x${n}`, "study"), course: "D", courseSlug: "d" }));
    const today = "2026-12-07"; // Monday
    const mine = [t("a", "study", { restDays: 3 }), t("a", "viva"), t("b", "study"), t("b", "viva")];
    const { sessions, rests } = buildPlan({ today, studyDays: [0, 1, 2, 3, 4, 5, 6], weeklyHours: 14, queues: [mine] });
    const day = (title: string, kind: string, from = sessions) => from.find((s) => s.title === title && s.kind === kind)!.date;
    expect(day("a", "study")).toBe("2026-12-07");
    expect(day("a", "viva")).toBe("2026-12-08"); // the Viva is not held back by the rest
    expect(day("b", "study")).toBe("2026-12-10"); // three days after the work
    expect(rests).toEqual([{ course: "C", courseSlug: "c", color: "#000", after: "a", from: "2026-12-08", until: "2026-12-10" }]);
    // with a second course, the hours of a rest day go to it
    const two = buildPlan({ today, studyDays: [0, 1, 2, 3, 4, 5, 6], weeklyHours: 14, queues: [mine, other] }).sessions;
    expect(day("b", "study", two) >= "2026-12-10").toBe(true);
    expect(two.filter((s) => s.date === "2026-12-09").reduce((n, s) => n + s.minutes, 0)).toBe(120);
    // a rest already running when the plan is drawn
    const late = buildPlan({ today, studyDays: [0, 1, 2, 3, 4, 5, 6], weeklyHours: 14, queues: [[t("b", "study", { notBefore: "2026-12-09" })]] });
    expect(late.sessions[0].date).toBe("2026-12-09");
    // ... is shown as rest, and a Viva whose exercise was done today waits for tomorrow
    const running = buildPlan({ today, studyDays: [0, 1, 2, 3, 4, 5, 6], weeklyHours: 14, queues: [[t("a", "viva", { notBefore: "2026-12-08" }), t("b", "study", { notBefore: "2026-12-10", restAfter: { title: "a", from: "2026-12-08" } })]] });
    expect(running.sessions.map((s) => s.date)).toEqual(["2026-12-08", "2026-12-10"]);
    expect(running.rests).toEqual([{ course: "C", courseSlug: "c", color: "#000", after: "a", from: "2026-12-08", until: "2026-12-10" }]);
  });
});

describe("the Examiner's memory", () => {
  it("reads the blind spot and timing note back out of a note", () => {
    const n = parseVivaNote(fs.readFileSync(path.join(tmp, "vault", L1_VIVA), "utf8"));
    expect(n.blindTitle).toBe("Curing");
    expect(n.blindBody).toContain("Review drying times");
    expect(n.blindBody).not.toContain("[!tip]");
    expect(n.timingAnswer).toBe("Four hours, not two.");
    expect(n.timingNote).toContain("Twice the estimate");
    const house = parseVivaNote(fs.readFileSync(path.resolve(__dirname, "../prompts/examples/viva.md"), "utf8"));
    expect(house.blindTitle).toContain("Secondary Products Revolution");
  });

  it("carries open blind spots into the next Viva and records the ones resolved", async () => {
    const viva = await import("@/lib/server/viva");
    const { allEvents, profile } = await import("@/lib/server/events");
    const { examinerRecord } = await import("@/lib/server/memory");
    const { getCourse, readFile } = await import("@/lib/server/vault");

    // a closing reflection is kept beside the lesson, is not itself a lesson, and reaches the Examiner
    const { addReflection, lessonReflections, reflectionsPath } = await import("@/lib/server/reflections");
    const l2 = getCourse("pottery")!.modules[0].lessons[1];
    addReflection(l2, "read", "  Heat changes the clay itself.\nI rushed the reading.  ", "2026-12-07");
    addReflection(l2, "exercise", "The second firing cracked; I opened the kiln early.", "2026-12-08");
    expect(reflectionsPath(l2)).toBe("03_Courses/Pottery/Module I/Lesson 2 - Reflections.md");
    expect(lessonReflections(l2)).toEqual([
      { date: "2026-12-07", after: "read", text: "Heat changes the clay itself. I rushed the reading." },
      { date: "2026-12-08", after: "exercise", text: "The second firing cracked; I opened the kiln early." },
    ]);
    expect(() => addReflection(l2, "read", "   ")).toThrow();
    expect(getCourse("pottery")!.modules[0].lessons.map((l) => l.title)).toEqual(["Clay", "Fire"]);
    expect(allEvents().length).toBe(0); // a reflection is not a study event and earns nothing

    let row = await viva.startViva("pottery/i/2", "I fired three pots.", []);
    const opened = calls()[0].input;
    expect(opened).toContain("<student_reflections");
    expect(opened).toContain("after the exercise: The second firing cracked; I opened the kiln early.");
    expect(opened).toContain("<examiner_record");
    expect(opened).toContain('<blind_spot lesson="pottery/i/1"');
    expect(opened).toContain("Review drying times");
    expect(opened).toContain("Twice the estimate");
    expect(opened).toContain("still open");
    expect(row.state.carried).toEqual([{ lesson: "pottery/i/1", from: "Module I, Lesson 1: Clay", title: "Curing" }]);

    for (let i = 0; i < 4; i++) row = await viva.answerViva(row.id, "My answer.");
    // the last question asks for the time and for anything else about the course, and the verdict waits for it
    expect(row.status).toBe("open");
    expect(row.state.timing.ask).toContain("any other feedback you have about this course");
    row = await viva.answerViva(row.id, "Three hours; the kiln held me up.\n\nAlso, I'd like more drawings.");
    expect(row.status).toBe("done");
    // only a blind spot the Examiner was shown can be resolved
    expect(row.state.resolved!.map((b) => b.lesson)).toEqual(["pottery/i/1"]);
    const e = allEvents().filter((x) => x.type === "viva").pop()!;
    expect(e.meta).toMatchObject({ verdict: "Pass", timeRatio: 1.5, resolved: ["pottery/i/1"] });
    expect(profile([1, 3, 6]).seals.has("conversion")).toBe(true);
    expect(readFile("03_Courses/Pottery/Module I/Lesson 2 - Viva Voce.md")).toContain("> - **Curing** (Module I, Lesson 1: Clay)");

    const rec = examinerRecord(getCourse("pottery")!, allEvents());
    expect(rec.open.map((b) => b.lesson)).toEqual(["pottery/i/2"]); // the old one is closed, the new one is open
    expect(rec.open[0].title).toBe("Glaze chemistry");
    expect(rec.pace).toBe(1.5);
  });

  it("hands the record to PROTOCOLUS when the next module is unlocked, and reads the new lesson's Recovery Period", async () => {
    const { unlockModule } = await import("@/lib/server/generate");
    const { getCourse } = await import("@/lib/server/vault");
    const before = calls().length;
    await unlockModule("pottery", 2);
    const mine = calls().slice(before);
    expect(mine[0].input).toContain("<examiner_record");
    expect(mine[0].input).toContain("Glaze chemistry");
    expect(mine[0].input).toContain("about 1.5 times the estimates");
    expect(mine[0].input).toContain("set each Temporal Weight by the student's real pace");
    expect(mine[1].input).toContain("<examiner_record");
    // the student's own words reach the plan, the lesson and its exercise, from this module's first lesson on
    const written = [mine[0], mine[1], mine.find((c) => /Exercise I for this lesson/.test(c.input))!];
    for (const c of written) {
      expect(c.input).toContain("<student_feedback");
      expect(c.input).toContain("Also, I'd like more drawings.");
      expect(c.input).toContain("follow any other wish about how the course is written");
    }
    const lesson = getCourse("pottery")!.modules[1].lessons[0];
    expect(lesson.recoveryHours).toBe(48);
  });

  it("shapes the next lesson of the same module: the answer is saved before that lesson is written", async () => {
    const viva = await import("@/lib/server/viva");
    const { examinerRecord } = await import("@/lib/server/memory");
    const { allEvents } = await import("@/lib/server/events");
    const { getCourse, writeOutline } = await import("@/lib/server/vault");
    const mod = () => getCourse("pottery")!.modules[1];
    // Lesson 1 is there to be passed and two more are planned
    writeOutline(mod().dir!, ["Centre the Clay", "Pull the Wall", "Trim the Foot"].map((title) => ({ title, hours: 2, tags: [], focus: "f", brief: "" })));
    const before = calls().length;
    const examine = async (last: string) => {
      let row = await viva.startViva("pottery/ii/1", "I centred ten balls.", []);
      while (row.status === "open") row = await viva.answerViva(row.id, row.state.current < row.state.questions.length ? "My answer." : last);
    };
    await examine("Twenty minutes. Fewer formulas, please.");
    await expect.poll(() => mod().lessons.length, { timeout: 20000 }).toBe(3);
    const lessons = calls().slice(before).filter((c) => /Pass 2\. Write the complete file/.test(c.input));
    expect(lessons.length).toBe(2);
    for (const c of lessons) expect(c.input).toContain("Fewer formulas, please.");

    // examined again, the first answer still counts
    await examine("Better this time.");
    const said = examinerRecord(getCourse("pottery")!, allEvents()).feedback.map((f) => f.text);
    expect(said).toEqual(["Four hours, not two.", "Three hours; the kiln held me up.\n\nAlso, I'd like more drawings.", "Twenty minutes. Fewer formulas, please.", "Better this time."]);
  }, 30000);
});
