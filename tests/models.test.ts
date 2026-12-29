import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";

/* The API path, against a stand-in for Anthropic's API: which model each step asks for, and answers that miss the schema. */
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "bb-models-"));
process.env.BETHEL_ANTHROPIC_API_KEY = "test-key";

type Sent = { model: string; fallbacks?: string; output_config: { effort: string } };
const sent: Sent[] = [];
let answers: { text: string; stop: string }[] = [];

const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (d) => (body += d));
  req.on("end", () => {
    sent.push(JSON.parse(body));
    const a = answers.shift()!;
    const ev = (type: string, o: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...o })}\n\n`);
    res.writeHead(200, { "content-type": "text/event-stream" });
    ev("message_start", { message: { id: "m", type: "message", role: "assistant", model: sent[sent.length - 1].model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
    ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
    ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: a.text } });
    ev("content_block_stop", { index: 0 });
    ev("message_delta", { delta: { stop_reason: a.stop, stop_sequence: null }, usage: { output_tokens: 1 } });
    ev("message_stop", {});
    res.end();
  });
});

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  process.env.BETHEL_API_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => void server.close());
beforeEach(() => void (sent.length = 0));

const ask = async (step: "viva" | "board") => {
  const { generateJSON } = await import("@/lib/server/claude");
  return generateJSON<{ ok: boolean }>({ step, system: "s", content: [{ type: "text", text: "hi" }], schema: { type: "object" } });
};

describe("naming the model at work", () => {
  it("reads the version from the model's id, and knows Claude Code's only once it has answered", async () => {
    const { modelName, modelTitle, sawCliModel } = await import("@/lib/server/models");
    expect(["claude-opus-5-5", "claude-sonnet-5-20260101", "claude-opus-5-6[1m]", "<synthetic>"].map(modelTitle)).toEqual(["Opus 5.5", "Sonnet 5", "Opus 5.6", null]);
    expect([modelName("syllabus", "api"), modelName("syllabus", "cli")]).toEqual(["Opus 5.6", "Opus"]);
    sawCliModel("syllabus", "claude-opus-5-5");
    expect([modelName("syllabus", "cli"), modelName("lesson", "cli")]).toEqual(["Opus 5.5", "Sonnet"]);
  });
});

describe("a model for each step, over the API", () => {
  it("asks Opus to examine and Sonnet to write, both with a fallback if they decline", async () => {
    answers = [{ text: '{"ok":true}', stop: "end_turn" }, { text: "A lesson.", stop: "end_turn" }];
    expect(await ask("viva")).toEqual({ ok: true });
    const { streamMarkdown } = await import("@/lib/server/claude");
    const named: string[] = [];
    expect(await streamMarkdown({ step: "lesson", system: "s", content: [{ type: "text", text: "hi" }], onModel: (m) => named.push(m), onText: () => {} })).toBe("A lesson.");
    expect(named).toEqual(["Sonnet 5.6"]);
    expect(sent.map((s) => [s.model, s.fallbacks])).toEqual([["claude-opus-5-6", "default"], ["claude-sonnet-5-6", "default"]]);
  });

  it("asks once more when the answer misses the schema", async () => {
    answers = [{ text: '{"ok":', stop: "schema_enforcement_failed" }, { text: '{"ok":true}', stop: "end_turn" }];
    const { countFor, lessonTokens } = await import("@/lib/server/usage");
    expect(await countFor("weaving/i/1", () => ask("board"))).toEqual({ ok: true });
    expect(sent).toHaveLength(2);
    // both answers were paid for, so both are counted
    expect(lessonTokens("weaving/i/1")).toEqual({ total: 4, steps: [{ step: "board", fresh: 2, again: 0, written: 2 }] });
  });

  it("gives up after the second miss with a plain reason", async () => {
    answers = [{ text: "", stop: "schema_enforcement_failed" }, { text: "", stop: "schema_enforcement_failed" }];
    await expect(ask("board")).rejects.toThrow(/wrong shape/);
    expect(sent).toHaveLength(2);
  });
});
