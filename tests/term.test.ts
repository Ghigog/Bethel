import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { quarterName, quarterOf } from "@/lib/dates";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gu-term-"));
process.env.DATA_DIR = tmp;

let term: typeof import("@/lib/server/term");
let events: typeof import("@/lib/server/events");

beforeAll(async () => {
  fs.cpSync(path.resolve(__dirname, "fixtures/vault"), path.join(tmp, "vault"), { recursive: true });
  term = await import("@/lib/server/term");
  events = await import("@/lib/server/events");
});

describe("quarters", () => {
  it("are fixed to the calendar", () => {
    expect(quarterName(quarterOf("2026-12-31"))).toBe("Oct – Dec 2026");
    expect(quarterName(quarterOf("2027-01-01"))).toBe("Jan – Mar 2027");
    expect(quarterOf("2027-01-01") - quarterOf("2026-12-31")).toBe(1);
  });
});

describe("the quarter's strip", () => {
  it("shows what was done, then what is planned, each on its module", () => {
    const at = (type: Parameters<typeof events.record>[0], ts: string, lesson: string | null, meta?: Record<string, unknown>) => events.record(type, { course: "Pottery", lesson, meta, ts });
    at("created", "2026-10-05T10:00:00", null);
    at("read", "2026-10-07T10:00:00", "pottery/i/1");
    at("exercise", "2026-10-07T11:00:00", "pottery/i/1");
    at("viva", "2026-10-10T10:00:00", "pottery/i/1", { verdict: "Pass" });
    at("reading", "2026-10-10T12:00:00", null, { module: 1, ref: "A Potter's Book" });
    at("read", "2026-10-11T10:00:00", "pottery/i/99"); // a lesson no longer in the vault
    const pills = term.termPills("2026-12-07");
    const done = pills.filter((p) => p.kind === "done");
    expect(done.map((p) => [p.date, p.what, p.stop])).toEqual([
      ["2026-10-05", "Course created", null],
      ["2026-10-07", "Exercise done", "m1"],
      ["2026-10-10", "Pass", "m1"],
      ["2026-10-10", "Books read", "m1"],
    ]);
    const next = pills[done.length];
    expect([next.kind, next.date, next.slug, next.stop]).toEqual(["session", "2026-12-07", "pottery", "m1"]);
    // the next module is one to look at, not one that starts writing itself
    expect(pills.some((p) => p.kind === "session" && p.stop === "m2")).toBe(true);
    expect(new Set(pills.map((p) => p.key)).size).toBe(pills.length);
    expect(pills.map((p) => p.date)).toEqual(pills.map((p) => p.date).sort());
  });
});
