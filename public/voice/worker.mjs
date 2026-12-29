// The professor's voice, made on the student's own computer, away from the page so the drawing never stutters. The
// library that runs it is copied to lib/ by scripts/copy-voice.mjs. Pocket TTS itself (125 MB, by Kyutai, CC BY 4.0) comes once
// from Hugging Face, and each voice (4 to 8 MB) the first time it speaks; all are checked, and stay in the browser's own store.
import * as ort from "./lib/ort.wasm.min.mjs";
import { breaths, dice, readVoice, speaker, tokenizer } from "./pocket.mjs";
import { VOICES } from "./voices.mjs";

const HUB = "https://huggingface.co/";
const NETS = `${HUB}rxdtech/pocket-tts-onnx/resolve/b473c0a1cefab01ec8239121f650a24a1f0a2d74/onnx/english_2026-10/`;
const KYUTAI = `${HUB}kyutai/pocket-tts-without-voice-cloning/resolve/`;
const FILES = {
  main: { url: `${NETS}flow_lm_main_int8_expanding.onnx`, size: 76341499, sha256: "5f82e65e43373e41a3cc2a5501022858a24fefe5972031cfce747fe538840744" },
  flow: { url: `${NETS}flow_lm_flow_int8.onnx`, size: 9962530, sha256: "3dd781ee5abee9e195320bf0106bebd6372a852b3b36352524ee78b40554635d" },
  decoder: { url: `${NETS}mimi_decoder_int8.onnx`, size: 22684077, sha256: "3630450a3297a101792a6ac66619ebc70ab916b265e6220c2afaef8b1673f925" },
  text: { url: `${NETS}text_conditioner_int8.onnx`, size: 16388384, sha256: "a4625e5c27f5615884159a55870d8ba7de25dc330c7d2406b889598b93fefb90" },
  words: { url: `${KYUTAI}00eac05ed3d16bdc3f6b5d598874019c34a89214/languages/english/tokenizer.json`, size: 245020, sha256: "f498428e1eafee50492f7be13dc9bfafcfc12e508cd0eb1b01c92ecd5d8c6687" },
};
const voiceFile = (name) => {
  const v = Object.hasOwn(VOICES, name) && VOICES[name];
  if (!v) throw new Error("There is no such voice.");
  return { url: `${KYUTAI}a7056f505a4a8ca72d8b5fb1440071d6f1a35739/languages/english/embeddings/${name}.safetensors`, ...v };
};
const STORE = "bethel-voice-model";

ort.env.wasm.wasmPaths = new URL("./lib/", import.meta.url).href;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;

const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const open = async () => (self.caches ? await caches.open(STORE).catch(() => null) : null);

// how much is being fetched and how much has come, over all the files under way
const load = { all: 0, come: 0 };
const come = (n) => {
  load.come += n;
  postMessage({ type: "fetching", part: load.come / load.all });
};

async function get({ url, size, sha256 }) {
  const store = await open();
  const kept = await store?.match(url);
  if (kept) {
    const b = await kept.arrayBuffer();
    if (b.byteLength === size) return b;
  }
  load.all += size;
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
    come(value.length);
  }
  // (crypto.subtle is only there over https; without it the size alone is checked)
  if (n !== size || (self.crypto?.subtle && hex(await crypto.subtle.digest("SHA-256", out)) !== sha256)) throw new Error("The voice that came is not the one expected.");
  await store?.put(url, new Response(out)).catch(() => {}); // no room: it is fetched again next time
  return out.buffer;
}

/** The voice Bethel used before took 92 MB: give the room back. */
async function tidy() {
  const store = await open();
  for (const r of (await store?.keys()) || []) if (!r.url.startsWith(NETS) && !r.url.startsWith(KYUTAI)) await store.delete(r);
}

let engine = null;
const ready = () =>
  (engine ??= (async () => {
    void tidy().catch(() => {});
    const [main, flow, decoder, text, words] = await Promise.all(["main", "flow", "decoder", "text", "words"].map((f) => get(FILES[f])));
    const encode = tokenizer(JSON.parse(new TextDecoder().decode(words)));
    const nets = {};
    for (const [name, file] of Object.entries({ main, flow, decoder, text })) nets[name] = await ort.InferenceSession.create(file, { executionProviders: ["wasm"] });
    return { encode, say: speaker(ort, nets, encode) };
  })());
let known = { name: "", voice: null };
const remember = async (name) => {
  if (known.name !== name) known = { name, voice: readVoice(await get(voiceFile(name))) };
  return known.voice;
};

const seedOf = (text) => [...text].reduce((a, c) => (Math.imul(a, 31) + c.codePointAt(0)) >>> 0, 7);

const jobs = {
  ready: async ({ voice }) => void (await Promise.all([ready(), remember(voice)])),
  /** words, each with its stop, to speech: a piece for each breath, 24,000 samples a second */
  speak: async ({ words, voice }) => {
    const { encode, say } = await ready();
    const who = await remember(voice);
    const out = [];
    for (const b of breaths(words, (t) => encode(t).length)) {
      let text = words.slice(b.from, b.to).join(" ").replace(/[,;:]$/, ".");
      text = text[0].toUpperCase() + text.slice(1) + (/[.!?…]$/.test(text) ? "" : ".");
      // now and then a reading runs on without an end: another throw of the dice puts it right
      let r = null;
      for (let n = 0; n < 3 && !r?.whole; n++) r = await say(text, who, dice(seedOf(text) + n));
      out.push({ ...b, samples: r.samples });
    }
    return out;
  },
};

let turn = Promise.resolve();
onmessage = ({ data }) => {
  turn = turn.then(async () => {
    try {
      const value = await jobs[data.job](data);
      postMessage({ type: "done", n: data.n, value }, Array.isArray(value) ? value.map((p) => p.samples.buffer) : []);
    } catch (e) {
      if (data.job === "ready") engine = null;
      postMessage({ type: "failed", n: data.n, message: String(e?.message || e) });
    }
  });
};
