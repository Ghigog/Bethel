import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AWAY_MS, byKind, hoursAt, Meter, paceOf, questionPart, spell, type At } from "@/lib/times";

/** Look at the clock every second for a while. */
function run(m: Meter, from: number, seconds: number, at: At) {
  for (let i = 1; i <= seconds; i++) m.tick(from + i * 1000, at);
  return from + seconds * 1000;
}

describe("counting active time", () => {
  it("counts a quiet spell once the student stirs, towards the part they were at", () => {
    const m = new Meter(0);
    let t = run(m, 0, 60, { id: "s1" });
    expect(m.take()).toEqual({});
    m.stir(t);
    t = run(m, t, 30, { id: "s2" });
    m.stir(t);
    expect(m.take()).toEqual({ s1: 60_000, s2: 30_000 });
    expect(m.take()).toEqual({});
  });
  it("throws away a page left open", () => {
    const m = new Meter(0);
    let t = run(m, 0, 10, { id: "s1" });
    m.stir(t);
    t = run(m, t, AWAY_MS / 1000 + 600, { id: "s1" });
    m.stir(t);
    t = run(m, t, 5, { id: "s1" });
    m.stir(t);
    expect(m.take()).toEqual({ s1: 15_000 });
  });
  it("throws away a sleep, whether the clock or the hand is first to notice it", () => {
    for (const hand of [false, true]) {
      const m = new Meter(0);
      let t = run(m, 0, 10, { id: "s1" });
      m.stir(t);
      t += 3_600_000;
      if (hand) m.stir(t);
      m.tick(t + 10, { id: "s1" });
      m.stir(t + 20);
      expect(m.take().s1).toBeLessThan(10_100);
    }
  });
  it("counts the lecture while it plays, with no hand on the mouse", () => {
    const m = new Meter(0);
    run(m, 0, 900, { id: "lecture:1", live: true });
    expect(m.take()).toEqual({ "lecture:1": 900_000 });
    // and the five minutes start when it stops, not when the mouse last moved
    m.stir(run(m, 900_000, 240, { id: "s1" }));
    expect(m.take()).toEqual({ s1: 240_000 });
  });
  it("counts nothing while the professor reads", () => {
    const m = new Meter(0);
    m.stir(run(m, 0, 40, { id: null }));
    expect(m.take()).toEqual({});
  });
  it("names the question asked, and its follow-up apart", () => {
    const v = { id: "ab-1", status: "open", current: 1, questions: [{ followUp: null }, { followUp: null as string | null }] };
    expect(questionPart(v)).toBe("viva:ab-1:2");
    v.questions[1].followUp = "And why?";
    expect(questionPart(v)).toBe("viva:ab-1:2:more");
    expect(questionPart({ ...v, status: "done" })).toBeNull();
    expect(questionPart({ ...v, current: 2 })).toBeNull();
  });
});

describe("pace", () => {
  const l = (ratio: number, away = false) => ({ hours: 2, seconds: ratio * 7200, away });
  it("waits for three lessons, and one odd one does not move it", () => {
    expect(paceOf([l(1.5), l(1.5)])).toBeNull();
    expect(paceOf([l(1.5), l(0.05), l(1.5), l(1.6), l(1.4)])).toBe(1.5);
  });
  it("looks at the last five only", () => expect(paceOf([l(3), l(3), l(3), l(1), l(1), l(1), l(1), l(1)])).toBe(1));
  it("never shortens a course for work done away from the screen", () => {
    expect(paceOf([l(0.2, true), l(0.2, true), l(0.2, true)])).toBe(1);
    expect(paceOf([l(2, true), l(2, true), l(2, true)])).toBe(2);
    expect(paceOf([l(0.7), l(0.7), l(0.7)])).toBe(0.7);
  });
  it("sets hours to the quarter", () => {
    expect(hoursAt(2.5, 1.5)).toBe(3.75);
    expect(hoursAt(2.5, null)).toBe(2.5);
    expect(hoursAt(0.5, 0.5)).toBe(0.5);
  });
  it("says a time in words", () => expect([45, 59.6, 720, 3900].map(spell)).toEqual(["45 s", "1 min", "12 min", "1 h 05"]));
});

describe("what the server keeps", () => {
  const DIR = "03_Courses/Pottery/Module I";
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bb-times-"));
  const post = async (id: string, body: unknown) => {
    const { POST } = await import("@/app/api/times/[...id]/route");
    return (await POST(new Request("http://x", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id: id.split("/") }) })).status;
  };
  beforeAll(async () => {
    process.env.DATA_DIR = tmp;
    fs.cpSync(path.join(__dirname, "fixtures/vault"), path.join(tmp, "vault"), { recursive: true });
    const { normaliseSpec } = await import("@/lib/board/spec");
    const { writeSpec } = await import("@/lib/server/board");
    writeSpec(`${DIR}/Lesson 2 - Fire.md`, normaliseSpec({ sections: [{ kind: "slots", title: "Three facts", items: ["a"] }, { kind: "table", title: "Cones", columns: ["Cone"], rows: ["1"] }] }));
  });

  it("takes the kind and name of a part from the lesson, and drops parts it doesn't have", async () => {
    const { allTimes } = await import("@/lib/server/times");
    expect(await post("pottery/i/2", { parts: { s1: 20, s2: 15, s9: 5, "lecture:4": 5, "viva:none:1": 5, reading: "7" }, whole: true })).toBe(200);
    expect(await post("pottery/i/2", { parts: { s1: 10 } })).toBe(200);
    expect(allTimes()).toEqual([
      { lesson: "pottery/i/2", part: "s1", kind: "slots", title: "Three facts", seconds: 30 },
      { lesson: "pottery/i/2", part: "s2", kind: "table", title: "Cones", seconds: 15 },
    ]);
    expect(byKind(allTimes()).map((k) => k.name)).toEqual(["Board: short answers", "Board: table"]);
  });
  it("refuses an unknown lesson and caps a report that is too large", async () => {
    const { allTimes } = await import("@/lib/server/times");
    expect(await post("pottery/i/99", { parts: { reading: 5 } })).toBe(404);
    expect(await post("pottery/i/2", { nothing: 1 })).toBe(400);
    await post("pottery/i/2", { parts: { briefing: 90000 } });
    expect(allTimes().find((t) => t.part === "briefing")!.seconds).toBe(120);
  });
  it("keeps a look back at a passed lesson out of the times", async () => {
    const { allTimes, wholeLessons } = await import("@/lib/server/times");
    expect(await post("pottery/i/1", { parts: { reading: 30 }, whole: true })).toBe(200);
    expect(allTimes().some((t) => t.lesson === "pottery/i/1")).toBe(false);
    expect(wholeLessons()).toEqual(new Set(["pottery/i/2"]));
  });
  it("counts only lessons measured whole towards the pace, and plans by it", async () => {
    const { getDb } = await import("@/lib/server/db");
    const { record } = await import("@/lib/server/events");
    const { paces } = await import("@/lib/server/times");
    const { allEvents } = await import("@/lib/server/events");
    const { getCourse } = await import("@/lib/server/vault");
    const { courseQueue } = await import("@/lib/server/plan");
    const real = getCourse("pottery")!;
    const base = real.modules[0].lessons[1];
    // three passed lessons at one and a half times the estimate, and one from before measuring that would say otherwise
    const lessons = [3, 4, 5, 6].map((n) => ({ ...base, id: `pottery/i/${n}`, hours: 2, completed: true }));
    const course = { ...real, modules: [{ ...real.modules[0], lessons: [...lessons, { ...base, hours: 2, completed: false }] }] };
    const event = "viva" as const;
    for (const l of lessons) {
      record(event, { course: course.name, lesson: l.id, meta: { verdict: "Pass" } });
      const old = l.id.endsWith("6");
      getDb().prepare(`INSERT INTO timed_lessons VALUES (?, ?)`).run(l.id, old ? 0 : 1);
      getDb().prepare(`INSERT INTO times VALUES (?, 's1', 0, 'slots', 't', ?, '', '')`).run(l.id, old ? 60 : 10800);
    }
    expect(paces([course], allEvents()).get(course.name)).toBe(1.5);
    expect(paces([{ ...course, modules: [{ ...course.modules[0], lessons: lessons.slice(1) }] }], allEvents()).get(course.name)).toBeNull();
    const study = (p: number | null) => courseQueue(course, [], p).find((t) => t.kind === "study")!.hours;
    expect([study(null), study(1.5)]).toEqual([1.5, 2.5]);
  });
});
