// The teacher's voice runs in the browser. Serve the two libraries it needs from Bethel itself (public/voice/lib),
// beside the worker that uses them. Runs before dev and build.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const to = path.join(root, "public/voice/lib");
fs.rmSync(to, { recursive: true, force: true });
fs.mkdirSync(to, { recursive: true });
for (const f of ["onnxruntime-web/dist/ort.wasm.min.mjs", "onnxruntime-web/dist/ort-wasm-simd-threaded.mjs", "onnxruntime-web/dist/ort-wasm-simd-threaded.wasm", "phonemizer/dist/phonemizer.js"]) fs.copyFileSync(path.join(root, "node_modules", f), path.join(to, path.basename(f)));
console.log(`Voice libraries copied to ${path.relative(root, to)}`);
