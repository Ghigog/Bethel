// The teacher's voice, made on the student's own computer: eSpeak (words to sounds) and Kokoro (sounds to speech),
// away from the page so the drawing never stutters. The two libraries are copied to lib/ by scripts/copy-voice.mjs.
// Kokoro itself (92 MB, Apache 2.0) comes once from Hugging Face, is checked, and stays in the browser's own store.
import * as ort from "./lib/ort.wasm.min.mjs";
import { phonemize } from "./lib/phonemizer.js";

const FROM = "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped/resolve/dd4401a9add81ac692d20e240d22ec9dda82cc29/";
const FILES = {
  "onnx/model_quantized.onnx": { size: 92361055, sha256: "c0c02b3299fd97c34ea92a98e6d41eaa1a739c8f77bf685aac34bd7b34c1132c" },
  "voices/af_heart.bin": { size: 522240, sha256: "d583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b" },
};
const STORE = "bethel-voice-model";

ort.env.wasm.wasmPaths = new URL("./lib/", import.meta.url).href;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;

const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

async function get(name) {
  const { size, sha256 } = FILES[name];
  const url = FROM + name;
  const store = self.caches ? await caches.open(STORE).catch(() => null) : null;
  const kept = await store?.match(url);
  if (kept) {
    const b = await kept.arrayBuffer();
    if (b.byteLength === size) return b;
  }
  const r = await fetch(url, { referrerPolicy: "no-referrer", credentials: "omit" });
  if (!r.ok || !r.body) throw new Error(`The voice could not be fetched (${r.status}).`);
  const out = new Uint8Array(size);
  let n = 0;
  for (const reader = r.body.getReader(); ; ) {
    const { value, done } = await reader.read();
    if (done) break;
    if (n + value.length > size) throw new Error("The voice that came is not the one expected.");
    out.set(value, n);
    n += value.length;
    if (size > 1e6) postMessage({ type: "fetching", part: n / size });
  }
  // (crypto.subtle is only there over https; without it the size alone is checked)
  if (n !== size || (self.crypto?.subtle && hex(await crypto.subtle.digest("SHA-256", out)) !== sha256)) throw new Error("The voice that came is not the one expected.");
  await store?.put(url, new Response(out)).catch(() => {}); // no room: it is fetched again next time
  return out.buffer;
}

let session = null;
const ready = () =>
  (session ??= (async () => {
    const [model, voice] = await Promise.all([get("onnx/model_quantized.onnx"), get("voices/af_heart.bin")]);
    return { kokoro: await ort.InferenceSession.create(model, { executionProviders: ["wasm"] }), voice: new Float32Array(voice) };
  })());

const jobs = {
  ready: async () => void (await ready()),
  /** words to sounds, each text on its own */
  sounds: async ({ texts }) => {
    const out = [];
    for (const t of texts) out.push(t ? (await phonemize(t, "en-us")).join(" ") : "");
    return out;
  },
  /** sounds to speech: 24,000 samples a second, and how long each sound took */
  speak: async ({ ids }) => {
    const { kokoro, voice } = await ready();
    const all = [0, ...ids, 0];
    const n = Math.min(509, ids.length);
    const r = await kokoro.run({
      input_ids: new ort.Tensor("int64", BigInt64Array.from(all, BigInt), [1, all.length]),
      style: new ort.Tensor("float32", voice.slice(n * 256, (n + 1) * 256), [1, 256]),
      speed: new ort.Tensor("float32", [1], [1]),
    });
    return { samples: new Float32Array(r.waveform.data), durations: Array.from(r.durations.data, Number) };
  },
};

let turn = Promise.resolve();
onmessage = ({ data }) => {
  turn = turn.then(async () => {
    try {
      const value = await jobs[data.job](data);
      postMessage({ type: "done", n: data.n, value }, value?.samples ? [value.samples.buffer] : []);
    } catch (e) {
      postMessage({ type: "failed", n: data.n, message: String(e?.message || e) });
    }
  });
};
