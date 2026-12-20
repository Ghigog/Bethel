import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/* A module ends in its Grand Challenge and a course ends in a Capstone Defence, against a fake `claude` CLI. */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bb-capstone-"));
process.env.DATA_DIR = tmp;
const log = path.join(tmp, "calls.log");
const verdictFile = path.join(tmp, "verdict");

const FAKE = `#!/usr/bin/env node
const fs = require("fs");
const a = process.argv.slice(2);
if (a[0] === "--version") { console.log("9 (Claude Code)"); process.exit(0); }
if (a[0] === "auth") { console.log(JSON.stringify({ loggedIn: true })); process.exit(0); }
let input = ""; process.stdin.on("data", (d) => (input += d)); process.stdin.on("end", () => {
  const schema = a.includes("--json-schema") ? a[a.indexOf("--json-schema") + 1] : "";
  fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ input }) + "\\n");
  let s;
  if (/blindSpotTitle/.test(schema)) s = { opening: "Sit.", precision: "p", deviation: "d", questions: [{ title: "A", text: "a?" }, { title: "B", text: "b?" }, { title: "C", text: "c?" }], probe: "why?", blindSpotTitle: "Annealing", blindSpot: "Review cooling curves." };
  else if (/followUp/.test(schema)) s = { feedback: "Sound.", mood: "satisfied", followUp: "" };
  else s = { timingNote: "On time.", timeRatio: 1, verdict: fs.readFileSync(${JSON.stringify(verdictFile)}, "utf8"), summary: "Judged.", closing: "Go.", resolved: [] };
  process.stdout.write(JSON.stringify({ type: "result", subtype: "success", is_error: false, result: JSON.stringify(s), structured_output: s }) + "\\n");
});
`;

const DIR = "03_Courses/Glass";
const SYLLABUS = `# Glass Grand Syllabus

> [!info]- Module I: Sand to Sheet
> ### Anchor
> Melt and form.
> ### Challenge
> **The Clear Pane.** Cast one pane with no bubbles.
> ### Heuristic
> "Slow is clear."
> ### References
> - [ ] *On Glass*, Chapter 2

---
# The Final Capstone

## The Lantern

Build a working lantern of four panes.

---
# Estimate: Total Hours - 60
`;
const lesson = (n: number, title: string) => `---\naliases:\ntags:\n  - lesson\nimage:\ntotal time (hrs): 2\ndeadline:\ncompleted: false\n---\n\n# ${title}\n\nBody.\n`;

beforeAll(async () => {
  const bin = path.join(tmp, "claude");
  fs.writeFileSync(bin, FAKE, { mode: 0o755 });
  process.env.CLAUDE_BIN = bin;
  const dir = path.join(tmp, "vault", DIR, "Module I");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(tmp, "vault", DIR, "Glass Grand Syllabus.md"), SYLLABUS);
  fs.writeFileSync(path.join(dir, "Lesson 1 - Melt.md"), lesson(1, "Melt"));
  fs.writeFileSync(path.join(dir, "Lesson 2 - The Clear Pane (Grand Challenge).md"), lesson(2, "The Clear Pane"));
  const { saveSettings } = await import("@/lib/server/settings");
  saveSettings({ provider: "cli" });
});

const calls = () => fs.readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l) as { input: string });

async function sit(id: string, verdict: string) {
  const viva = await import("@/lib/server/viva");
  fs.writeFileSync(verdictFile, verdict);
  const before = fs.existsSync(log) ? calls().length : 0;
  let row = await viva.startViva(id, "Here is my work.", []);
  for (let i = 0; i < 5; i++) row = await viva.answerViva(row.id, "My answer.");
  return { row, opened: calls()[before].input };
}

describe("finishing the work", () => {
  it("reads the Capstone from the syllabus and keeps it locked until the modules are done", async () => {
    const { getCourse } = await import("@/lib/server/vault");
    const { capstoneState, courseQueue } = await import("@/lib/server/plan");
    const { allEvents } = await import("@/lib/server/events");
    const viva = await import("@/lib/server/viva");
    const c = getCourse("glass")!;
    expect(c.capstoneTitle).toBe("The Lantern");
    expect(capstoneState(c, allEvents()).state).toBe("locked");
    expect(courseQueue(c, allEvents()).some((t) => t.kind === "defence")).toBe(false);
    await expect(viva.startViva("glass/capstone", "early", [])).rejects.toThrow(/every module is finished/);
  });

  it("judges only the last lesson of a module against its Grand Challenge", async () => {
    const first = await sit("glass/i/1", "Pass");
    expect(first.opened).not.toContain("<grand_challenge");
    expect(first.opened).not.toContain("<module_reading");

    // the module's References are checkboxes in the syllabus, there for the student's reference: never planned or examined
    const { getCourse, readFile, readingSummary } = await import("@/lib/server/vault");
    const { markReference } = await import("@/lib/server/reading");
    const { currentPlan } = await import("@/lib/server/plan");
    const { allEvents } = await import("@/lib/server/events");
    expect(getCourse("glass")!.modules[0].references).toMatchObject([{ index: 0, text: "*On Glass*, Chapter 2", state: "open" }]);
    expect(currentPlan("2026-12-07").sessions.some((x) => (x.kind as string) === "reading")).toBe(false);
    markReference("glass", 1, 0, "aside");
    expect(readFile(`${DIR}/Glass Grand Syllabus.md`)).toContain("> - [-] *On Glass*, Chapter 2");
    markReference("glass", 1, 0, "read");
    expect(readFile(`${DIR}/Glass Grand Syllabus.md`)).toContain("> - [x] *On Glass*, Chapter 2");
    const g = getCourse("glass")!;
    expect(g.modules[0].references[0].state).toBe("read");
    expect(readingSummary(g)).toEqual({ read: 1, total: 1, through: ["On Glass"] });
    expect(g.capstoneTitle).toBe("The Lantern"); // the rest of the syllabus is untouched
    expect(allEvents().filter((e) => e.type === "reading")).toHaveLength(1);

    const last = await sit("glass/i/2", "Pass");
    expect(last.opened).not.toContain("<module_reading"); // the Examiner does not ask about the reading
    expect(last.opened).toContain('<grand_challenge module="I"');
    expect(last.opened).toContain("Cast one pane with no bubbles");
    expect(last.opened).toContain("a pass here says the Challenge has been solved");
  });

  it("opens the Capstone when every module is finished, and does not graduate before it is defended", async () => {
    const { getCourse } = await import("@/lib/server/vault");
    const { capstoneState, courseQueue } = await import("@/lib/server/plan");
    const { allEvents, profile } = await import("@/lib/server/events");
    const c = getCourse("glass")!;
    expect(capstoneState(c, allEvents()).state).toBe("ready");
    expect(courseQueue(c, allEvents()).map((t) => t.kind)).toEqual(["capstone", "defence"]);
    const p = profile([1, 3, 6]);
    expect(p.seals.has("module")).toBe(true);
    expect(p.seals.has("course")).toBe(false); // every lesson passed is not yet Graduate
    expect(p.work.capstones).toBe(0);
  });

  it("holds a Capstone Defence over the whole course; a Re-examine loses nothing, a pass completes the course", async () => {
    const { getCourse, readFile, fileExists } = await import("@/lib/server/vault");
    const { capstoneState, courseQueue } = await import("@/lib/server/plan");
    const { allEvents, profile } = await import("@/lib/server/events");

    const again = await sit("glass/capstone", "Re-examine");
    expect(again.opened).toContain('<final_capstone course="Glass">');
    expect(again.opened).toContain("Build a working lantern");
    expect(again.opened).toContain('<grand_challenge module="I"');
    expect(again.opened).toContain("This is the Capstone Defence");
    expect(again.opened).toContain("Annealing"); // blind spots from the course's Vivas are in front of the Examiner
    expect(again.row.state.kind).toBe("capstone");
    let c = getCourse("glass")!;
    expect(c.capstoneVerdict).toBe("Re-examine");
    expect(capstoneState(c, allEvents())).toMatchObject({ state: "ready", attempts: 1 });
    expect(profile([1, 3, 6]).work.capstones).toBe(0);
    expect(c.modules[0].lessons.every((l) => l.completed)).toBe(true);

    await sit("glass/capstone", "Pass with Distinction");
    c = getCourse("glass")!;
    expect(capstoneState(c, allEvents()).state).toBe("passed");
    expect(courseQueue(c, allEvents())).toEqual([]);
    expect(readFile(`${DIR}/Capstone - Viva Voce.md`)).toContain("Pass with Distinction");
    expect(fileExists(`${DIR}/Capstone - Viva Voce (attempt 1).md`)).toBe(true);
    const p = profile([1, 3, 6]);
    expect(p.seals.has("course")).toBe(true);
    expect(p.work.capstones).toBe(1);
    expect(p.rank.rank).toBe("Scholar"); // the ladder is climbed rung by rung: one module and its Capstone is not yet Adept
  });
});
