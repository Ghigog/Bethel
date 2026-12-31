import type Anthropic from "@anthropic-ai/sdk";
import { execFileSync, spawn } from "node:child_process";
import os from "node:os";
import { planToken } from "./settings";
import type { Used } from "./usage";
import { tr } from "../i18n";

/**
 * Claude Code provider: runs the locally installed, signed-in `claude` CLI in headless mode,
 * so the app uses the student's Claude subscription instead of an API key.
 */

export class CliError extends Error {
  /** auth: the sign-in or plan token was turned down; limit: it works, but the plan has nothing left for now. */
  constructor(message: string, readonly kind?: "auth" | "limit") {
    super(message);
  }
}

const bin = () => process.env.CLAUDE_BIN || "claude";

/** The child gets the server's environment minus anything that would redirect or re-authenticate it
 *  (ANTHROPIC_BASE_URL pointing at a local model server, a stray ANTHROPIC_API_KEY, nested-session flags).
 *  A plan token pasted in Settings replaces whatever sign-in the server itself was given. */
export function childEnv(env: NodeJS.ProcessEnv = process.env, token: string | null = planToken()): NodeJS.ProcessEnv {
  const out = {} as NodeJS.ProcessEnv;
  for (const [k, v] of Object.entries(env)) {
    if (/^ANTHROPIC_/.test(k) || k === "CLAUDECODE" || k === "CLAUDE_CODE_ENTRYPOINT") continue;
    out[k] = v;
  }
  if (token) out.CLAUDE_CODE_OAUTH_TOKEN = token;
  return out;
}

export type CliStatus = { installed: boolean; loggedIn: boolean; account?: string; version?: string; message?: string };

let cache: { at: number; s: CliStatus } | null = null;

/** Look again next time: the sign-in just changed. */
export function forgetCliStatus(): void {
  cache = null;
}

/** Is Claude Code installed and signed in? Cached: a minute when ready, a few seconds when not. */
export function cliStatus(fresh = false): CliStatus {
  if (!fresh && cache && Date.now() - cache.at < (cache.s.loggedIn ? 60_000 : 5_000)) return cache.s;
  const opts = { env: childEnv(), cwd: os.tmpdir(), timeout: 15_000, encoding: "utf8" as const, stdio: ["ignore", "pipe", "pipe"] as ["ignore", "pipe", "pipe"] };
  let s: CliStatus;
  let version: string | undefined;
  try {
    version = execFileSync(bin(), ["--version"], opts).trim();
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    s = err.code === "ENOENT" ? { installed: false, loggedIn: false } : { installed: false, loggedIn: false, message: firstLine(err) };
    cache = { at: Date.now(), s };
    return s;
  }
  try {
    s = parseAuth(execFileSync(bin(), ["auth", "status"], opts), version);
  } catch (e) {
    const err = e as NodeJS.ErrnoException & { stdout?: string; stderr?: string };
    // signed out can mean a non-zero exit with JSON on stdout; anything we can't read, we let the real call decide
    try {
      s = parseAuth(String(err.stdout || ""), version);
    } catch {
      s = { installed: true, loggedIn: true, version, message: tr("Couldn't read \"claude auth status\": {firstLine}", { firstLine: firstLine(err) }) };
    }
  }
  cache = { at: Date.now(), s };
  return s;
}

function firstLine(e: { stderr?: unknown; message?: string }): string {
  return String(e.stderr || e.message || e).trim().split("\n")[0].slice(0, 200);
}

function parseAuth(raw: string, version?: string): CliStatus {
  const j = JSON.parse(raw) as { loggedIn?: boolean; email?: string; account?: { email?: string }; authMethod?: string };
  return { installed: true, loggedIn: !!j.loggedIn, version, account: j.email || j.account?.email || (j.loggedIn ? j.authMethod : undefined) };
}

/** Open Claude Code's sign-in in the browser on the computer running the app. */
export function startLogin(): void {
  cache = null;
  const child = spawn(bin(), ["auth", "login"], { env: childEnv(), cwd: os.tmpdir(), detached: true, stdio: "ignore" });
  child.on("error", () => {});
  child.unref();
}

/** tools: built-in tools to switch on (none by default); allow: the permission rules that let them run without asking. */
export type CliRun = { system: string; /** Words alone, or words with pictures and PDFs among them. */ prompt: string | Anthropic.Beta.Messages.BetaContentBlockParam[]; schema?: Record<string, unknown>; model?: string; effort?: string; tools?: string[]; allow?: string[]; /** pieces of a structured answer that arrives as a tool call's input */ onJson?: (t: string) => void; onText?: (t: string) => void; /** Told the full id of the model Claude Code uses. */ onModel?: (id: string) => void; /** Told what the request used, also when it failed. */ onUsed?: (used: Used[]) => void; /** Sign in with this plan token instead of the saved one. */ token?: string; /** Give up after this many milliseconds. */ timeout?: number };

type CliUsage = { modelUsage?: Record<string, { inputTokens?: number; outputTokens?: number; cacheReadInputTokens?: number; cacheCreationInputTokens?: number }> };

/** Claude Code's own count at the end of a run, model by model: a page it read may have been summed up by a smaller one. */
function usedIn(r: CliUsage): Used[] {
  return Object.entries(r.modelUsage || {}).map(([model, u]) => ({ model, input: u.inputTokens || 0, cacheRead: u.cacheReadInputTokens || 0, cacheWrite: u.cacheCreationInputTokens || 0, output: u.outputTokens || 0 }));
}

/** One headless turn, with no tools unless o.tools names some. Streams text through onText; returns the final text and structured output. */
export function runCli(o: CliRun): Promise<{ text: string; structured?: unknown }> {
  const args = [
    "-p",
    "--output-format", "stream-json",
    "--verbose",
    "--include-partial-messages",
    "--tools", (o.tools || []).join(","),
    "--strict-mcp-config",
    "--disable-slash-commands",
    "--no-session-persistence",
    "--system-prompt", o.system,
  ];
  // anything not allowed here is refused: a headless run has no one to ask
  if (o.allow?.length) args.push("--allowedTools", o.allow.join(","));
  if (o.schema) args.push("--json-schema", JSON.stringify(o.schema));
  // pictures travel inside a message, which Claude Code reads as a line of JSON
  const blocks = typeof o.prompt === "string" ? null : o.prompt;
  if (blocks) args.push("--input-format", "stream-json");
  if (o.model) args.push("--model", o.model);
  if (o.effort) args.push("--effort", o.effort);

  return new Promise((resolve, reject) => {
    const child = spawn(bin(), args, { env: o.token ? childEnv(process.env, o.token) : childEnv(), cwd: os.tmpdir(), stdio: ["pipe", "pipe", "pipe"], timeout: o.timeout });
    let buf = "";
    let err = "";
    let result: { is_error?: boolean; subtype?: string; result?: string; structured_output?: unknown; errors?: string[] } & CliUsage | null = null;
    let streamed = "";

    child.on("error", (e: NodeJS.ErrnoException) =>
      reject(new CliError(e.code === "ENOENT" ? tr("Claude Code isn't installed on this computer. Install it, sign in, then try again.") : tr("Couldn't start Claude Code: {message}", { message: e.message }))),
    );
    child.stderr.on("data", (d) => (err += d));
    child.stdout.on("data", (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        let ev: { type?: string; subtype?: string; model?: string; event?: { type?: string; message?: { model?: string }; delta?: { type?: string; text?: string; partial_json?: string } } } & Record<string, unknown>;
        try {
          ev = JSON.parse(line);
        } catch {
          continue;
        }
        // named when it starts, and again by the answer itself, in case another model stood in
        if (ev.type === "system" && ev.subtype === "init" && ev.model) o.onModel?.(ev.model);
        if (ev.type === "stream_event" && !ev.parent_tool_use_id && ev.event?.type === "message_start" && ev.event.message?.model) o.onModel?.(ev.event.message.model);
        if (ev.type === "stream_event" && ev.event?.type === "content_block_delta" && ev.event.delta?.type === "text_delta" && ev.event.delta.text) {
          streamed += ev.event.delta.text;
          o.onText?.(ev.event.delta.text);
        } else if (ev.type === "stream_event" && !ev.parent_tool_use_id && ev.event?.type === "content_block_delta" && ev.event.delta?.type === "input_json_delta" && ev.event.delta.partial_json) {
          o.onJson?.(ev.event.delta.partial_json);
        } else if (ev.type === "result") result = ev as typeof result;
      }
    });
    child.on("close", (code, signal) => {
      if (result) o.onUsed?.(usedIn(result));
      if (!result && signal && o.timeout) return reject(new CliError(tr("Claude Code didn't answer in time. Try again in a moment.")));
      if (result && !result.is_error && (result.subtype === "success" || !result.subtype))
        return resolve({ text: result.result ?? streamed, structured: result.structured_output });
      const said = (result?.result || result?.errors?.join(" ") || err || tr("exit code {code}", { code })).trim().split("\n").slice(-3).join(" ");
      if (/log ?in|logged in|authenticat|invalid api key|oauth/i.test(said))
        return reject(new CliError(tr("{what} Claude Code says: \"{said}\"", { what: planToken() ? tr("Your Claude plan token isn't working. Paste a new one in Settings, then try again.") : tr("Claude Code isn't signed in. Paste a plan token in Settings, or run \"claude\" in a terminal and sign in, then try again."), said }), "auth"));
      if (/usage limit|rate limit|limit reached|resets? at/i.test(said))
        return reject(new CliError(tr("Your Claude plan's usage limit is reached for now. Claude Code says: \"{said}\"", { said }), "limit"));
      reject(new CliError(tr("Claude Code couldn't finish. It says: \"{said}\"", { said })));
    });
    // a child that dies early closes its end; what it said about that is reported below
    child.stdin.on("error", () => {});
    child.stdin.end(blocks ? `${JSON.stringify({ type: "user", message: { role: "user", content: blocks } })}\n` : (o.prompt as string));
  });
}

/** Try a plan token with a tiny request before saving it: `claude auth status` calls any token signed in. */
export async function testPlanToken(token: string): Promise<{ ok: true; note?: string } | { ok: false; message: string }> {
  try {
    await runCli({ system: "Reply with OK.", prompt: "Hi", model: "haiku", token, timeout: 60_000 });
    return { ok: true };
  } catch (e) {
    const err = e as CliError;
    if (err.kind === "limit") return { ok: true, note: err.message };
    if (err.kind === "auth") return { ok: false, message: tr("That token was not accepted. Check you copied all of it, or run claude setup-token again for a new one.") };
    return { ok: false, message: err.message };
  }
}
