// Pocket TTS (Kyutai, CC BY 4.0), run a step at a time: words to tokens, tokens to 80 ms frames of sound, each frame
// made from the ones before it. Nothing here fetches or knows where it runs; worker.mjs gives it its files.

const LATENT = 32;
const WIDTH = 1024;
const LAYERS = 6;
const FRAME = 1920; // samples, at 24,000 a second
const WARMTH = 0.3; // how much one reading may differ from another: Kyutai's own setting for this voice model
const MOST = 50; // tokens in one breath; past this the model starts to skip words
const DECODE = 12; // frames turned into sound at once

/* ---------- words to tokens ---------- */

/** The model's own word pieces: each word is cut the likeliest way. */
export function tokenizer(json) {
  const { vocab, unk_id } = json.model;
  const at = new Map(vocab.map(([piece, score], id) => [piece, { id, score }]));
  const longest = Math.max(...vocab.map(([p]) => [...p].length));
  const worst = Math.min(...vocab.map(([, s]) => s)) - 10;
  const cut = (word) => {
    const c = [...word];
    const best = [{ score: 0, from: -1, ids: [] }];
    for (let i = 1; i <= c.length; i++) {
      best[i] = { score: -Infinity };
      for (let j = Math.max(0, i - longest); j < i; j++) {
        const hit = at.get(c.slice(j, i).join(""));
        if (!hit && i - j > 1) continue;
        const score = best[j].score + (hit ? hit.score : worst);
        if (score > best[i].score) {
          const ids = hit ? [hit.id] : [...new TextEncoder().encode(c[j])].map((b) => at.get(`<0x${b.toString(16).toUpperCase().padStart(2, "0")}>`)?.id ?? unk_id);
          best[i] = { score, from: j, ids };
        }
      }
    }
    const out = [];
    for (let i = c.length; i > 0; i = best[i].from) out.unshift(...best[i].ids);
    return out;
  };
  return (text) => text.trim().split(/\s+/).filter(Boolean).flatMap((w) => cut("▁" + w));
}

/** A line in breaths short enough for the model: whole sentences where they fit, else cut at a comma, else anywhere. */
export function breaths(words, count) {
  const size = (from, to) => count(words.slice(from, to).join(" "));
  const out = [];
  const split = (from, to, ends) => {
    let start = from;
    for (let i = from; i < to; i++) {
      if (i < to - 1 && ends[0] && !ends[0].test(words[i])) continue;
      if (size(start, i + 1) > MOST && ends.length > 1) split(start, i + 1, ends.slice(1));
      else {
        const last = out[out.length - 1];
        if (last && size(last.from, i + 1) <= MOST) last.to = i + 1;
        else out.push({ from: start, to: i + 1 });
      }
      start = i + 1;
    }
  };
  split(0, words.length, [/[.!?…]["'”’)]*$/, /[,;:—–]["'”’)]*$/, null]);
  return out;
}

/* ---------- a voice ---------- */

/** What the model remembers of a voice, from a .safetensors file: the state of each layer after hearing it speak. */
export function readVoice(buffer) {
  const n = Number(new DataView(buffer).getBigUint64(0, true));
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, n)));
  const layers = [];
  for (let i = 0; i < LAYERS; i++) {
    const { shape, data_offsets: [a, b] } = head[`transformer.layers.${i}.self_attn/cache`];
    layers.push({ frames: shape[2], data: new Float32Array(buffer.slice(8 + n + a, 8 + n + b)) });
  }
  return layers;
}

/* ---------- speech ---------- */

const DECODER = "b1 f512,6 b1 f64,2 f256,6 b1 f256,2 b1 f128,0 f128,5 b1 f128,2 b1 f64,0 f64,4 b1 f64,2 b1 f32,0 k i i k i i b1 f512,16 b1 f1,6 b1 f64,2 b1 f32,0 b1 f512,2 b1 f64,4 b1 f128,2 b1 f64,0 b1 f128,5 b1 f256,2 b1 f128,0 b1 f256,6 k i i k i i f512,16".split(" ");

/** @param ort onnxruntime @param nets { main, flow, decoder, text }: the four sessions
 *  @param fixed the model's memory has this many places, no more and no fewer; 0 where it grows with what is said */
export function speaker(ort, nets, encode, fixed = 0) {
  const f32 = (data, dims) => new ort.Tensor("float32", data, dims);
  const none = f32(new Float32Array(0), [1, 0, LATENT]);
  const quiet = f32(new Float32Array(0), [1, 0, WIDTH]);
  const [s, t] = [f32(new Float32Array([0]), [1, 1]), f32(new Float32Array([1]), [1, 1])];

  const remembered = (voice, room) => {
    const state = {};
    voice.forEach(({ frames, data }, i) => {
      const size = 16 * 64;
      const all = new Float32Array(2 * room * size).fill(NaN);
      for (const half of [0, 1]) all.set(data.subarray(half * frames * size, (half + 1) * frames * size), half * room * size);
      state[`state_${i * 3}`] = f32(all, [2, 1, room, 16, 64]);
      state[`state_${i * 3 + 1}`] = f32(new Float32Array(0), [0]);
      state[`state_${i * 3 + 2}`] = new ort.Tensor("int64", BigInt64Array.of(BigInt(frames)), [1]);
    });
    return state;
  };
  const silent = () => {
    const state = {};
    DECODER.forEach((d, i) => {
      const dims = d.slice(1).split(",").map(Number);
      state[`state_${i}`] =
        d === "k" ? f32(new Float32Array(2 * 8 * 1000 * 64), [2, 1, 8, 1000, 64])
        : d === "i" ? new ort.Tensor("int64", BigInt64Array.of(0n), [1])
        : d === "b1" ? new ort.Tensor("bool", Uint8Array.of(1), [1])
        : f32(new Float32Array(dims[0] * dims[1]), [1, ...dims]);
    });
    return state;
  };
  const step = async (net, feeds, state) => {
    const r = await net.run({ ...feeds, ...state });
    for (const k of Object.keys(state)) state[k] = r[`out_${k}`];
    return r;
  };

  /** One breath, as samples. chance() gives a number from 0 to 1. */
  return async function say(text, voice, chance) {
    const ids = encode(text);
    const most = Math.ceil((ids.length / 3 + 2) * 12.5);
    const state = remembered(voice, fixed || voice[0].frames + ids.length + most + 2);
    const { embeddings } = await nets.text.run({ token_ids: new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]) });
    await step(nets.main, { sequence: none, text_embeddings: embeddings }, state);

    const spread = Math.sqrt(WARMTH);
    const after = text.split(" ").length <= 4 ? 5 : 3;
    const frames = [];
    let last = f32(new Float32Array(LATENT).fill(NaN), [1, 1, LATENT]);
    let end = Infinity;
    for (let n = 0; n < most; n++) {
      const r = await step(nets.main, { sequence: last, text_embeddings: quiet }, state);
      if (end === Infinity && n >= 3 && r.eos_logit.data[0] > -4) end = n + after;
      if (n >= end) break;
      const x = Float32Array.from({ length: LATENT }, () => spread * Math.sqrt(-2 * Math.log(1 - chance())) * Math.cos(2 * Math.PI * chance()));
      const { flow_dir } = await nets.flow.run({ c: r.conditioning, s, t, x: f32(x, [1, LATENT]) });
      const next = x.map((v, i) => v + flow_dir.data[i]);
      frames.push(next);
      last = f32(next, [1, 1, LATENT]);
    }

    const samples = new Float32Array(frames.length * FRAME);
    const ear = silent();
    for (let i = 0; i < frames.length; i += DECODE) {
      const some = frames.slice(i, i + DECODE);
      const all = new Float32Array(some.length * LATENT);
      some.forEach((f, k) => all.set(f, k * LATENT));
      const r = await step(nets.decoder, { latent: f32(all, [1, some.length, LATENT]) }, ear);
      samples.set(r.audio_frame.data, i * FRAME);
    }
    return { samples, whole: end !== Infinity };
  };
}

/** The same numbers every time for the same line, so a line made twice sounds the same. */
export function dice(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
