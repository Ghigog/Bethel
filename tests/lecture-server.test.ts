import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type Lecture, sentences } from "@/lib/lecture/lecture";

/* Planning a lecture against a fake `claude`, which answers with the files left for it, one after another. */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bb-lecture-"));
process.env.DATA_DIR = tmp;
const FAKE = `#!/usr/bin/env node
const fs = require("fs"), a = process.argv.slice(2), dir = ${JSON.stringify(tmp)};
if (a[0] === "--version") { console.log("9 (Claude Code)"); process.exit(0); }
if (a[0] === "auth") { console.log(JSON.stringify({ loggedIn: true })); process.exit(0); }
let input = ""; process.stdin.on("data", (d) => (input += d)); process.stdin.on("end", () => {
  const n = fs.readdirSync(dir).filter((f) => f.startsWith("asked")).length;
  fs.writeFileSync(dir + "/asked" + n, a[a.indexOf("--model") + 1] + "\\n" + input);
  const out = (o) => process.stdout.write(JSON.stringify(o) + "\\n");
  if (!fs.existsSync(dir + "/answer" + n)) return out({ type: "result", subtype: "error", is_error: true, result: "Overloaded" });
  out({ type: "result", subtype: "success", is_error: false, result: "", structured_output: JSON.parse(fs.readFileSync(dir + "/answer" + n, "utf8")) });
});`;
const fixture = (f: string) => fs.readFileSync(path.resolve(__dirname, "fixtures/lectures", f), "utf8");
const good = () => JSON.parse(fixture("noon-sun.json")) as Lecture;
/** The plan as Claude gives it now: each line with the numbers of the lesson's sentences it says. */
const plan = async (change: (l: Lecture) => void = () => {}) => {
  const { lectureSections } = await import("@/lib/server/lecture");
  const all = lectureSections(fixture("noon-sun.md")).flatMap((s) => sentences(s.text));
  const from = good().lines.map((x) => all.flatMap((s, i) => (x.text.includes(s) || s.includes(x.text) ? [i + 1] : [])));
  const l = good();
  change(l);
  return { ...l, lines: l.lines.map((x, i) => ({ ...x, from: from[i] })) };
};
const asked = () => fs.readdirSync(tmp).filter((f) => f.startsWith("asked")).sort().map((f) => fs.readFileSync(path.join(tmp, f), "utf8"));
const answers = (...a: unknown[]) => a.forEach((x, i) => fs.writeFileSync(path.join(tmp, `answer${i}`), JSON.stringify(x)));

beforeAll(async () => {
  fs.writeFileSync(path.join(tmp, "claude"), FAKE, { mode: 0o755 });
  process.env.CLAUDE_BIN = path.join(tmp, "claude");
  const { saveSettings } = await import("@/lib/server/settings");
  saveSettings({ provider: "cli" });
});
beforeEach(() => fs.readdirSync(tmp).filter((f) => /^(asked|answer)/.test(f)).forEach((f) => fs.rmSync(path.join(tmp, f))));

describe("planning a lecture", () => {
  it("is given both sections and no more of the lesson, and asks once when nothing is wrong", async () => {
    const { lectureSections, planLecture } = await import("@/lib/server/lecture");
    const sections = lectureSections(fixture("noon-sun.md"));
    expect(sections.map((s) => s.title)).toEqual(["The Theoretical Anchor", "The Practical Logic"]);
    answers(await plan());
    expect((await planLecture(sections, null)).lines).toHaveLength(good().lines.length);
    expect(asked()).toHaveLength(1);
    expect(asked()[0]).toMatch(/^opus\n/);
    expect(asked()[0]).not.toMatch(/Measure a stick|never reads this aloud/);
  });
  it("hands a faulty plan back once with what is wrong, and takes the better one", async () => {
    const { lectureSections, planLecture } = await import("@/lib/server/lecture");
    const bad = await plan((l) => {
      l.lines[0].text = "Once Galileo saw the sun overhead.";
      l.lines[1].draw[0].do = "circle 880,380 200";
    });
    answers(bad, await plan());
    const l = await planLecture(lectureSections(fixture("noon-sun.md")), null);
    expect(l.lines[0].text).toBe(good().lines[0].text);
    expect(asked()[1]).toMatch(/names Galileo, which the lesson does not[\s\S]*runs off the slide/);
  });
  it("goes on with the first plan, less what was made up, when the second never comes", async () => {
    const { lectureSections, planLecture } = await import("@/lib/server/lecture");
    answers(await plan((l) => void (l.lines[0].text = "Once Galileo saw the sun overhead.")));
    const l = await planLecture(lectureSections(fixture("noon-sun.md")), null);
    expect(l.lines.map((x) => x.text)).toEqual(good().lines.slice(1).map((x) => x.text));
  });
  it("gives nothing rather than something that is not the lesson", async () => {
    const { lectureSections, planLecture } = await import("@/lib/server/lecture");
    const made = await plan((l) => l.lines.forEach((x) => (x.text = `It was 77 paces, and ${x.text}`)));
    answers(made, made);
    await expect(planLecture(lectureSections(fixture("noon-sun.md")), null)).rejects.toThrow(/could not be used/);
  });
  it("keeps the lecture beside the lesson, and reads nothing from a broken file", async () => {
    const { readLecture, writeLecture } = await import("@/lib/server/lecture");
    const lesson = { path: "03_Courses/Weaving/Lesson 1 - Sun.md" };
    fs.mkdirSync(path.join(tmp, "vault/03_Courses/Weaving"), { recursive: true });
    expect(readLecture(lesson)).toBeNull();
    writeLecture(lesson.path, good());
    expect(readLecture(lesson)?.slides).toEqual(good().slides);
    fs.writeFileSync(path.join(tmp, "vault/03_Courses/Weaving/Lesson 1 - Sun.lecture.json"), '{"slides":["a"');
    expect(readLecture(lesson)).toBeNull();
  });
});

describe("the lectures whose voice is made beforehand", () => {
  it("are those of lessons on a board that have one and are not yet passed", async () => {
    const dir = path.join(tmp, "vault/03_Courses/Ahead/Module I");
    fs.mkdirSync(dir, { recursive: true });
    const lesson = (n: number, passed: boolean) => {
      fs.writeFileSync(path.join(dir, `Lesson ${n} - L${n}.md`), `---\nboard: true\nstatus: ${passed ? "completed" : "open"}\ncompleted: ${passed}\n---\n# Lesson ${n}: L${n}\n`);
    };
    lesson(1, true);
    lesson(2, false);
    lesson(3, false);
    for (const n of [1, 2]) fs.writeFileSync(path.join(dir, `Lesson ${n} - L${n}.lecture.json`), JSON.stringify({ ...good(), slides: good().slides.map((s) => `${n} ${s}`) }));
    const { allLessons } = await import("@/lib/server/vault");
    expect(allLessons().filter((l) => l.id.startsWith("ahead/")).map((l) => l.completed)).toEqual([true, false, false]);
    const { GET } = await import("@/app/api/lecture-ahead/route");
    const { lectures } = (await (await GET()).json()) as { lectures: Lecture[] };
    expect(lectures.map((l) => l.slides[0][0])).toEqual(["2"]);
  });
});
