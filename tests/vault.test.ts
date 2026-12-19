import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";

/* Copies a small fixture vault (the shape the app writes courses in) into a temp data folder. */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gu-test-"));
process.env.DATA_DIR = tmp;
const VAULT = path.resolve(__dirname, "fixtures/vault");

let mod: {
  vault: typeof import("@/lib/server/vault");
  exporter: typeof import("@/lib/server/exporter");
  viva: typeof import("@/lib/server/viva");
  events: typeof import("@/lib/server/events");
  plan: typeof import("@/lib/server/plan");
};

beforeAll(async () => {
  mod = {
    vault: await import("@/lib/server/vault"),
    exporter: await import("@/lib/server/exporter"),
    viva: await import("@/lib/server/viva"),
    events: await import("@/lib/server/events"),
    plan: await import("@/lib/server/plan"),
  };
});

describe("the vault", () => {
  it("lists the courses in the vault", () => {
    fs.cpSync(VAULT, path.join(tmp, "vault"), { recursive: true });
    expect(mod.vault.listCourses().map((c) => c.name)).toEqual(["Pottery", "Weaving"]);
  });

  it("reads modules, lessons, exercises and verdicts", () => {
    const c = mod.vault.getCourse("pottery")!;
    expect(c.modules.map((m) => m.title)).toEqual(["Clay and Fire", "The Wheel"]);
    expect(c.totalHours).toBe(40);
    const [l1, l2] = c.modules[0].lessons;
    expect(l1.id).toBe("pottery/i/1");
    expect(l1.completed).toBe(true);
    expect(l1.verdict).toBe("Pass with Distinction");
    expect(l1.exerciseCount).toBe(1);
    expect(l2.hours).toBe(3);
    expect(c.modules[0].lessons.length).toBe(2);
  });

  it("plans the course with progress first, from today", () => {
    const p = mod.plan.currentPlan("2026-12-07");
    expect(p.sessions[0].courseSlug).toBe("pottery");
    expect(p.sessions[0].lessonId).toBe("pottery/i/2");
    expect(p.sessions[0].date).toBe("2026-12-07");
  });

  it("writes a Viva Voce note the parser reads back", () => {
    const md = mod.viva.vivaMarkdown({
      lessonId: "pottery/i/1", evidence: "I built a clay wall.", attachments: [], opening: "Sit.", precision: "Good mix.", deviation: "Skipped drying.",
      blindSpot: { title: "Curing", body: "Review drying times." },
      questions: [{ title: "Load", text: "Why does it crack?", kind: "stress", turns: [{ ask: "Why does it crack?", answer: "Shrinkage.", feedback: "Right.", mood: "satisfied" }], followUp: null }],
      current: 1, timing: { ask: "How long?", answer: "3 hours", note: "Fair." }, verdict: "Pass", summary: "Sound.", closing: "Go.", history: [],
    });
    expect(mod.vault.parseVerdict(md)).toBe("Pass");
    expect(md).toContain("Why does it crack?");
    expect(md).toContain("Curing");
  });

  it("exports a zip that holds the courses", async () => {
    const buf = await mod.exporter.exportZip();
    const zip = await JSZip.loadAsync(buf);
    const names = Object.keys(zip.files);
    expect(names.some((n) => n.startsWith("University/03_Courses/Pottery/"))).toBe(true);
  });

  it("puts the progress record in the export, without the API key", async () => {
    const { setSecret } = await import("@/lib/server/settings");
    const { record } = await import("@/lib/server/events");
    setSecret("anthropic_api_key", "sk-test-not-real");
    record("read", { course: "Pottery", lesson: "pottery/i/1" });
    const zip = await JSZip.loadAsync(await mod.exporter.exportZip());
    const db = await zip.file("Bethel data/app.db")!.async("nodebuffer");
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const Database = (await import("better-sqlite3")).default;
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "bx-")), "app.db");
    fs.writeFileSync(f, db);
    const copy = new Database(f, { readonly: true });
    expect((copy.prepare(`SELECT COUNT(*) AS n FROM events WHERE lesson = 'pottery/i/1'`).get() as { n: number }).n).toBeGreaterThan(0);
    expect(copy.prepare(`SELECT value FROM settings WHERE key LIKE 'secret:%'`).all()).toEqual([]);
    copy.close();
    setSecret("anthropic_api_key", null);
  });

  it("refuses paths outside the vault", async () => {
    const { safeVaultPath } = await import("@/lib/server/paths");
    expect(() => safeVaultPath("../../etc/passwd")).toThrow();
  });

  it("names a new course from its syllabus heading", async () => {
    const { syllabusName } = await import("@/lib/server/generate");
    expect(syllabusName("# Byzantine History Grand Syllabus\n\n> [!quote] The Proctor's Statement")).toBe("Byzantine History");
    expect(syllabusName("# **Stoicism** Grand Syllabus")).toBe("Stoicism");
    expect(syllabusName("No heading at all")).toBe("");
  });

  it("lets Claude Code read only the public-domain libraries", async () => {
    const { cliLookupRules } = await import("@/lib/server/claude");
    const rules = cliLookupRules();
    expect(rules[0]).toBe("WebSearch");
    expect(rules).toContain("WebFetch(domain:www.perseus.tufts.edu)");
    expect(rules).toContain("WebFetch(domain:en.wikisource.org)");
    expect(rules.every((r) => r === "WebSearch" || /^WebFetch\(domain:[a-z.-]+\)$/.test(r))).toBe(true);
  });
});

describe("stability", () => {
  const post = (url: string, body: object) => new Request(`http://x${url}`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });

  it("drafts a third course without a warning", async () => {
    // make sure no real Claude can be reached from a test, whatever keys the machine has
    process.env.CLAUDE_BIN = "/nonexistent/claude";
    (await import("@/lib/server/settings")).saveSettings({ provider: "cli" });
    expect(mod.plan.courseStanding().open.map((c) => c.name)).toEqual(["Pottery", "Weaving"]);
    const draft = await import("@/app/api/courses/draft/route");
    // the draft stops only because no Claude is connected here
    const r = await draft.POST(post("/api/courses/draft", { request: "Glassblowing", material: "Frederic Schuler, Glassforming" }));
    expect(r.status).not.toBe(409);
    await r.text();
    expect(mod.vault.listCourses().map((c) => c.name)).toEqual(["Pottery", "Weaving"]);
  });

  it("lays a course down whole, takes it out of the plan, and takes it up again", async () => {
    const standing = await import("@/app/api/courses/[slug]/standing/route");
    const params = { params: Promise.resolve({ slug: "weaving" }) };
    const before = mod.vault.getCourse("weaving")!;
    expect((await standing.POST(post("/x", { laid: true }), params)).status).toBe(200);
    expect(mod.plan.courseStanding().open.map((c) => c.name)).toEqual(["Pottery"]);
    expect(mod.plan.courseStanding().laid.map((c) => c.name)).toEqual(["Weaving"]);
    expect(mod.plan.orderedCourses().map((c) => c.name)).toEqual(["Pottery"]);
    expect(mod.plan.currentPlan("2026-12-07").sessions.every((x) => x.courseSlug === "pottery")).toBe(true);
    expect(mod.vault.getCourse("weaving")).toEqual(before); // nothing in the vault is touched
    // with one course open there is room to draft again
    const draft = await import("@/app/api/courses/draft/route");
    const res = await draft.POST(post("/api/courses/draft", { request: "Glassblowing", material: "Frederic Schuler, Glassforming" }));
    expect(res.status).not.toBe(409);
    await res.text();
    await standing.POST(post("/x", { laid: false }), params);
    expect(mod.plan.courseStanding().open.map((c) => c.name)).toEqual(["Pottery", "Weaving"]);
    expect((await standing.POST(post("/x", { laid: true }), { params: Promise.resolve({ slug: "nope" }) })).status).toBe(404);
  });
});

describe("rank and seals from the record", () => {
  it("reads rank from examined work, pays nothing for taps, and gives Perseverance after a Re-examine", () => {
    const { record, profile, allEvents } = mod.events;
    const days = [1, 3, 6];
    const before = profile(days).rank.index;
    record("read", { course: "Weaving", lesson: "weaving/i/9", ts: "2026-11-02T10:00:00" });
    record("exercise", { course: "Weaving", lesson: "weaving/i/9", ts: "2026-11-02T11:00:00" });
    record("created", { course: "Weaving", ts: "2026-11-02T12:00:00" });
    expect(profile(days).rank.index).toBe(before); // reading, ticking and drafting earn no rank
    expect(profile(days).seals.has("perseverance")).toBe(false);
    record("viva", { course: "Weaving", lesson: "weaving/i/9", meta: { verdict: "Re-examine" }, ts: "2026-11-04T10:00:00" });
    expect(profile(days).seals.has("perseverance")).toBe(false);
    record("viva", { course: "Weaving", lesson: "weaving/i/9", meta: { verdict: "Pass" }, ts: "2026-11-09T10:00:00" });
    const p = profile(days, "2026-11-09");
    expect(p.seals.has("perseverance")).toBe(true);
    expect(p.seals.has("architect")).toBe(false);
    expect(p.rank.index).toBeGreaterThanOrEqual(1);
    expect(allEvents().every((e) => e.xp === 0)).toBe(true);
    // three weeks on with no study: the rank is kept but shown as lapsed
    const later = profile(days, "2026-11-30");
    expect(later.rank.index).toBe(p.rank.index);
    expect(later.lapsed).toBe(true);
  });
});

