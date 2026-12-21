import { describe, expect, it, beforeAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { childEnv, cliStatus, runCli, testPlanToken } from "@/lib/server/cli";

// A stand-in for the claude CLI: answers auth status, and replies to -p in stream-json.
const FAKE = `#!/usr/bin/env node
const a = process.argv.slice(2);
if (a[0] === "--version") { console.log("9.9.9 (Claude Code)"); process.exit(0); }
if (a[0] === "auth") { console.log(JSON.stringify({ loggedIn: process.env.FAKE_SIGNED_OUT ? false : true, authMethod: "claude.ai", email: "me@example.com" })); process.exit(0); }
let input = ""; process.stdin.on("data", (d) => (input += d)); process.stdin.on("end", () => {
  const out = (o) => process.stdout.write(JSON.stringify(o) + "\\n");
  if (process.env.CLAUDE_CODE_OAUTH_TOKEN === "sk-ant-oat01-bad") { out({ type: "result", subtype: "success", is_error: true, result: "Failed to authenticate. API Error: 401" }); return; }
  if (process.env.FAKE_FAIL) { out({ type: "result", subtype: "success", is_error: true, result: "Claude AI usage limit reached|1765000000" }); return; }
  const leaked = Object.keys(process.env).filter((k) => k.startsWith("ANTHROPIC_"));
  const schema = a.includes("--json-schema");
  const text = schema ? JSON.stringify({ ok: true }) : "Hello " + input.trim() + " leaked=" + leaked.join(",") + " system=" + a[a.indexOf("--system-prompt") + 1];
  out({ type: "system", subtype: "init" });
  for (const piece of [text.slice(0, 5), text.slice(5)]) out({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: piece } } });
  out({ type: "result", subtype: "success", is_error: false, result: text, ...(schema ? { structured_output: { ok: true } } : {}) });
});
`;

beforeAll(() => {
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "bethel-cli-"));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fake-claude-"));
  const bin = path.join(dir, "claude");
  fs.writeFileSync(bin, FAKE, { mode: 0o755 });
  process.env.CLAUDE_BIN = bin;
});

describe("Claude Code provider", () => {
  it("drops ANTHROPIC_* and nested-session vars from the child env", () => {
    const e = childEnv({ PATH: "/bin", ANTHROPIC_BASE_URL: "http://localhost:11434", ANTHROPIC_API_KEY: "x", CLAUDECODE: "1", HOME: "/h" } as unknown as NodeJS.ProcessEnv);
    expect(e).toEqual({ PATH: "/bin", HOME: "/h" });
  });

  it("reports installed and signed in", () => {
    const s = cliStatus(true);
    expect(s).toMatchObject({ installed: true, loggedIn: true, account: "me@example.com" });
  });

  it("streams text and never passes the Ollama base URL on", async () => {
    process.env.ANTHROPIC_BASE_URL = "http://localhost:11434";
    const pieces: string[] = [];
    const r = await runCli({ system: "Be brief", prompt: "Dylan", onText: (t) => pieces.push(t) });
    delete process.env.ANTHROPIC_BASE_URL;
    expect(r.text).toBe("Hello Dylan leaked= system=Be brief");
    expect(pieces.join("")).toBe(r.text);
  });

  it("returns structured output for a schema", async () => {
    const r = await runCli({ system: "s", prompt: "p", schema: { type: "object" } });
    expect(r.structured).toEqual({ ok: true });
  });

  it("sends pictures along in their places, and plain words as a plain prompt", async () => {
    const { forCli } = await import("@/lib/server/claude");
    const image = { type: "image" as const, source: { type: "base64" as const, media_type: "image/png" as const, data: "AAAA" } };
    const history = [{ role: "user" as const, content: [{ type: "text" as const, text: "The map:" }, image] }, { role: "assistant" as const, content: [{ type: "text" as const, text: "Seen." }] }];
    expect(forCli([{ type: "text", text: "One" }, { type: "text", text: "Two" }])).toBe("One\n\nTwo");
    const blocks = forCli([{ type: "text", text: "Answer" }], history);
    expect(blocks).toEqual([{ type: "text", text: "The conversation so far:\n\n[Student turn]\n\nThe map:" }, image, { type: "text", text: "[Your earlier reply]\n\nSeen.\n\n[Now the new turn]\n\nAnswer" }]);
    const r = await runCli({ system: "s", prompt: blocks });
    expect(r.text).toContain('{"type":"user","message":{"role":"user","content":[{"type":"text"');
    expect(r.text).toContain('"data":"AAAA"');
  });

  it("explains a usage limit", async () => {
    process.env.FAKE_FAIL = "1";
    await expect(runCli({ system: "s", prompt: "p" })).rejects.toThrow(/usage limit/);
    delete process.env.FAKE_FAIL;
  });

  it("signs in with the plan token from Settings, over the server's own", async () => {
    const { setSecret } = await import("@/lib/server/settings");
    const own = { PATH: "/bin", CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-own" } as unknown as NodeJS.ProcessEnv;
    expect(childEnv(own).CLAUDE_CODE_OAUTH_TOKEN).toBe("sk-ant-oat01-own");
    setSecret("claude_plan_token", "sk-ant-oat01-pasted");
    expect(childEnv(own).CLAUDE_CODE_OAUTH_TOKEN).toBe("sk-ant-oat01-pasted");
    setSecret("claude_plan_token", null);
    expect(childEnv(own).CLAUDE_CODE_OAUTH_TOKEN).toBe("sk-ant-oat01-own");
  });

  it("saves only a plan token that works, and never sends it back", async () => {
    const { planToken } = await import("@/lib/server/settings");
    const { POST, DELETE } = await import("@/app/api/settings/token/route");
    const post = (token: string) => POST(new Request("http://x", { method: "POST", body: JSON.stringify({ token }) }));
    expect((await post("sk-ant-api03-something")).status).toBe(400);
    const bad = await post("sk-ant-oat01-bad");
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toMatch(/not accepted/);
    expect(planToken()).toBeNull();
    // wrapped by the terminal it was copied from
    const good = await post("sk-ant-oat01-good\n  wxyz ");
    expect(good.status).toBe(200);
    const body = JSON.stringify(await good.json());
    expect(body).toContain('"tokenHint":"wxyz"');
    expect(body).not.toContain("sk-ant-oat01");
    expect(planToken()).toBe("sk-ant-oat01-goodwxyz");
    await DELETE();
    expect(planToken()).toBeNull();
  });

  it("takes a token whose plan has reached its limit, and says so", async () => {
    process.env.FAKE_FAIL = "1";
    expect(await testPlanToken("sk-ant-oat01-full")).toMatchObject({ ok: true, note: expect.stringMatching(/usage limit/) });
    delete process.env.FAKE_FAIL;
  });
});
