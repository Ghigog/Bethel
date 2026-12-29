/* When each word of a line is said. The voice gives only the sound, so the words are laid along it: the pauses that can
   be heard are matched to the stops in the sentence, and between two pauses each word takes its share by its length. */

const HOP = 0.01; // seconds

/** Roughly how long a word takes to say, in seconds: mostly its vowels, then its other letters. */
export function weight(word: string): number {
  const w = word.toLowerCase().normalize("NFKD").replace(/[^a-z\s-]/g, "");
  if (!w) return 0;
  const beats = (w.replace(/(?<=[a-z]{2}[^aeiouy\s])e(s|d)?(?=$|[\s-])/g, "$1").match(/[aeiouy]+/g) || []).length || 1;
  const rest = w.replace(/[aeiouy\s-]/g, "").length;
  return 0.03 + beats * 0.115 + rest * 0.035;
}

type Gap = { from: number; to: number };

/** The quiet stretches in a voice, the ones at its two ends included, and where the voice itself starts and stops. */
export function gaps(samples: Float32Array, hz: number): { start: number; end: number; gaps: Gap[] } {
  const step = Math.round(hz * HOP);
  const n = Math.floor(samples.length / step);
  const loud = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = i * step; k < (i + 1) * step; k++) sum += samples[k] * samples[k];
    loud[i] = Math.sqrt(sum / step);
  }
  const floor = [...loud].sort((a, b) => a - b)[Math.floor(n * 0.9)] * 0.07;
  let start = 0;
  let end = n;
  while (start < n && loud[start] <= floor) start++;
  while (end > start && loud[end - 1] <= floor) end--;
  const out: Gap[] = [];
  for (let i = start; i < end; i++) {
    if (loud[i] > floor) continue;
    let j = i;
    while (j < end && loud[j] <= floor) j++;
    if (j - i >= 9) out.push({ from: i * HOP, to: j * HOP });
    i = j;
  }
  return { start: start * HOP, end: end * HOP, gaps: out };
}

/** The moment each word starts, in seconds. `stops` is the mark after each word, or "". */
export function wordTimes(words: string[], stops: string[], samples: Float32Array, hz: number): number[] {
  const n = words.length;
  const heard = gaps(samples, hz);
  const before = [0]; // how much there is to say before each word
  words.forEach((w) => before.push(before[before.length - 1] + weight(w)));
  if (!before[n] || heard.end <= heard.start) return words.map((_, i) => (i / Math.max(1, n)) * (samples.length / hz));
  const quiet = [0]; // how much silence there is before each gap
  heard.gaps.forEach((g) => quiet.push(quiet[quiet.length - 1] + g.to - g.from));

  // the places a pause may fall: after a word with a stop. Each may match one gap; both kinds may be left over, at a cost
  const marks = words.flatMap((_, i) => (stops[i] && i < n - 1 && before[i + 1] > 0 && before[i + 1] < before[n] ? [i] : []));
  const missed = [0];
  marks.forEach((i) => missed.push(missed[missed.length - 1] + (/[.!?…;:—]/.test(stops[i]) ? 0.9 : 0.25)));
  const spare = [0];
  heard.gaps.forEach((g) => spare.push(spare[spare.length - 1] + Math.min(1.2, (g.to - g.from) * 2.5)));
  const pace = (heard.end - heard.start - quiet[quiet.length - 1]) / before[n];
  type Node = { cost: number; back: Node | null; word: number; gap: number };
  const from: Node = { cost: 0, back: null, word: -1, gap: -1 };
  const nodes: Node[] = [from];
  const join = (a: Node, word: number, gap: number, m: number, am: number): Node => {
    // the words between two pauses should take about as long as words of their length do
    const say = (before[word + 1] - before[a.word + 1]) * pace;
    const took = (gap < heard.gaps.length ? heard.gaps[gap].from : heard.end) - (a.gap < 0 ? heard.start : heard.gaps[a.gap].to) - (quiet[gap] - quiet[a.gap + 1]);
    const off = took <= 0.02 ? 9 : (took - say) ** 2 / (0.05 + 0.09 * say);
    return { cost: a.cost + off + (missed[m] - missed[am]) + (spare[gap] - spare[a.gap + 1]), back: a, word, gap };
  };
  const mark = new Map<Node, number>([[from, 0]]); // how many marks lie before each node's end
  marks.forEach((word, m) => {
    const fresh: Node[] = [];
    heard.gaps.forEach((_, g) => {
      let best: Node | null = null;
      for (const a of nodes) {
        if (a.gap >= g || a.word >= word) continue;
        const b = join(a, word, g, m, mark.get(a)!);
        if (!best || b.cost < best.cost) best = b;
      }
      if (best) fresh.push(best);
    });
    fresh.forEach((f) => (nodes.push(f), mark.set(f, m + 1)));
  });
  let last: Node | null = null;
  for (const a of nodes) {
    const b = join(a, n - 1, heard.gaps.length, marks.length, mark.get(a)!);
    if (!last || b.cost < last.cost) last = b;
  }

  const at = new Array<number>(n).fill(0);
  for (let b = last!; b.back; b = b.back) {
    const a = b.back;
    const t0 = a.gap < 0 ? heard.start : heard.gaps[a.gap].to;
    const inside = heard.gaps.slice(a.gap + 1, b.gap);
    const t1 = b.gap < heard.gaps.length ? heard.gaps[b.gap].from : heard.end;
    const voiced = t1 - t0 - inside.reduce((s, g) => s + g.to - g.from, 0);
    const all = before[b.word + 1] - before[a.word + 1];
    for (let i = a.word + 1; i <= b.word; i++) {
      let t = t0 + (all ? (before[i] - before[a.word + 1]) / all : 0) * voiced;
      for (const g of inside) if (t >= g.from) t += g.to - g.from;
      at[i] = t;
    }
  }
  return at;
}

/** How loud a voice is, 25 times a second, each a digit from 0 to 9 against its own usual loudness. */
export function loudness(pieces: Float32Array[], hz: number): string {
  const step = Math.round(hz / 25);
  const out: number[] = [];
  let sum = 0;
  let n = 0;
  for (const p of pieces) for (const x of p) {
    sum += x * x;
    if (++n === step) {
      out.push(Math.sqrt(sum / step));
      sum = n = 0;
    }
  }
  const usual = [...out].sort((a, b) => a - b)[Math.floor(out.length * 0.92)] || 1;
  return out.map((x) => Math.min(9, Math.floor((x / usual) * 9))).join("");
}
