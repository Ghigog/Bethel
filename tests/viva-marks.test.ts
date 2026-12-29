import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { normaliseSpec } from "@/lib/board/spec";

/* The Examiner marks a lesson's board at the start of its Viva Voce, against a fake `claude` CLI. */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bb-marks-"));
process.env.DATA_DIR = tmp;
const log = path.join(tmp, "calls.log");
const DIR = "03_Courses/Pottery/Module I";
const FIRE = { path: `${DIR}/Lesson 2 - Fire.md` };

const MARKS = [
  { section: 0, where: "section", item: 0, column: 0, pen: "blue", sign: "none", comment: "Come and explain this.", loud: false },
  { section: 2, where: "section", item: 0, column: 0, pen: "red", sign: "cross", comment: "This has not been started. What happened?", loud: true },
  { section: 1, where: "item", item: 1, column: 2, pen: "red", sign: "circle", comment: "Cone 6 is **not** 900.", loud: false },
  { section: 1, where: "done", item: 0, column: 0, pen: "red", sign: "cross", comment: "0/1. Not ticked.", loud: false },
  { section: 7, where: "section", item: 0, column: 0, pen: "green", sign: "tick", comment: "No such section.", loud: false },
];
const TALLY = [{ section: 1, finding: "1 of 2 right", pen: "blue" }, { section: 2, finding: "Not started", pen: "red" }];

const FAKE = `#!/usr/bin/env node
const fs = require("fs");
const a = process.argv.slice(2);
if (a[0] === "--version") { console.log("9 (Claude Code)"); process.exit(0); }
if (a[0] === "auth") { console.log(JSON.stringify({ loggedIn: true })); process.exit(0); }
let input = ""; process.stdin.on("data", (d) => (input += d)); process.stdin.on("end", () => {
  const schema = a.includes("--json-schema") ? a[a.indexOf("--json-schema") + 1] : "";
  fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ input, schema }) + "\\n");
  let s;
  if (/blindSpotTitle/.test(schema)) s = { opening: "Sit.", precision: "p", deviation: "d", questions: [{ title: "A", text: "a?" }, { title: "B", text: "b?" }, { title: "C", text: "c?" }], probe: "why?", blindSpotTitle: "Glaze", blindSpot: "Review it.", marks: ${JSON.stringify(MARKS)}, tally: ${JSON.stringify(TALLY)} };
  else if (/followUp/.test(schema)) s = { feedback: "Sound.", mood: "satisfied", followUp: "" };
  else s = { verdict: "Re-examine", summary: "The shelf is missing.", closing: "Do it and come back.", resolved: [], putRight: fs.existsSync(${JSON.stringify(path.join(tmp, "right.json"))}) ? JSON.parse(fs.readFileSync(${JSON.stringify(path.join(tmp, "right.json"))}, "utf8")) : [] };
  const whole = JSON.stringify(s);
  for (let i = 0; i < whole.length; i += 40) process.stdout.write(JSON.stringify({ type: "stream_event", event: { type: "content_block_delta", delta: i % 80 ? { type: "input_json_delta", partial_json: whole.slice(i, i + 40) } : { type: "text_delta", text: whole.slice(i, i + 40) } } }) + "\\n");
  process.stdout.write(JSON.stringify({ type: "result", subtype: "success", is_error: false, result: JSON.stringify(s), structured_output: s }) + "\\n");
});
`;

const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l) as { input: string; schema: string }) : []);
const asked = () => { const c = calls().pop()!; return { ...c, props: Object.keys(JSON.parse(c.schema).properties) }; };
const SCENE = JSON.stringify({ type: "excalidraw", version: 2, files: {}, elements: [
  { id: "s1", type: "frame", x: 0, y: 0, width: 500, height: 500, customData: { bethel: { s: "s1", own: true } } },
  { id: "s1:cell:0:1", type: "rectangle", x: 0, y: 0, width: 200, height: 60, frameId: "s1", customData: { bethel: { s: "s1", k: "cell:0:1", own: true } } },
  { id: "t", type: "text", x: 0, y: 0, width: 9, height: 9, text: "900", containerId: "s1:cell:0:1", frameId: "s1" },
] });

const start = async (fields: Record<string, string>) => {
  const { POST } = await import("@/app/api/viva/start/route");
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  const res = await POST(new Request("http://x/api/viva/start", { method: "POST", body: form }));
  const text = await res.text();
  return { status: res.status, last: JSON.parse(text.trim().split("\n").pop()!) };
};
const board = async (id: string[]) => {
  const { GET } = await import("@/app/api/board/[...id]/route");
  return (await GET(new Request("http://x/api/board"), { params: Promise.resolve({ id }) })).json();
};

const PLAN = normaliseSpec({ sections: [
  { kind: "table", title: "The firing", columns: ["Cone", "Heat"], rows: ["First", "Second"], success: ["Both read"] },
  { kind: "statement", title: "The shelf" },
] });

beforeAll(async () => {
  fs.cpSync(path.resolve(__dirname, "fixtures/vault"), path.join(tmp, "vault"), { recursive: true });
  const bin = path.join(tmp, "claude");
  fs.writeFileSync(bin, FAKE, { mode: 0o755 });
  process.env.CLAUDE_BIN = bin;
  const { saveSettings } = await import("@/lib/server/settings");
  saveSettings({ provider: "cli" });
  const full = path.join(tmp, "vault", FIRE.path);
  fs.writeFileSync(full, fs.readFileSync(full, "utf8").replace(/^---\n/, "---\nboard: true\n"));
  const { writeSpec } = await import("@/lib/server/board");
  writeSpec(FIRE.path, PLAN);
});

describe("a board at the Viva Voce", () => {
  it("is refused unfinished unless the student says so, and a board never touched can then be marked", async () => {
    const no = await start({ lesson: "pottery/i/2" });
    expect(no.status).toBe(400);
    expect(no.last.error).toMatch(/^The board isn't finished yet\./);
    expect(calls()).toEqual([]);

    const { readBoard, readMarks } = await import("@/lib/server/board");
    const { last } = await start({ lesson: "pottery/i/2", unfinished: "1" });
    expect(last.type).toBe("done");
    expect(last.viva.unfinished).toBe(true);
    expect(asked().input).toContain('title="The shelf"');
    expect(readBoard(FIRE)).toBeNull(); // the student's file is not made or changed by marking
    const { abandonViva } = await import("@/lib/server/viva");
    abandonViva(last.viva.id);
    expect(readMarks(FIRE)).toBeNull();
  });

  it("is marked: the marks are kept beside it, shown to the student, and the board itself is left alone", async () => {
    const { marksPath, readBoard, readMarks, writeBoard } = await import("@/lib/server/board");
    expect(marksPath(FIRE)).toBe(`${DIR}/Lesson 2 - Fire.marks.json`);
    writeBoard(FIRE, SCENE);
    expect((await board(["pottery", "i", "2"])).marks).toBeNull();
    const { last } = await start({ lesson: "pottery/i/2", unfinished: "1" });
    const v = last.viva;
    expect(v.history).toBeUndefined();
    expect(v.unfinished).toBe(true);
    expect(v.marks).toHaveLength(4); // the one on a section that is not there is gone
    expect(v.marks[2]).toEqual({ section: "s1", where: "item", item: 0, column: 1, pen: "red", sign: "circle", text: "Cone 6 is not 900.", loud: false });
    expect(v.tally).toEqual([{ title: "The firing", finding: "1 of 2 right", pen: "blue" }, { title: "The shelf", finding: "Not started", pen: "red" }]);

    const a = asked();
    expect(a.props).toEqual(expect.arrayContaining(["marks", "tally", "opening"]));
    expect(a.input).toContain("chose to hand it in as it is");
    expect(a.input).toContain("- Section 1 · The firing: 3 cells to fill");
    expect(a.input).toContain("- Section 2 · The shelf: a statement to write");
    expect(a.input).toContain("must get its own red mark");

    const file = readMarks(FIRE)!;
    expect(file).toMatchObject({ version: 1, viva: v.id, verdict: null, marks: v.marks, tally: v.tally });
    expect(readBoard(FIRE)).toBe(SCENE);
    const got = await board(["pottery", "i", "2"]);
    expect(got.marks).toEqual(file);
    expect(got.scene).toEqual(JSON.parse(SCENE));
    expect(got.spec.sections).toHaveLength(2);
    // it is not mistaken for a lesson, and goes out with the vault
    const { getCourse } = await import("@/lib/server/vault");
    expect(getCourse("pottery")!.modules[0].lessons.map((l) => l.number)).toEqual([1, 2]);
    const { exportZip } = await import("@/lib/server/exporter");
    const JSZip = (await import("jszip")).default;
    expect(Object.keys((await JSZip.loadAsync(await exportZip())).files)).toContain(`University/${DIR}/Lesson 2 - Fire.marks.json`);
  });

  it("loses its marks with the examination that made them, and never has two open at once", async () => {
    const { readMarks } = await import("@/lib/server/board");
    const viva = await import("@/lib/server/viva");
    const older = readMarks(FIRE)!.viva;
    const row = await viva.startViva("pottery/i/2", "", [], { unfinished: true });
    expect(row.id).toBe(older);
    viva.abandonViva(older);
    expect(viva.getViva(older)).toBeNull();
    expect(readMarks(FIRE)).toBeNull();
  });

  it("keeps its marks after the verdict, on the board and in the note", async () => {
    const { readMarks } = await import("@/lib/server/board");
    const { readFile } = await import("@/lib/server/vault");
    const { parseVivaNote } = await import("@/lib/vivanote");
    const viva = await import("@/lib/server/viva");
    let row = await viva.startViva("pottery/i/2", "", [], { unfinished: true });
    for (let i = 0; i < 4; i++) row = await viva.answerViva(row.id, "My answer.");
    expect(row.status).toBe("done");
    expect(readMarks(FIRE)).toMatchObject({ viva: row.id, verdict: "Re-examine" });
    viva.abandonViva(row.id); // a finished examination cannot be abandoned
    expect(readMarks(FIRE)).not.toBeNull();

    const note = readFile(`${DIR}/Lesson 2 - Viva Voce.md`);
    expect(note).toContain(`# On the Board

> [!abstract] What the board shows
> - · **The firing:** 1 of 2 right
> - ✗ **The shelf:** Not started

- ✗ **The firing** (First, Heat): Cone 6 is not 900.
- ✗ **The firing** (done when): 0/1. Not ticked.
- ✗ **The shelf**: This has not been started. What happened?
- · **The board**: Come and explain this.

---

# Questions`);
    expect(note.indexOf("# Academic Critique")).toBeLessThan(note.indexOf("# On the Board"));
    expect(parseVivaNote(note)).toMatchObject({ blindTitle: "Glaze" });
    expect(viva.vivaMarkdown({ ...row.state, marks: [] })).not.toContain("On the Board");
  });

  it("is not called unfinished when nothing is missing", async () => {
    const { writeBoard, writeSpec } = await import("@/lib/server/board");
    const { normaliseSpec } = await import("@/lib/board/spec");
    const viva = await import("@/lib/server/viva");
    writeSpec(FIRE.path, normaliseSpec({ sections: [{ kind: "writing", title: "The shelf" }] }));
    writeBoard(FIRE, JSON.stringify({ type: "excalidraw", version: 2, files: {}, elements: [{ id: "s1", type: "frame", x: 0, y: 0, width: 9, height: 9, customData: { bethel: { s: "s1", own: true, state: { text: "Done." } } } }] }));
    const row = await viva.startViva("pottery/i/2", "", [], { unfinished: true });
    expect(row.state.unfinished).toBeUndefined();
    expect(row.state.marks).toBeDefined();
    expect(asked().input).not.toContain("chose to hand it in as it is");
  });
});

describe("a lesson without a board", () => {
  it("is not asked for marks, and none are kept", async () => {
    const { readMarks } = await import("@/lib/server/board");
    const viva = await import("@/lib/server/viva");
    const row = await viva.startViva("pottery/i/1", "I dug the clay.", [], { unfinished: true });
    const a = asked();
    expect(a.props).toContain("opening");
    expect(a.props).not.toContain("marks");
    expect(a.props).not.toContain("tally");
    expect(row.state.marks).toBeUndefined();
    expect(row.state.unfinished).toBeUndefined();
    expect(readMarks({ path: `${DIR}/Lesson 1 - Clay.md` })).toBeNull();
  });
});

describe("one examination at a time, and marks that outlive a re-sit", () => {
  it("a second start while one is open gives the same examination back", async () => {
    const { startViva, openVivaFor, abandonViva } = await import("@/lib/server/viva");
    const had = openVivaFor("pottery/i/2");
    if (had) abandonViva(had.id);
    const [a, b] = await Promise.all([startViva("pottery/i/2", "", [], { unfinished: true }), startViva("pottery/i/2", "", [], { unfinished: true })]);
    expect(b.id).toBe(a.id);
    expect((await startViva("pottery/i/2", "", [], { unfinished: true })).id).toBe(a.id);
  });
  it("abandoning a re-sit brings back the marks of the examination finished before it", async () => {
    const { startViva, answerViva, openVivaFor, abandonViva } = await import("@/lib/server/viva");
    const { readMarks } = await import("@/lib/server/board");
    let row = openVivaFor("pottery/i/2")!;
    while (row.status === "open") row = await answerViva(row.id, "An answer.");
    expect(readMarks(FIRE)?.viva).toBe(row.id);
    const again = await startViva("pottery/i/2", "", [], { unfinished: true });
    expect(again.id).not.toBe(row.id);
    expect(readMarks(FIRE)?.viva).toBe(again.id);
    abandonViva(again.id);
    const back = readMarks(FIRE);
    expect(back?.viva).toBe(row.id);
    expect(back?.verdict).toBe("Re-examine");
    expect(back?.marks.length).toBeGreaterThan(0);
  });
  it("a marks file with a broken entry is read without it", async () => {
    const { readMarks, marksPath } = await import("@/lib/server/board");
    const full = path.join(tmp, "vault", marksPath(FIRE));
    const f = JSON.parse(fs.readFileSync(full, "utf8"));
    fs.writeFileSync(full, JSON.stringify({ ...f, marks: [null, { pen: "pink" }, ...f.marks] }));
    expect(readMarks(FIRE)?.marks.length).toBe(f.marks.length);
  });
});

describe("marks as they are written", () => {
  it("hands each mark over while the opening is still coming, the same ones that are kept", async () => {
    const { startViva, openVivaFor, abandonViva } = await import("@/lib/server/viva");
    const had = openVivaFor("pottery/i/2");
    if (had) abandonViva(had.id);
    const live: unknown[] = [];
    const row = await startViva("pottery/i/2", "", [], { unfinished: true, onMark: (i, m) => void (live[i] = m) });
    expect(live.length).toBeGreaterThan(0);
    expect(live).toEqual(row.state.marks);
    abandonViva(row.id);
  });
});

describe("what a Viva finds wrong", () => {
  it("is tested again in later Vivas until it is put right, and never reaches the lesson writer", async () => {
    const { examinerRecord, openFaults, recordBlock } = await import("@/lib/server/memory");
    const { allEvents } = await import("@/lib/server/events");
    const { getCourse } = await import("@/lib/server/vault");
    const { getDb } = await import("@/lib/server/db");
    const { moduleContext } = await import("@/lib/server/generate");
    const { writeSpec } = await import("@/lib/server/board");
    const { answerViva, publicState, startViva } = await import("@/lib/server/viva");
    // one finished Viva of Lesson 2: three red marks, and a last answer that did not convince
    getDb().prepare(`DELETE FROM viva_sessions`).run();
    writeSpec(FIRE.path, PLAN);
    let row = await startViva("pottery/i/2", "", [], { unfinished: true });
    while (row.status === "open") row = await answerViva(row.id, "An answer.");
    row.state.questions[1].turns[0].mood = "unconvinced";
    getDb().prepare(`UPDATE viva_sessions SET state = ? WHERE id = ?`).run(JSON.stringify(row.state), row.id);

    const course = () => getCourse("pottery")!;
    const faults = openFaults(course(), allEvents());
    expect(faults.map((f) => [f.title, f.text.split("\n")[0]]).sort()).toEqual([
      ["B", "Asked: b?"],
      ["The firing (First, Heat)", "Cone 6 is not 900."],
      ["The firing", "Against its KPI: 0/1. Not ticked."],
      ["The shelf", "This has not been started. What happened?"],
    ]);

    // a later Viva is shown them, and settles the one it names; an id it was never shown counts for nothing
    fs.writeFileSync(path.join(tmp, "right.json"), JSON.stringify([faults[0].id, "made-up"]));
    let next = await startViva("pottery/i/1", "I built a wall.", []);
    expect(asked().input).toContain(`<fault id="${faults[0].id}" from="Module I, Lesson 2: Fire">`);
    expect(asked().input).toContain("test the most serious one");
    expect(publicState(next)).not.toHaveProperty("faults");
    while (next.status === "open") next = await answerViva(next.id, "An answer.");
    expect(next.state.putRight!.map((f) => f.id)).toEqual([faults[0].id]);
    expect(openFaults(course(), allEvents()).map((f) => f.id)).toEqual(faults.slice(1).map((f) => f.id));

    const { context } = await moduleContext(course(), course().modules[1]);
    for (const text of [JSON.stringify(context), recordBlock(examinerRecord(course(), allEvents()))]) {
      expect(text).not.toContain("open_faults");
      expect(text).not.toContain("Cone 6 is not 900");
    }
  });

  it("names a new blind spot when a lesson is examined again, open until a later Viva resolves it", async () => {
    const { resolvedLessons } = await import("@/lib/server/memory");
    const viva = (lesson: string, resolved: string[] = []) => ({ id: 1, ts: "", type: "viva" as const, course: "P", lesson, xp: 0, meta: { resolved } });
    expect([...resolvedLessons([viva("a"), viva("b", ["a"])])]).toEqual(["a"]);
    expect([...resolvedLessons([viva("a"), viva("b", ["a"]), viva("a", ["a"])])]).toEqual([]);
  });
});
