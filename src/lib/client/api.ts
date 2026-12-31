"use client";
import { noteSlip } from "./slips";
import { tr } from "../i18n";

export type StreamEvent = { type: string; [k: string]: unknown };

/** Runs a request, and remembers what went wrong with it in case the student reports a problem. */
async function noting<T>(url: string, work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (e) {
    noteSlip(e, url);
    throw e;
  }
}

/** POST and read an NDJSON stream, calling onEvent for each line. Resolves with the final "done" event. */
export function streamPost(url: string, body: BodyInit | object | null, onEvent: (e: StreamEvent) => void, opts: { method?: string; signal?: AbortSignal } = {}): Promise<StreamEvent> {
  return noting(url, stream(url, body, onEvent, opts));
}

async function stream(url: string, body: BodyInit | object | null, onEvent: (e: StreamEvent) => void, opts: { method?: string; signal?: AbortSignal }): Promise<StreamEvent> {
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  const res = await fetch(url, {
    method: opts.method || "POST",
    signal: opts.signal,
    body: body == null ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
    headers: isForm || body == null ? undefined : { "Content-Type": "application/json" },
  });
  if (!res.ok || !res.body) {
    let msg = tr("Something went wrong ({status}).", { status: res.status });
    try {
      msg = (await res.json()).error || msg;
    } catch {}
    throw new Error(msg);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let last: StreamEvent = { type: "done" };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      const e = JSON.parse(line) as StreamEvent;
      if (e.type === "error") throw new Error(String(e.message || tr("Something went wrong.")));
      if (e.type === "done") last = e;
      onEvent(e);
    }
  }
  return last;
}

export function api<T = Record<string, unknown>>(url: string, method = "POST", body?: object | FormData): Promise<T> {
  return noting(url, ask<T>(url, method, body));
}

async function ask<T>(url: string, method: string, body?: object | FormData): Promise<T> {
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  const res = await fetch(url, {
    method,
    body: body == null ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
    headers: body == null || isForm ? undefined : { "Content-Type": "application/json" },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || tr("Something went wrong ({status}).", { status: res.status }));
  return data as T;
}
