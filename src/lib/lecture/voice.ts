"use client";
import { type Lecture, tokens } from "./lecture";
import { type Language } from "../language";
import { type Professor, voiceOf } from "../professor";
import { script, spoken } from "./speech";
import { loudness, wordTimes } from "./timing";

/* The voice of a lecture, a line at a time. It is made on this computer by a worker, in the order it will be needed,
   and each finished line is kept in the browser, so a lecture heard before starts at once and costs nothing. */

const VERSION = "pocket-1"; // changed when the voices or the way they are given their words change: old lines are made again
const STORE = "bethel-voice-lines";
const KEEP = 400; // lines, about eight lectures
const HZ = 24000;

export type Said = { url: string; words: number[]; length: number; /** how loud the voice is, 25 times a second, each a digit from 0 to 9: the mouth follows it */ loud: string };

/** A name for what a line sounds like. */
function nameOf(text: string, say: Lecture["say"], voice: string, language: Language): string {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (const c of `${VERSION}|${language === "en" ? "" : `${language}|`}${voice}|${text}|${JSON.stringify(say)}`) {
    const n = c.codePointAt(0)!;
    a = Math.imul(a ^ n, 2654435761);
    b = Math.imul(b ^ n, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

function wav(pieces: Float32Array[]): ArrayBuffer {
  const n = pieces.reduce((a, p) => a + p.length, 0);
  const out = new DataView(new ArrayBuffer(44 + n * 2));
  const word = (at: number, s: string) => [...s].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
  word(0, "RIFF");
  out.setUint32(4, 36 + n * 2, true);
  word(8, "WAVEfmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 1, true);
  out.setUint32(24, HZ, true);
  out.setUint32(28, HZ * 2, true);
  out.setUint16(32, 2, true);
  out.setUint16(34, 16, true);
  word(36, "data");
  out.setUint32(40, n * 2, true);
  let at = 44;
  for (const p of pieces) for (const x of p) {
    out.setInt16(at, Math.max(-1, Math.min(1, x)) * 32767, true);
    at += 2;
  }
  return out.buffer;
}

/** Do something that should go on while the page is out of view: a browser leaves a page holding a lock running. */
export async function awake<T>(work: () => Promise<T>): Promise<T> {
  if (typeof navigator === "undefined" || !navigator.locks) return work();
  return navigator.locks.request("bethel-at-work", { mode: "shared" }, work) as Promise<T>;
}

/** Fetch the voice itself and keep it, so that it is there when the first lecture is. */
export async function fetchVoice(signal: AbortSignal, by?: Professor | null, language: Language = "en") {
  const m = new Maker(() => {});
  const stop = () => m.close();
  signal.addEventListener("abort", stop);
  await m.ask("ready", { voice: voiceOf(by), language }).catch(() => {}); // it is tried again, and said, when there is a line to make
  signal.removeEventListener("abort", stop);
  m.close();
}

/** The worker, asked and answered. */
class Maker {
  private worker = new Worker("/voice/worker.mjs", { type: "module" });
  private waiting = new Map<number, { yes: (v: never) => void; no: (e: Error) => void }>();
  private n = 0;
  constructor(onFetch: (part: number) => void) {
    this.worker.onmessage = ({ data }) => {
      if (data.type === "fetching") return onFetch(data.part);
      const w = this.waiting.get(data.n);
      this.waiting.delete(data.n);
      if (data.type === "done") w?.yes(data.value as never);
      else w?.no(new Error(data.message));
    };
    this.worker.onerror = (e) => {
      for (const w of this.waiting.values()) w.no(new Error(e.message || "The voice could not be started."));
      this.waiting.clear();
    };
  }
  ask<T>(job: string, more: object = {}): Promise<T> {
    return new Promise<T>((yes, no) => {
      this.waiting.set(++this.n, { yes: yes as (v: never) => void, no });
      this.worker.postMessage({ job, n: this.n, ...more });
    });
  }
  close() {
    this.worker.terminate();
    this.waiting.clear();
  }
}

export class Voice {
  readonly lines: (Said | null)[];
  /** how much of the voice itself has been fetched, 0 to 1; null when it is not being fetched */
  fetching: number | null = null;
  failed: string | null = null;
  /** seconds of work for each second of speech, over all the workers; null until measured */
  pace: number | null = null;
  private first = 0;
  private busy = new Set<number>();
  private makers: Maker[] = [];
  private closed = false;
  private looked: Promise<void> | null = null;
  private working = false;
  private spent = { work: 0, speech: 0 };
  private speaker: string;
  private language: Language;

  constructor(
    private lecture: Lecture,
    private changed: () => void,
    /** how many workers at most */
    private hands = 2,
  ) {
    this.lines = lecture.lines.map(() => null);
    this.speaker = voiceOf(lecture.by);
    this.language = lecture.language || "en";
  }

  get done() {
    return this.lines.every(Boolean);
  }

  /** Bring in the lines kept from before. */
  look(): Promise<void> {
    return (this.looked ??= (async () => {
      const store = await this.store();
      if (!store) return;
      await Promise.all(
        this.lecture.lines.map((_, i) => this.find(i, store)),
      );
      if (!this.closed) this.changed();
    })());
  }

  /** Bring in one line, if it is kept. */
  private async find(i: number, store: Cache | null): Promise<boolean> {
    const r = await store?.match(this.key(i)).catch(() => undefined);
    const words = r && (JSON.parse(r.headers.get("x-words") || "null") as number[] | null);
    if (!r || !words || words.length !== tokens(this.lecture.lines[i].text).length) return false;
    const blob = await r.blob();
    if (this.closed) return false;
    this.lines[i] = { url: URL.createObjectURL(blob), words, length: Number(r.headers.get("x-length")), loud: r.headers.get("x-loud") || "" };
    return true;
  }

  /** Make whatever is missing, the line about to be said first. */
  async make(from = this.first) {
    this.first = from;
    if (this.working || this.failed || this.closed) return;
    this.working = true;
    await this.look();
    if (this.done || this.closed) return void (this.working = false);
    try {
      const start = async () => {
        const m = new Maker((part) => {
          this.fetching = part;
          this.changed();
        });
        this.makers.push(m);
        await m.ask("ready", { voice: this.speaker, language: this.language });
        this.fetching = null;
        return this.run(m);
      };
      // a second pair of hands where the computer has plenty, once the voice has been fetched
      const one = start();
      const two = this.hands > 1 && (navigator.hardwareConcurrency || 1) >= 8 ? this.after(() => this.pace !== null || this.done).then(() => (this.done || this.closed ? undefined : start().catch(() => undefined))) : null;
      await awake(() => Promise.all([one, two]));
    } catch (e) {
      if (!this.closed) this.failed = (e as Error).message;
    }
    this.fetching = null;
    this.makers.forEach((m) => m.close());
    this.makers = [];
    this.busy.clear();
    this.working = false;
    if (!this.closed) this.changed();
  }

  /** Once more, after it failed. */
  retry() {
    this.failed = null;
    this.changed();
    void this.make();
  }

  close() {
    this.closed = true;
    this.makers.forEach((m) => m.close());
    for (const l of this.lines) if (l) URL.revokeObjectURL(l.url);
  }

  private key = (i: number) => `/voice-line/${nameOf(this.lecture.lines[i].text, this.lecture.say, this.speaker, this.language)}`;
  private store = async () => (typeof caches === "undefined" ? null : caches.open(STORE).catch(() => null));
  private async after(so: () => boolean) {
    while (!so() && !this.closed && !this.failed) await new Promise((r) => setTimeout(r, 200));
  }

  private async run(m: Maker) {
    for (;;) {
      const n = this.lines.length;
      let i = -1;
      for (let k = 0; k < n && i < 0; k++) {
        const j = (this.first + k) % n;
        if (!this.lines[j] && !this.busy.has(j)) i = j;
      }
      if (i < 0 || this.closed) return;
      this.busy.add(i);
      // another page of Bethel may have made it meanwhile
      if (await this.find(i, await this.store())) {
        this.busy.delete(i);
        this.changed();
        continue;
      }
      const start = performance.now();
      const s = spoken(this.lecture.lines[i].text, this.lecture.say, this.language);
      const read = script(s);
      const said = read.flatMap((w, k) => (w ? [k] : []));
      const words = new Array<number>(read.length).fill(NaN);
      const pieces: Float32Array[] = [];
      let length = 0;
      if (said.length)
        for (const b of await m.ask<{ from: number; to: number; samples: Float32Array }[]>("speak", { words: said.map((k) => read[k]), voice: this.speaker, language: this.language })) {
          const own = said.slice(b.from, b.to);
          const at = wordTimes(own.map((k) => s.words[k]), own.map((k) => read[k].match(/[.,;:!?…]$/)?.[0] || ""), b.samples, HZ);
          own.forEach((k, n) => (words[k] = length + at[n]));
          pieces.push(b.samples);
          length += b.samples.length / HZ;
        }
      // a word that makes no sound starts with the one after it
      for (let k = words.length - 1, next = length; k >= 0; k--) Number.isNaN(words[k]) ? (words[k] = next) : (next = words[k]);
      const loud = loudness(pieces, HZ);
      const body = wav(pieces);
      this.busy.delete(i);
      if (this.closed) return;
      this.spent.work += (performance.now() - start) / 1000;
      this.spent.speech += length;
      this.pace = this.spent.work / Math.max(0.1, this.spent.speech) / Math.max(1, this.makers.length);
      this.lines[i] = { url: URL.createObjectURL(new Blob([body], { type: "audio/wav" })), words, length, loud };
      this.changed();
      void this.keep(i, body, words, length, loud);
    }
  }

  private async keep(i: number, body: ArrayBuffer, words: number[], length: number, loud: string) {
    const store = await this.store();
    if (!store) return;
    try {
      await store.put(this.key(i), new Response(body, { headers: { "Content-Type": "audio/wav", "x-words": JSON.stringify(words.map((w) => Math.round(w * 1000) / 1000)), "x-length": String(length), "x-loud": loud } }));
      const all = await store.keys();
      for (const old of all.slice(0, Math.max(0, all.length - KEEP))) await store.delete(old);
    } catch {
      /* no room: it is made again next time */
    }
  }
}
