import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { drawFace, mouthPath } from "@/lib/face";
import { EYES, type Face, HATS, MOUTHS, NOSES, ownFace, pickVoice, readProfessor, shortName, VOICES, voiceOf } from "@/lib/professor";
import { parseVivaNote } from "@/lib/vivanote";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bb-professor-"));
process.env.DATA_DIR = tmp;
const FACE: Face = { eyes: "stern", nose: "hook", mouth: "line", hat: "pointed", colour: "purple" };
const CROOK = { name: "Professor Isolde Crook", about: "A gardener of forty years.", manner: "Dry and exact.", hello: "Come in.", kind: "woman", face: FACE };

const FAKE = `#!/usr/bin/env node
const fs = require("fs"), a = process.argv.slice(2), dir = ${JSON.stringify(tmp)};
if (a[0] === "--version") { console.log("9 (Claude Code)"); process.exit(0); }
if (a[0] === "auth") { console.log(JSON.stringify({ loggedIn: true })); process.exit(0); }
let input = ""; process.stdin.on("data", (d) => (input += d)); process.stdin.on("end", () => {
  fs.appendFileSync(dir + "/asked", input + "\\n=====\\n");
  process.stdout.write(JSON.stringify({ type: "result", subtype: "success", is_error: false, result: "", structured_output: JSON.parse(fs.readFileSync(dir + "/answer", "utf8")) }) + "\\n");
});`;

describe("a face", () => {
  it("can be drawn from any of its parts", () => {
    for (const eyes of EYES) for (const nose of NOSES) for (const mouth of MOUTHS) for (const hat of HATS) expect(drawFace({ eyes, nose, mouth, hat, colour: "blue" })).not.toMatch(/undefined|NaN/);
    expect(mouthPath(FACE, 1)).not.toBe(mouthPath(FACE, 0));
  });
  it("is never the same as another professor's", () => {
    const all: Face[] = [];
    for (let i = 0; i < 60; i++) all.push(ownFace(FACE, all));
    expect(new Set(all.map((f) => [f.eyes, f.nose, f.mouth, f.hat].join())).size).toBe(60);
    expect(new Set(all.slice(0, 8).map((f) => f.hat)).size).toBe(8);
  });
});

describe("a voice", () => {
  it("is one that can be fetched", async () => {
    const files = (await import(path.resolve(__dirname, "../public/voice/voices.mjs"))) as { VOICES: Record<string, unknown> };
    expect(Object.keys(VOICES).sort()).toEqual(Object.keys(files.VOICES).sort());
  });
  it("is shared only once every voice of the kind is taken", () => {
    const got: string[] = [];
    for (let i = 0; i < 12; i++) got.push(pickVoice("man", got));
    const men = Object.keys(VOICES).filter((v) => VOICES[v].kind === "man").length;
    expect(new Set(got).size).toBe(Math.min(12, men));
    expect(voiceOf(null)).toBe(voiceOf({ voice: "constructor" }));
  });
});

it("is read safely whatever the file holds", () => {
  expect(readProfessor({ name: "X" })).toBeNull();
  expect(readProfessor("no")).toBeNull();
  expect(readProfessor({ ...CROOK, name: "**Prof** <b>", face: { eyes: "laser" } })).toMatchObject({ name: "Prof b", face: { eyes: "wide" } });
  expect(shortName(CROOK)).toBe("Professor Crook");
});

it("signs the Viva note, and notes the Examiner signed stay readable", () => {
  const note = (who: string) => `# Reflective Timing Audit\n\n> [!question] For Your Records\n> How long?\n\nIt took nine hours.\n\n==**${who}'s Note:** Plan for nine.==\n`;
  for (const who of ["Examiner", "Professor Crook"]) expect(parseVivaNote(note(who))).toMatchObject({ timingNote: "Plan for nine.", timingAnswer: "It took nine hours." });
});

describe("appointing one", () => {
  beforeAll(async () => {
    fs.writeFileSync(path.join(tmp, "claude"), FAKE, { mode: 0o755 });
    process.env.CLAUDE_BIN = path.join(tmp, "claude");
    fs.writeFileSync(path.join(tmp, "answer"), JSON.stringify(CROOK));
    for (const c of ["Gardening", "Weaving"]) {
      fs.mkdirSync(path.join(tmp, "vault/03_Courses", c), { recursive: true });
      fs.writeFileSync(path.join(tmp, "vault/03_Courses", c, `${c} Grand Syllabus.md`), `# ${c} Grand Syllabus\n\nAll about ${c}.\n`);
    }
    const { saveSettings } = await import("@/lib/server/settings");
    saveSettings({ provider: "cli" });
  });
  it("asks once, keeps the answer in the course's folder, and gives the next course another face and voice", async () => {
    const { meetProfessor, professorOf, mayReplace } = await import("@/lib/server/professor");
    const { getCourse } = await import("@/lib/server/vault");
    const g = getCourse("gardening")!;
    const [a, b] = await Promise.all([meetProfessor(g), meetProfessor(g)]);
    expect(a).toBe(b);
    expect(professorOf(g)).toEqual(a);
    await meetProfessor(g);
    const w = await meetProfessor(getCourse("weaving")!);
    const asked = fs.readFileSync(path.join(tmp, "asked"), "utf8").split("=====").filter((s) => s.trim());
    expect(asked).toHaveLength(2);
    expect(asked[1]).toContain("Professor Isolde Crook");
    expect(w.voice).not.toBe(a.voice);
    expect(w.face.hat).not.toBe(a.face.hat);
    expect(mayReplace(g)).toBe(true);
    fs.mkdirSync(path.join(tmp, "vault/03_Courses/Gardening/Module I"));
    fs.writeFileSync(path.join(tmp, "vault/03_Courses/Gardening/Module I/Lesson 1 - A.lecture.json"), '{"version":2}');
    expect(mayReplace(getCourse("gardening")!)).toBe(false);
  });
});
