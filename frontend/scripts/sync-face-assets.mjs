import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const publicDir = path.join(root, "public");

const MEDIAPIPE_WASM_DIR = path.join(
  root,
  "node_modules",
  "@mediapipe",
  "tasks-vision",
  "wasm",
);
const ORT_DIST_DIR = path.join(root, "node_modules", "onnxruntime-web", "dist");

const wasmFiles = [
  { from: path.join(MEDIAPIPE_WASM_DIR, "vision_wasm_internal.js"), to: "mediapipe/wasm/vision_wasm_internal.js" },
  { from: path.join(MEDIAPIPE_WASM_DIR, "vision_wasm_internal.wasm"), to: "mediapipe/wasm/vision_wasm_internal.wasm" },
  { from: path.join(ORT_DIST_DIR, "ort-wasm-simd-threaded.wasm"), to: "ort/ort-wasm-simd-threaded.wasm" },
  { from: path.join(ORT_DIST_DIR, "ort-wasm-simd-threaded.mjs"), to: "ort/ort-wasm-simd-threaded.mjs" },
];

const models = [
  {
    name: "face_landmarker.task",
    url: "https://huggingface.co/litert-community/MediaPipe-FaceLandmarker/resolve/main/face_landmarker.task",
    sha256: "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff",
  },
  {
    // The block-quantized variant lists its weights as graph inputs, which
    // ONNX Runtime refuses to run without feeding all 30 of them.
    name: "face_recognition_sface_2021dec_int8.onnx",
    url: "https://huggingface.co/opencv/face_recognition_sface/resolve/main/face_recognition_sface_2021dec_int8.onnx",
    sha256: "2b0e941e6f16cc048c20aee0c8e31f569118f65d702914540f7bfdc14048d78a",
  },
];

async function sha256(file) {
  return createHash("sha256").update(await readFile(file)).digest("hex");
}

async function stageWasm() {
  for (const file of wasmFiles) {
    const target = path.join(publicDir, file.to);
    if (!existsSync(file.from)) {
      throw new Error(
        `Missing ${path.relative(root, file.from)}. Run npm install first.`,
      );
    }
    if (existsSync(target)) continue;

    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(file.from, target);
    console.log(`copied  ${file.to}`);
  }
}

async function stageModels() {
  for (const model of models) {
    const target = path.join(publicDir, "models", model.name);
    if (existsSync(target) && (await sha256(target)) === model.sha256) continue;

    console.log(`fetching ${model.name}…`);
    const response = await fetch(model.url);
    if (!response.ok) {
      throw new Error(`Could not download ${model.name}: HTTP ${response.status}`);
    }

    const bytes = Buffer.from(await response.arrayBuffer());
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (digest !== model.sha256) {
      throw new Error(
        `Checksum mismatch for ${model.name}: expected ${model.sha256}, got ${digest}`,
      );
    }

    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, bytes);
    console.log(`saved   models/${model.name}`);
  }
}

await stageWasm();
await stageModels();
