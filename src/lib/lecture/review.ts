import { clockOf, compile, type Item, type Pt, type Scene, shapeOf, textWidth, valuesAt } from "./draw";
import { cueOf, EDGE, exprsOf, type Lecture, PAGE_H, PAGE_W, parseOp, parseValues, same, tokens } from "./lecture";

/* Reading a lecture over before it is given. Claude draws without seeing the board, so what can be checked is checked
   here: every sentence is the lesson's own, every command can be carried out, nothing runs off a slide, no words lie
   over other words, and the pen keeps up with the voice. What is found goes back to Claude once, to be put right. */

export const LENGTH = { min: 260, max: 1000 }; // words said: about two to seven minutes
const LATE = 3.5; // seconds the pen may fall behind the voice

type Sections = { title: string; text: string }[];

/** What is wrong with a lecture, in words Claude can act on; and the lecture with whatever cannot be used taken out. */
export function review(l: Lecture, sections: Sections): { faults: string[]; kept: Lecture; /** whether what is left can be given */ sound: boolean } {
  const faults: string[] = [];
  const kept: Lecture = { ...l, values: [], lines: [] };
  for (const v of l.values) {
    try {
      parseValues([...kept.values, v]);
      kept.values.push(v);
    } catch (e) {
      faults.push(`Values: ${(e as Error).message}.`);
    }
  }
  const base = parseValues(kept.values);
  const texts = sections.map((s) => same(s.text));
  const heard = sections.map(() => 0);
  let place = [0, 0]; // the lecture follows the lesson's order
  l.lines.forEach((x, i) => {
    const where = `Line ${i + 1}`;
    const want = same(x.text);
    const s = texts.findIndex((t) => t.includes(want));
    if (s < 0) return void faults.push(`${where} is not in the lesson word for word: "${x.text.slice(0, 90)}". Copy whole sentences exactly.`);
    const at = texts[s].indexOf(want);
    if ((at > 0 && !/[.!?:;"')\]]\s*$/.test(texts[s].slice(0, at))) || !/[.!?:;"')\]]$/.test(want)) faults.push(`${where} starts or stops part way through a sentence: "${x.text.slice(0, 60)}…".`);
    if (s < place[0] || (s === place[0] && at < place[1])) faults.push(`${where} comes earlier in the lesson than the line before it. Keep the lesson's order.`);
    place = [s, at];
    const words = tokens(x.text).length;
    heard[s] += words;
    if (x.text.length > 420) faults.push(`${where} is very long. Split it at a full stop.`);
    const draw = x.draw.filter((d, n) => {
      const what = `${where}, drawing ${n + 1} (${d.do.slice(0, 70)})`;
      try {
        const op = parseOp(d.do);
        if (cueOf(x.text, d.on) === null) faults.push(`${what}: "${d.on}" is not said in this line.`);
        const names = op.kind === "set" ? [op.name, ...op.to.uses] : op.kind === "look" || op.kind === "rub" ? [] : exprsOf(op).flatMap((e) => e.uses).filter((u) => u !== op.runs?.name);
        const unknown = names.find((u) => !base.some((b) => b.name === u));
        if (unknown) throw new Error(`${unknown} is not among the values`);
        if (op.kind === "set" && base.find((b) => b.name === op.name)!.expr.uses.length) throw new Error(`${op.name} is worked out from other values, so it cannot be set; set one of those`);
        if (op.kind === "look" && op.slides.some((n) => n > l.slides.length)) throw new Error("there is no such slide");
        return true;
      } catch (e) {
        faults.push(`${what}: ${(e as Error).message}.`);
        return false;
      }
    });
    kept.lines.push({ ...x, draw });
  });

  const words = heard.reduce((a, b) => a + b, 0);
  // a short lesson has a short lecture
  const least = Math.min(LENGTH.min, Math.round(0.6 * sections.reduce((n, s) => n + tokens(s.text).length, 0)));
  if (words < least) faults.push(`The lecture says only ${words} words. Say more of the lesson: ${least < LENGTH.min ? `at least ${least}` : "between 400 and 700"}.`);
  if (words > LENGTH.max) faults.push(`The lecture says ${words} words, which is too long. Say between 400 and 700.`);
  sections.forEach((s, i) => {
    if (heard[i] < Math.min(80, tokens(s.text).length * 0.3)) faults.push(`The lecture hardly touches "${s.title}" (${heard[i]} words of it). It covers both sections.`);
  });
  l.slides.forEach((title, i) => {
    if (textWidth(title, 44) > PAGE_W - 90) faults.push(`The title of slide ${i + 1} is too long for the slide. Use about 30 letters.`);
    if (!kept.lines.some((x) => x.slide === i + 1)) faults.push(`Slide ${i + 1} is never used.`);
  });
  if (kept.lines.length) faults.push(...onTheBoard(kept));
  return { faults, kept, sound: kept.lines.length >= 4 && words >= 120 && kept.lines.some((x) => x.draw.length > 0) };
}

type Box = { l: number; t: number; r: number; b: number };
const name = (it: Item) => (it.op.kind === "write" ? `the words "${it.op.text}"` : `the ${it.op.kind}`);

/** The moments at which a drawing is looked at: when it is finished, and whenever something has moved. */
const moments = (s: Scene, it: Item) => [it.t1, ...(it.fixed ? [] : s.sets.filter((m) => m.t1 > it.t1 && m.t1 < it.gone).flatMap((m) => [(m.t0 + m.t1) / 2, m.t1]))].slice(0, 30);

function onTheBoard(l: Lecture): string[] {
  const s = compile(l, clockOf(l, l.lines.map(() => null)));
  const out: string[] = [];
  const drawn = s.items.map((it) => ({
    it,
    at: moments(s, it).map((t) => {
      const q = it.fixed || shapeOf(it.op, valuesAt(s, t), 0);
      const pts: Pt[] = it.op.kind === "write" ? [] : [...q.strokes.flat(), ...(q.fill || []), ...(q.sun ? ([[q.sun.at[0] - q.sun.r * 1.8, q.sun.at[1] - q.sun.r * 1.8], [q.sun.at[0] + q.sun.r * 1.8, q.sun.at[1] + q.sun.r * 1.8]] as Pt[]) : [])];
      let box: Box | null = null;
      if (it.op.kind === "write") {
        const [x, y] = [it.op.points[0][0].at(valuesAt(s, t)), it.op.points[0][1].at(valuesAt(s, t))];
        const left = x - (it.op.align === "center" ? q.width / 2 : it.op.align === "right" ? q.width : 0);
        box = { l: left, t: y - q.size * 0.72, r: left + q.width, b: y + q.size * 0.2 };
      } else if (pts.length) box = { l: Math.min(...pts.map((p) => p[0])), t: Math.min(...pts.map((p) => p[1])), r: Math.max(...pts.map((p) => p[0])), b: Math.max(...pts.map((p) => p[1])) };
      return { t, q, box };
    }),
  }));
  const place = (it: Item) => `Line ${it.line + 1}, slide ${it.slide}`;
  const r = Math.round;
  for (const { it, at } of drawn) {
    if (at.some((a) => !a.box || ![a.box.l, a.box.t, a.box.r, a.box.b].every(Number.isFinite))) {
      out.push(`${place(it)}: ${name(it)} cannot be worked out (a sum in it has no answer).`);
      continue;
    }
    const off = at.find(({ box: b }) => b!.l < EDGE || b!.t < EDGE || b!.r > PAGE_W - EDGE || b!.b > PAGE_H - EDGE);
    if (off) out.push(`${place(it)}: ${name(it)} runs off the slide: it reaches from ${r(off.box!.l)},${r(off.box!.t)} to ${r(off.box!.r)},${r(off.box!.b)}, and a slide is ${PAGE_W} by ${PAGE_H}.`);
    if (it.op.kind === "write" && at[0].q.size < 22) out.push(`${place(it)}: ${name(it)} is too small to read. Use 26 or more.`);
    if (it.late > LATE) out.push(`${place(it)}: the pen reaches ${name(it)} ${r(it.late)} seconds after its word. Draw less in this line, or start it sooner.`);
  }
  // words over words, and lines through words
  const writes = drawn.filter((d) => d.it.op.kind === "write" && d.at.every((a) => a.box));
  writes.forEach((a, i) => {
    for (const b of drawn) {
      if (a === b || a.it.slide !== b.it.slide || a.it.gone <= b.it.t1 || b.it.gone <= a.it.t1) continue;
      const w = b.it.op.kind === "write";
      if (w && writes.indexOf(b) < i) continue;
      if (!w && (b.it.op.wide || b.it.op.kind === "fill" || b.it.op.kind === "dot")) continue;
      const hit = moments(s, a.it).concat(moments(s, b.it)).some((t) => {
        if (t < Math.max(a.it.t0, b.it.t0)) return false;
        const near = (d: typeof a) => d.at.reduce((x, y) => (Math.abs(y.t - t) < Math.abs(x.t - t) ? y : x));
        const [p, q] = [near(a), near(b)];
        const [x, y] = [p.box!, q.box];
        if (!y) return false;
        const over = Math.min(x.r, y.r) - Math.max(x.l, y.l);
        const up = Math.min(x.b, y.b) - Math.max(x.t, y.t);
        // (a level line has no height of its own)
        if (over < (w ? 6 : 0) || up < (w ? 6 : 0)) return false;
        if (w || b.it.op.kind === "sun") return true;
        // how much of the line lies well inside the words
        let inside = 0;
        for (const st of q.q.strokes)
          for (let n = 1; n < st.length; n++) {
            const steps = Math.max(1, Math.ceil(Math.hypot(st[n][0] - st[n - 1][0], st[n][1] - st[n - 1][1]) / 4));
            for (let k = 0; k < steps; k++) {
              const [px, py] = [st[n - 1][0] + ((st[n][0] - st[n - 1][0]) * k) / steps, st[n - 1][1] + ((st[n][1] - st[n - 1][1]) * k) / steps];
              if (px > x.l + 4 && px < x.r - 4 && py > x.t + 5 && py < x.b - 5) inside += 4;
            }
          }
        return inside > 14;
      });
      if (hit) {
        const x = a.at[0].box!;
        out.push(`Slide ${a.it.slide}: ${name(b.it)} (line ${b.it.line + 1}) lies over ${name(a.it)} (line ${a.it.line + 1}), which take up ${r(x.l)},${r(x.t)} to ${r(x.r)},${r(x.b)}.`);
      }
    }
  });
  return out.slice(0, 40);
}
