"use client";
/* Modern chimes, synthesised with Web Audio. On by default; the speaker button turns them off. */

let ac: AudioContext | null = null;
let master: GainNode | null = null;

export function soundOn(): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem("gu.sound") !== "off";
}

export function setSound(on: boolean) {
  localStorage.setItem("gu.sound", on ? "on" : "off");
  if (on) audio();
}

function audio(): AudioContext | null {
  if (!ac) {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ac = new C();
    master = ac.createGain();
    master.gain.value = 0.5;
    master.connect(ac.destination);
  }
  if (ac.state === "suspended") ac.resume().catch(() => {});
  return ac;
}

function tone(f: number, t0: number, dur: number, o: { type?: OscillatorType; vol?: number; to?: number; att?: number } = {}) {
  const a = audio();
  if (!a || !master) return;
  const osc = a.createOscillator();
  const g = a.createGain();
  const t = a.currentTime + t0;
  osc.type = o.type || "sine";
  osc.frequency.setValueAtTime(f, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(o.vol ?? 0.3, t + (o.att ?? 0.005));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g);
  g.connect(master);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noise(t0: number, dur: number, o: { vol?: number; freq?: number; q?: number; type?: BiquadFilterType; to?: number } = {}) {
  const a = audio();
  if (!a || !master) return;
  const n = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate);
  const d = n.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = a.createBufferSource();
  const f = a.createBiquadFilter();
  const g = a.createGain();
  const t = a.currentTime + t0;
  s.buffer = n;
  f.type = o.type || "lowpass";
  f.frequency.setValueAtTime(o.freq ?? 1200, t);
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
  f.Q.value = o.q ?? 1;
  g.gain.setValueAtTime(o.vol ?? 0.3, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f);
  f.connect(g);
  g.connect(master);
  s.start(t);
}

const bell = (f: number, t: number, v = 0.18) => {
  tone(f, t, 0.9, { vol: v });
  tone(f * 2.01, t, 0.5, { vol: v * 0.35 });
  tone(f * 3, t, 0.25, { vol: v * 0.12 });
};

// a soft piano key: quick strike, a few slightly stretched partials, the high ones dying first
const piano = (f: number, v = 0.12) => {
  tone(f, 0, 1.4, { vol: v, type: "triangle", att: 0.004 });
  tone(f * 2.003, 0, 0.7, { vol: v * 0.35, att: 0.003 });
  tone(f * 3.01, 0, 0.35, { vol: v * 0.12, att: 0.002 });
  tone(f * 4.02, 0, 0.18, { vol: v * 0.05, att: 0.002 });
};
// C major, from middle C up: any run of steps sounds pleasant
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const keyHz = (i: number) => 261.63 * Math.pow(2, (MAJOR[i % 7] + 12 * Math.floor(i / 7)) / 12);

const S = {
  key: (i = 0) => piano(keyHz(Math.max(0, Math.min(i, 27)))),
  tap: () => tone(1320, 0, 0.07, { vol: 0.18, to: 900 }),
  pop: () => tone(600, 0, 0.09, { vol: 0.25, to: 1400, type: "triangle" }),
  stamp: () => { noise(0, 0.12, { vol: 0.5, freq: 900 }); tone(110, 0, 0.18, { vol: 0.5, to: 60 }); },
  correct: () => { bell(1047, 0, 0.16); bell(1568, 0.09, 0.16); },
  notyet: () => { tone(523, 0, 0.25, { vol: 0.14, type: "triangle" }); tone(392, 0.16, 0.4, { vol: 0.12, type: "triangle" }); },
  tick: (i = 0) => tone(1800 + i * 120, 0, 0.03, { vol: 0.12, type: "square" }),
  whoosh: () => noise(0, 0.28, { vol: 0.18, freq: 400, to: 3000, type: "bandpass", q: 0.8 }),
  desk: () => { bell(2093, 0, 0.22); bell(2637, 0, 0.08); },
  fanfare: () => { [523, 659, 784, 1047].forEach((f, i) => bell(f, i * 0.09, 0.15)); bell(1319, 0.42, 0.12); },
  seal: () => { bell(784, 0, 0.12); bell(1175, 0.08, 0.12); bell(1568, 0.16, 0.12); },
  draw: () => noise(0, 1.3, { vol: 0.05, freq: 2500, type: "highpass" }),
  grow: () => { tone(523, 0, 0.15, { vol: 0.12, type: "triangle" }); tone(784, 0.08, 0.2, { vol: 0.12, type: "triangle" }); },
};

export type SoundName = keyof typeof S;

export function play(name: SoundName, arg?: number) {
  if (!soundOn()) return;
  try {
    (S[name] as (a?: number) => void)(arg);
  } catch {
    /* audio is a nicety */
  }
}
