import Anthropic from "@anthropic-ai/sdk";
import fs from "node:fs";
import path from "node:path";
import { apiKey, provider } from "./settings";
import { CliError, cliStatus, runCli } from "./cli";
import { apiModel, cliModel, modelTitle, sawCliModel, type Step } from "./models";
import { counter, type Used } from "./usage";
import { tr } from "../i18n";

export class NoKeyError extends Error {
  constructor(msg = tr("No Claude API key yet. Add one in Settings, or switch to Claude Code.")) {
    super(msg);
  }
}

/** Ready to ask Claude: Claude Code installed and signed in, or an API key, depending on Settings. */
export function claudeReady(): boolean {
  return provider() === "cli" ? cliStatus().loggedIn : !!apiKey();
}

/** Content blocks for Claude Code: a plain prompt where it is all words, or the words with the pictures and PDFs left in their places. */
export function forCli(content: Content, history: Anthropic.Beta.Messages.BetaMessageParam[] = []): string | Content {
  const out: Content = [];
  const say = (t: string) => {
    const last = out[out.length - 1];
    if (last?.type === "text") last.text += `\n\n${t}`;
    else if (t) out.push({ type: "text", text: t });
  };
  const put = (c: string | Content) => {
    for (const b of typeof c === "string" ? [{ type: "text" as const, text: c }] : c) {
      if (b.type === "text") say(b.text);
      else if (b.type === "document" && b.source.type === "text") say(`<document title="${b.title || ""}">\n${b.source.data}\n</document>`);
      else if (b.type === "document") say(`Document: ${b.title || "untitled"}`), out.push(b);
      else if (b.type === "image") out.push(b);
    }
  };
  if (history.length) {
    say("The conversation so far:");
    for (const m of history) {
      say(`[${m.role === "user" ? "Student turn" : "Your earlier reply"}]`);
      put(m.content as string | Content);
    }
    say("[Now the new turn]");
  }
  put(content);
  return out.every((b) => b.type === "text") ? out.map((b) => (b as { text: string }).text).join("\n\n") : out;
}

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";
type Content = Anthropic.Beta.Messages.BetaContentBlockParam[];

export function client(key = apiKey()): Anthropic {
  if (!key) throw new NoKeyError();
  // Always talk to Anthropic's API. ANTHROPIC_BASE_URL in the shell (often pointing at a local
  // model server for other tools) is ignored on purpose; BETHEL_API_BASE_URL overrides it if needed.
  return new Anthropic({ apiKey: key, authToken: null, baseURL: process.env.BETHEL_API_BASE_URL || "https://api.anthropic.com", maxRetries: 4, timeout: 15 * 60 * 1000 });
}

/** Server-side refusal fallback where the model supports it (not Haiku). */
function fallbackParams(m: string): { betas?: Anthropic.Beta.AnthropicBeta[]; fallbacks?: "default" } {
  return /^claude-(opus|sonnet)-5-[56]$/.test(m) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } : {};
}

/** What an answer over the API used. */
function usedBy(msg: Anthropic.Beta.Messages.BetaMessage): Used[] {
  const u = msg.usage;
  return [{ model: msg.model, input: u.input_tokens, cacheRead: u.cache_read_input_tokens || 0, cacheWrite: u.cache_creation_input_tokens || 0, output: u.output_tokens }];
}

function check(msg: Anthropic.Beta.Messages.BetaMessage) {
  if (msg.stop_reason === "refusal") throw new Error(tr("Claude declined this request. Try rewording it."));
  if (msg.stop_reason === "max_tokens") throw new Error(tr("The answer was too long and got cut off. Try again, or narrow the request."));
}

/** The JSON of a structured answer: the last text block. */
function jsonOf(msg: Anthropic.Beta.Messages.BetaMessage): string {
  return msg.content.reduce((last, b) => (b.type === "text" ? b.text : last), "");
}

/** Claude's answer never fitted the schema, so what came back is unusable (newer than the SDK's own list of reasons). */
function missedSchema(msg: Anthropic.Beta.Messages.BetaMessage): boolean {
  return (msg.stop_reason as string | null) === "schema_enforcement_failed";
}

/** Ask for JSON matching a schema (structured outputs). Streams under the hood to avoid timeouts. */
export async function generateJSON<T>(opts: {
  step: Step;
  system: string;
  content: Content;
  schema: Record<string, unknown>;
  effort?: Effort;
  maxTokens?: number;
  onProgress?: (chars: number) => void;
  /** given the answer piece by piece as it is written; `again` is called if it has to be asked for a second time */
  onPiece?: (piece: string) => void;
  again?: () => void;
  /** told the name of the model that answers, such as "Opus 5.6", as soon as it is known */
  onModel?: (name: string) => void;
  history?: Anthropic.Beta.Messages.BetaMessageParam[];
}): Promise<T> {
  const named = (name: string | null) => name && opts.onModel?.(name);
  const used = counter(opts.step);
  if (provider() === "cli") {
    if (!cliStatus().loggedIn) throw new NoKeyError(notReadyMessage());
    let n = 0;
    const r = await runCli({
      system: opts.system,
      prompt: forCli(opts.content, opts.history),
      schema: opts.schema,
      model: cliModel(opts.step),
      onModel: (id) => named(sawCliModel(opts.step, id)),
      onUsed: used,
      effort: opts.effort ?? "medium",
      onText: opts.onProgress || opts.onPiece ? (t) => (opts.onProgress?.((n += t.length)), opts.onPiece?.(t)) : undefined,
      // Claude Code may hand a structured answer over as the input of a tool call, which arrives in pieces of its own kind
      onJson: opts.onPiece,
    });
    if (r.structured !== undefined && r.structured !== null) return r.structured as T;
    return JSON.parse(r.text.replace(/^```(?:json)?\s*|\s*```$/g, "")) as T;
  }
  const m = apiModel(opts.step);
  let n = 0;
  const ask = async () => {
    const stream = client().beta.messages.stream({
      model: m,
      max_tokens: opts.maxTokens ?? 32000,
      system: opts.system,
      cache_control: { type: "ephemeral" },
      messages: [...(opts.history || []), { role: "user", content: opts.content }],
      output_config: { effort: opts.effort ?? "medium", format: { type: "json_schema", schema: opts.schema } },
      ...fallbackParams(m),
    });
    stream.on("streamEvent", (e) => void (e.type === "message_start" && named(modelTitle(e.message.model))));
    if (opts.onProgress || opts.onPiece) stream.on("text", (t) => (opts.onProgress?.((n += t.length)), opts.onPiece?.(t)));
    const msg = await stream.finalMessage();
    used(usedBy(msg));
    return msg;
  };
  let msg = await ask();
  if (missedSchema(msg)) {
    opts.again?.();
    msg = await ask(); // asking once more usually works
  }
  if (missedSchema(msg)) throw new Error(tr("Claude's answer came back in the wrong shape. Try again."));
  check(msg);
  return JSON.parse(jsonOf(msg)) as T;
}

/* ---------- looking up public-domain passages ---------- */

/** Free libraries of public-domain texts. While writing a lesson Claude may search these and read a passage from them,
 *  so a quote from an old book is word for word. Nothing else on the web is reachable, and nothing is stored. */
export const PUBLIC_DOMAIN_LIBRARIES = [
  "perseus.tufts.edu", // Greek and Latin classics, with translations
  "gutenberg.org", // Project Gutenberg
  "wikisource.org", // Wikisource, every language
  "ccel.org", // Christian Classics Ethereal Library
  "newadvent.org", // the Church Fathers in translation
  "thelatinlibrary.com",
  "sacred-texts.com",
  "penelope.uchicago.edu", // LacusCurtius: Loeb translations now out of copyright
  "oll.libertyfund.org", // Online Library of Liberty
  "standardebooks.org",
];

/** How many searches and page reads one lesson may make, and how much of a page Claude reads: enough for a few
 *  quotes, small enough that a lesson costs only a little more than before. */
const LOOKUP = { searches: 4, fetches: 5, pageTokens: 12000 };

function lookupTools(): Anthropic.Beta.Messages.BetaToolUnion[] {
  return [
    { type: "web_search_20260318", name: "web_search", max_uses: LOOKUP.searches, allowed_domains: PUBLIC_DOMAIN_LIBRARIES },
    { type: "web_fetch_20260318", name: "web_fetch", max_uses: LOOKUP.fetches, allowed_domains: PUBLIC_DOMAIN_LIBRARIES, max_content_tokens: LOOKUP.pageTokens },
  ];
}

/** Claude Code's permission rules for the same libraries. A rule names one host, so the common ones are spelled out. */
export function cliLookupRules(): string[] {
  const hosts = new Set<string>();
  for (const d of PUBLIC_DOMAIN_LIBRARIES) {
    hosts.add(d);
    hosts.add(`www.${d}`);
  }
  for (const l of ["en", "la", "el", "grc", "fr", "de", "it", "es"]) hosts.add(`${l}.wikisource.org`);
  return ["WebSearch", ...[...hosts].map((h) => `WebFetch(domain:${h})`)];
}

/** Text that follows the last lookup: what Claude wrote once its reading was done. A lesson written with lookups
 *  is asked to read first and write after, so any note it made along the way is left out of the file. */
function finalText(blocks: Anthropic.Beta.Messages.BetaContentBlock[]): string {
  let start = 0;
  blocks.forEach((b, i) => {
    if (b.type !== "text" && b.type !== "thinking" && b.type !== "redacted_thinking") start = i + 1;
  });
  return blocks.slice(start).map((b) => (b.type === "text" ? b.text : "")).join("");
}

/** Stream Markdown text, calling onText with each piece. Returns the whole text.
 *  With lookup, Claude may search and read the free public-domain libraries above before it writes. */
export async function streamMarkdown(opts: { step: Step; system: string; content: Content; effort?: Effort; maxTokens?: number; lookup?: boolean; onModel?: (name: string) => void; onText: (t: string) => void }): Promise<string> {
  const named = (name: string | null) => name && opts.onModel?.(name);
  const used = counter(opts.step);
  if (provider() === "cli") {
    if (!cliStatus().loggedIn) throw new NoKeyError(notReadyMessage());
    const r = await runCli({ system: opts.system, prompt: forCli(opts.content), model: cliModel(opts.step), onModel: (id) => named(sawCliModel(opts.step, id)), onUsed: used, effort: opts.effort ?? "high", onText: opts.onText, ...(opts.lookup ? { tools: ["WebSearch", "WebFetch"], allow: cliLookupRules() } : {}) });
    return r.text;
  }
  const m = apiModel(opts.step);
  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [{ role: "user", content: opts.content }];
  const blocks: Anthropic.Beta.Messages.BetaContentBlock[] = [];
  let container: string | undefined;
  // a turn that searches and reads can pause on the server's side; send it back and it carries on (a few times at most)
  for (let round = 0; ; round++) {
    const stream = client().beta.messages.stream({
      model: m,
      max_tokens: opts.maxTokens ?? 64000,
      system: opts.system,
      cache_control: { type: "ephemeral" },
      messages,
      output_config: { effort: opts.effort ?? "high" },
      ...(opts.lookup ? { tools: lookupTools() } : {}),
      ...(container ? { container } : {}),
      ...fallbackParams(m),
    });
    stream.on("streamEvent", (e) => void (e.type === "message_start" && named(modelTitle(e.message.model))));
    stream.on("text", (t) => opts.onText(t));
    const msg = await stream.finalMessage();
    used(usedBy(msg));
    blocks.push(...msg.content);
    container = msg.container?.id ?? container;
    if (msg.stop_reason !== "pause_turn") {
      check(msg);
      break;
    }
    if (round >= 5) throw new Error(tr("Claude kept looking things up and didn't finish writing. Try again."));
    messages.push({ role: "assistant", content: msg.content });
  }
  return opts.lookup ? finalText(blocks) : blocks.map((b) => (b.type === "text" ? b.text : "")).join("");
}

function notReadyMessage(): string {
  const s = cliStatus(true);
  if (!s.installed) return tr("Claude Code isn't installed on this computer. Install it and sign in, or use an API key in Settings.");
  return tr("Claude Code isn't signed in. Run \"claude\" in a terminal and sign in, then try again.");
}

/** Cheap call to check a key works. */
export async function testKey(key: string): Promise<{ ok: true } | { ok: false; message: string }> {
  // A one-token message, so a key without credit or with a tight limit shows up now, not mid-course.
  try {
    await client(key).messages.create({ model: "claude-haiku-5-5", max_tokens: 1, messages: [{ role: "user", content: "Hi" }] });
    return { ok: true };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return { ok: false, message: tr("That key was not accepted. Check you copied all of it.") };
    if (e instanceof Anthropic.APIConnectionError) return { ok: false, message: tr("Couldn't reach Anthropic from the server. Check its internet access.") };
    return { ok: false, message: friendlyError(e) };
  }
}

type ApiBody = { error?: { type?: string; message?: string; details?: { error_code?: string } } };

/** Turn an Anthropic error into a plain sentence, always keeping Anthropic's own words. */
export function friendlyError(e: unknown): string {
  if (e instanceof NoKeyError || e instanceof CliError) return e.message;
  if (e instanceof Anthropic.APIError) {
    console.error("[claude]", e.status, e.requestID, JSON.stringify(e.error));
    const body = (e.error || {}) as ApiBody;
    const type = body.error?.type || "";
    const code = body.error?.details?.error_code || "";
    const said = body.error?.message || e.message;
    const ref = [code && tr("code {code}", { code }), e.requestID && tr("request {requestID}", { requestID: e.requestID })].filter(Boolean).join(", ");
    const quote = (said ? tr(" Anthropic says: \"{said}\"", { said }) : "") + (ref ? ` (${ref})` : "");
    const wait = Number(e.headers?.get?.("retry-after"));
    if (e.status === 401 || type === "authentication_error") return tr("Your Claude API key was not accepted. Update it in Settings.{quote}", { quote });
    if (e.status === 403 || type === "permission_error") return tr("Your API key isn't allowed to do this.{quote}", { quote });
    if (/credit|billing|balance/i.test(said) || type === "billing_error")
      return tr("Your Anthropic API account is out of credit. API credit is separate from a Claude.ai or Claude Code plan: top it up at console.anthropic.com under Billing.{quote}", { quote });
    if (code === "enforced_spend_limit_reached")
      return tr("Your Anthropic API account reached its monthly spend limit. Raise it at console.anthropic.com under Limits.{quote}", { quote });
    if (e.status === 429 || type === "rate_limit_error")
      return wait
        ? tr("Your API key hit Anthropic's rate limit. Try again in about {seconds} seconds.{quote}", { seconds: Math.ceil(wait), quote })
        : tr("Your API key hit Anthropic's rate limit. Wait a minute and try again.{quote}", { quote });
    if (e.status === 529 || type === "overloaded_error") return tr("Claude is overloaded right now (that's on Anthropic's side, not your account). Try again in a minute.");
    if (e.status && e.status >= 500) return tr("Anthropic had a server error ({status}). Try again in a minute.{quote}", { status: e.status, quote });
    return tr("Claude answered with an error{status}.{quote}", { status: e.status ? ` (${e.status})` : "", quote });
  }
  if (e instanceof Error) return e.message;
  return String(e);
}

/* ---------- prompts ---------- */

const PROMPT_DIR = path.join(process.cwd(), "prompts");

export function prompt(name: string): string {
  return fs.readFileSync(path.join(PROMPT_DIR, `${name}.md`), "utf8");
}
