import { NextResponse } from "next/server";
import { friendlyError, NoKeyError } from "./claude";
import { tr } from "../i18n";

/** Stream newline-delimited JSON events to the browser while long Claude work runs. */
export function ndjson(work: (send: (event: Record<string, unknown>) => void) => Promise<Record<string, unknown> | void>): Response {
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: Record<string, unknown>) => {
        try {
          controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
        } catch {
          /* client went away */
        }
      };
      const beat = setInterval(() => send({ type: "tick" }), 8000);
      try {
        const done = await work(send);
        send({ type: "done", ...(done || {}) });
      } catch (e) {
        send({ type: "error", message: e instanceof NoKeyError ? tr("Claude is not set up yet. Add your API key in Settings.") : friendlyError(e), nokey: e instanceof NoKeyError });
      } finally {
        clearInterval(beat);
        try {
          controller.close();
        } catch {}
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}

export function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function guard<T>(fn: () => Promise<T> | T): Promise<Response> {
  try {
    const out = await fn();
    return out instanceof Response ? out : NextResponse.json(out ?? { ok: true });
  } catch (e) {
    if (e instanceof NoKeyError) return fail(tr("Claude is not set up yet. Add your API key in Settings."), 412);
    return fail(friendlyError(e), 500);
  }
}
