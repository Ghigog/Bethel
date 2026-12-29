"use client";
import { type LineTime, type Scene, timeline } from "./draw";
import type { Lecture } from "./lecture";
import { Voice } from "./voice";

/* Gives a lecture: says each line, keeps the time the drawing follows, and waits for the voice where it is not ready.
   The place is kept as a line and how far into it, so lines still to be made can turn out longer or shorter than
   guessed without anything already said moving. */

/** A moment of silence, played on the first press so that the browser lets the voice follow by itself. */
const SILENCE = "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAwF0AAIC7AAACABAAZGF0YQIAAAAAAA==";

export type Phase = "still" | "waiting" | "playing" | "over";

export class Player {
  phase: Phase = "still";
  /** has it been set going on this visit? Before that the finished drawing is shown */
  begun = false;
  rate = 1;
  times: LineTime[] = [];
  scene!: Scene;
  readonly voice: Voice;
  private line = 0;
  private off = 0; // seconds into the line; below 0 in the pause before it
  private audio: HTMLAudioElement | null = null;
  private loaded = -1; // the line the audio holds
  private stamp = 0;
  private heard = { at: -1, when: 0 };
  private frame = 0;
  private beat: ReturnType<typeof setInterval> | null = null;

  constructor(
    readonly lecture: Lecture,
    /** something to show has changed; `drawn` is false when only the time has moved on */
    private changed: (more: boolean) => void,
  ) {
    this.voice = new Voice(lecture, () => {
      this.retime();
      if (this.phase === "waiting") this.step();
      this.changed(true);
    });
    this.retime();
    this.off = -this.gap(0);
  }

  private retime() {
    ({ times: this.times, scene: this.scene } = timeline(this.lecture, this.voice.lines));
  }
  /** The silence before a line. */
  private gap = (i: number) => this.times[i].start - (i ? this.times[i - 1].end : 0);

  get now() {
    return Math.max(0, this.times[this.line].start + this.off);
  }
  get length() {
    return this.scene.end;
  }
  /** The line being said, or about to be. */
  get saying() {
    return this.line;
  }
  /** How far the mouth is open, 0 to 1. */
  get mouth(): number {
    const said = this.voice.lines[this.line];
    return this.phase === "playing" && said && this.off >= 0 ? Number(said.loud[Math.floor(this.off * 25)] || 0) / 9 : 0;
  }
  /** Where the teacher is: the slide or slides being looked at. */
  get slides(): number[] {
    let at = this.scene.looks[0]?.slides || [1];
    for (const l of this.scene.looks) if (l.t <= this.now + 0.01) at = l.slides;
    return at;
  }
  /** How ready the voice is to go on from here without stopping, 0 to 1. */
  get ready(): number {
    const v = this.voice;
    if (v.failed) return 1;
    const len = (i: number) => this.times[i].end - this.times[i].start;
    let ahead = 0;
    let i = this.line;
    for (; i < v.lines.length && v.lines[i]; i++) ahead += len(i) - (i === this.line ? Math.max(0, this.off) : 0);
    if (i >= v.lines.length) return 1;
    let rest = 0;
    for (let j = i; j < v.lines.length; j++) if (!v.lines[j]) rest += len(j);
    if (v.pace === null) return Math.min(0.99, v.lines[this.line] ? 0.5 : 0);
    const need = Math.max(4, rest * (v.pace * 1.1 * this.rate - 1));
    return Math.min(1, ahead / need);
  }

  play() {
    if (this.phase === "playing" || this.phase === "waiting") return;
    if (this.phase === "over") this.place(0, -this.gap(0));
    this.begun = true;
    if (!this.audio) {
      this.audio = new Audio(SILENCE);
      this.audio.preload = "auto";
      void this.audio.play().catch(() => {});
    }
    this.phase = "waiting";
    this.stamp = performance.now();
    void this.voice.make(this.line);
    this.beat ??= setInterval(() => this.step(), 250); // goes on when the page is not in view
    this.step();
    const loop = () => {
      this.frame = 0;
      if (this.phase !== "playing" && this.phase !== "waiting") return;
      if (this.phase === "playing") this.step();
      this.frame = requestAnimationFrame(loop);
    };
    if (!this.frame) this.frame = requestAnimationFrame(loop);
    this.changed(true);
  }

  pause(phase: Phase = "still") {
    if (this.phase === "still" || this.phase === "over") return;
    this.phase = phase;
    this.audio?.pause();
    if (this.beat) clearInterval(this.beat);
    this.beat = null;
    this.changed(true);
  }

  setRate(rate: number) {
    this.rate = rate;
    if (this.audio) this.audio.playbackRate = rate;
    this.changed(true);
  }

  /** Go to a moment of the lecture, playing on if it was playing. */
  seek(t: number) {
    const i = this.times.findIndex((x) => t < x.end);
    if (i < 0) this.place(this.times.length - 1, Math.min(t, this.scene.end) - this.times[this.times.length - 1].start);
    else this.place(i, Math.max(t - this.times[i].start, -this.gap(i)));
    this.changed(true);
  }
  /** Go to where the teacher first turns to a slide. */
  seekSlide(n: number) {
    const i = this.lecture.lines.findIndex((l) => l.slide === n);
    if (i >= 0) this.toLine(i);
  }
  toLine(i: number) {
    this.place(i, i ? -0.35 : -this.gap(0));
    this.changed(true);
  }

  private place(line: number, off: number) {
    this.begun = true;
    this.line = line;
    this.off = off;
    this.loaded = -1;
    this.stamp = performance.now();
    this.audio?.pause();
    if (this.phase === "over") this.phase = "still";
    if (this.phase === "playing") this.phase = "waiting";
    if (this.phase === "waiting") void this.voice.make(line);
  }

  close() {
    if (this.frame) cancelAnimationFrame(this.frame);
    if (this.beat) clearInterval(this.beat);
    this.phase = "still";
    this.audio?.pause();
    this.audio = null;
    this.voice.close();
  }

  /** Move on by however long has passed. */
  private step() {
    if (this.phase !== "playing" && this.phase !== "waiting") return;
    const now = performance.now();
    const dt = Math.min(1.5, (now - this.stamp) / 1000) * this.rate;
    this.stamp = now;
    if (this.phase === "waiting") {
      if (this.ready < 1) return this.changed(false);
      this.phase = "playing";
      return this.changed(true);
    }
    const said = this.voice.lines[this.line];
    const length = this.times[this.line].end - this.times[this.line].start;
    const last = this.line === this.times.length - 1;
    const before = this.line;
    if (this.off < 0) this.off = Math.min(0, this.off + dt);
    else if (this.off < length) {
      if (said && this.audio) this.speak(said.url, length);
      else if (this.voice.failed) this.off = Math.min(length, this.off + dt);
      else {
        this.phase = "waiting";
        return this.changed(true);
      }
    } else if (!last) {
      this.line++;
      this.off = -this.gap(this.line) + Math.min(dt, 0.1);
    } else {
      this.off += dt;
      if (this.now >= this.scene.end) return this.pause("over");
    }
    this.changed(before !== this.line);
  }

  private speak(url: string, length: number) {
    const a = this.audio!;
    if (this.loaded !== this.line) {
      this.loaded = this.line;
      a.src = url;
      a.playbackRate = this.rate;
      if (this.off > 0) a.currentTime = this.off;
      this.heard = { at: -1, when: 0 };
      a.play().catch((e: Error) => {
        // the browser wants another press before it will make a sound
        if (e.name === "NotAllowedError") this.pause();
      });
      return;
    }
    if (a.ended) return void (this.off = length);
    if (a.paused) return void a.play().catch(() => {});
    // the audio's own clock moves in jumps: carry it on smoothly between them
    if (a.currentTime !== this.heard.at) this.heard = { at: a.currentTime, when: performance.now() };
    const guess = this.heard.at + Math.min(0.25, (performance.now() - this.heard.when) / 1000) * this.rate;
    this.off = Math.min(length - 0.001, Math.abs(guess - this.off) < 0.3 ? Math.max(this.off, guess) : guess);
  }
}
