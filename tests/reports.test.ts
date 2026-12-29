import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/* Report a problem: what is kept, and that it stays out of everything Claude is told. */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bb-reports-"));
process.env.DATA_DIR = tmp;

beforeAll(() => fs.cpSync(path.resolve(__dirname, "fixtures/vault"), path.join(tmp, "vault"), { recursive: true }));

async function post(body: unknown) {
  const { POST } = await import("@/app/api/reports/route");
  return POST(new Request("http://x/api/reports", { method: "POST", body: JSON.stringify(body), headers: { "user-agent": "Test browser" } }));
}
const all = async () => (await import("@/lib/server/reports")).listReports();

describe("a reported problem", () => {
  it("is kept with its lesson, page and recent errors", async () => {
    const slips = [{ at: "2026-12-29T10:00:00.000Z", text: "The board could not be saved (500).", from: "/api/board/pottery/i/2" }];
    expect((await post({ text: "  The kiln table vanished. ", page: "/lesson/pottery/i/2", view: "Slide: The firing", slips })).status).toBe(200);
    const [r] = await all();
    expect(r).toMatchObject({ text: "The kiln table vanished.", page: "/lesson/pottery/i/2", view: "Slide: The firing", lesson: "pottery/i/2", slips, browser: "Test browser", done: false });
    expect(r.place).toMatch(/Module I · Lesson 2: Fire$/);
  });

  it("is refused empty, and kept whatever else comes with it", async () => {
    const before = (await all()).length;
    for (const b of [{ text: "  " }, {}, null, { text: 5 }]) expect((await post(b)).status).toBe(400);
    expect(await all()).toHaveLength(before);
    expect((await post({ text: "Odd", page: "/lesson/%E0%A4%A/1", slips: [null, 3, { text: "x".repeat(5000) }] })).status).toBe(200);
    const r = (await all())[0];
    expect(r).toMatchObject({ text: "Odd", lesson: null, place: "" });
    expect(r.slips.map((s) => s.text.length)).toEqual([600]);
  });

  it("names the course of a page that has no lesson, and never keeps a key", async () => {
    await post({ text: "My key sk-ant-api03-abc_DEF-1 fails", page: "/?course=pottery" });
    const r = (await all())[0];
    expect(r.text).toBe("My key sk-ant-… fails");
    expect(r.lesson).toBeNull();
    expect(r.place).not.toBe("");
  });

  it("is marked as dealt with, and stays on the list below the rest", async () => {
    const { PATCH } = await import("@/app/api/reports/route");
    const { openReports } = await import("@/lib/server/reports");
    const patch = (b: object) => PATCH(new Request("http://x/api/reports", { method: "PATCH", body: JSON.stringify(b) }));
    const list = await all();
    expect((await patch({ id: list[0].id, done: true })).status).toBe(200);
    expect((await all()).at(-1)).toMatchObject({ id: list[0].id, done: true });
    expect(openReports()).toBe(list.length - 1);
    expect((await patch({ id: 999, done: true })).status).toBe(500);
  });

  it("is read by nothing but its own page, its route and the count in Settings", () => {
    const src = path.resolve(__dirname, "../src");
    const readers = (fs.readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && /server\/reports"|\.\/reports"|FROM reports/.test(fs.readFileSync(path.join(src, f), "utf8")));
    expect(readers.sort()).toEqual(["app/api/reports/route.ts", "app/reports/page.tsx", "app/settings/page.tsx", "lib/server/reports.ts"]);
  });
});
