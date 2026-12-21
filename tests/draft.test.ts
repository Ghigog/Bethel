import { beforeAll, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { draftProgress } from "@/lib/draft";

/* Creates courses against a fake `claude` CLI that writes a syllabus in pieces, waiting for the test between them. */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bb-draft-"));
process.env.DATA_DIR = tmp;
const go = path.join(tmp, "go");
const asked = path.join(tmp, "asked.txt");
const fail = path.join(tmp, "fail");

const FIRST = "# Something Else Grand Syllabus\n\n> [!quote] The Proctor's Statement\n> Wine is patient.\n\n## Reading List\n\n- **Wine** by Someone\n\n## Modules\n\n> [!info]- Module I: The Vine (Roots)\n> ### Anchor\n> Soil.\n";
const REST = "> ### Challenge\n> **Prune.** Do it.\n> ### References\n> - [ ] *Wine*, Chapter 1\n\n---\n# The Final Capstone\n\n## A Bottle\n\nMake one.\n\n---\n# Estimate: Total Hours - 30\n";
const FAKE = `#!/usr/bin/env node
const fs = require("fs");
const a = process.argv.slice(2);
if (a[0] === "--version") { console.log("9 (Claude Code)"); process.exit(0); }
if (a[0] === "auth") { console.log(JSON.stringify({ loggedIn: true })); process.exit(0); }
let input = ""; process.stdin.on("data", (d) => (input += d)); process.stdin.on("end", () => {
  fs.writeFileSync(${JSON.stringify(asked)}, input);
  if (fs.existsSync(${JSON.stringify(fail)})) { console.error("boom"); process.exit(1); }
  const out = (o) => process.stdout.write(JSON.stringify(o) + "\\n");
  const say = (text) => out({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text } } });
  const first = ${JSON.stringify(FIRST)}, rest = ${JSON.stringify(REST)};
  say(first);
  const t = setInterval(() => {
    if (!fs.existsSync(${JSON.stringify(go)})) return;
    clearInterval(t);
    say(rest);
    out({ type: "result", subtype: "success", is_error: false, result: first + rest });
  }, 20);
});
`;

beforeAll(async () => {
  const bin = path.join(tmp, "claude");
  fs.writeFileSync(bin, FAKE, { mode: 0o755 });
  process.env.CLAUDE_BIN = bin;
  (await import("@/lib/server/settings")).saveSettings({ provider: "cli" });
});

const call = (body: object) => new Request("http://x/api/courses/draft", { method: "POST", body: JSON.stringify(body) });

describe("creating a course", () => {
  it("puts it on the shelf at once, drafts it on the server, and turns it into the course", async () => {
    const route = await import("@/app/api/courses/draft/route");
    const { getDraft, listDrafts } = await import("@/lib/server/drafts");
    const { getCourse } = await import("@/lib/server/vault");

    const r = await route.POST(call({ name: "Wine $& Making", request: "How to make it", depth: "sampler" }));
    expect(await r.json()).toEqual({ slug: "wine-making" });
    expect(listDrafts().map((d) => [d.name, d.status, d.part])).toEqual([["Wine $& Making", "running", "plan"]]);
    expect(getCourse("wine-making")).toBeNull();

    await vi.waitFor(() => expect(getDraft("wine-making")!.part).toBe("module"), 5000);
    expect(getDraft("wine-making")!.text).toBe(FIRST);
    expect(fs.readFileSync(asked, "utf8")).toContain("<course_name>\nWine $& Making\n</course_name>");
    // the text written so far is not kept on disk
    expect(fs.readFileSync(path.join(tmp, "jobs.json"), "utf8")).not.toContain("Wine is patient");

    // the name is taken while it is drafted
    const twice = await route.POST(call({ name: "wine making" }));
    expect(twice.status).toBe(409);
    // and one being written can't be taken off
    expect((await route.DELETE(new Request("http://x/?slug=wine-making", { method: "DELETE" }))).status).toBe(409);

    fs.writeFileSync(go, "");
    await vi.waitFor(() => expect(listDrafts()).toEqual([]), 5000);
    const course = getCourse("wine-making")!;
    expect([course.name, course.modules.length, course.totalHours]).toEqual(["Wine $& Making", 1, 30]);
    expect(fs.readFileSync(path.join(tmp, "vault", course.syllabusPath!), "utf8")).toContain("# Wine $& Making Grand Syllabus");
  });

  it("keeps a draft that failed on the shelf, to try again or take off", async () => {
    const route = await import("@/app/api/courses/draft/route");
    const { getDraft } = await import("@/lib/server/drafts");
    const { getCourse } = await import("@/lib/server/vault");
    fs.writeFileSync(fail, "");
    await route.POST(call({ name: "Bees" }));
    await vi.waitFor(() => expect(getDraft("bees")!.status).toBe("stopped"), 5000);
    expect(getDraft("bees")!.error).toContain("boom");

    fs.rmSync(fail);
    expect((await route.POST(call({ slug: "bees" }))).status).toBe(200);
    await vi.waitFor(() => expect(getCourse("bees")).not.toBeNull(), 5000);

    fs.writeFileSync(fail, "");
    await route.POST(call({ name: "Moths" }));
    await vi.waitFor(() => expect(getDraft("moths")!.status).toBe("stopped"), 5000);
    expect((await route.DELETE(new Request("http://x/?slug=moths", { method: "DELETE" }))).status).toBe(200);
    expect(getDraft("moths")).toBeNull();
  });

  it("asks for a name it can use", async () => {
    const route = await import("@/app/api/courses/draft/route");
    expect((await route.POST(call({ name: "  ", request: "Anything" }))).status).toBe(400);
    expect((await route.POST(call({ name: ".." }))).status).toBe(409);
  });
});

describe("a draft's progress", () => {
  it("follows the syllabus from part to part", () => {
    const at = (t: string) => draftProgress(t, "sampler").part;
    expect([at(""), at("# Wine Grand"), at(FIRST.split("## Modules")[0]), at(FIRST), at(FIRST + REST.split("# Estimate")[0]), at(FIRST + REST)]).toEqual(["plan", "proctor", "books", "module", "capstone", "hours"]);
    expect(draftProgress(FIRST, "sampler").label).toBe("writing Module I");
  });
});
