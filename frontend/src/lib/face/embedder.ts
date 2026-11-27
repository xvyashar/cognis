import type * as OrtWeb from "onnxruntime-web";

import { FACE_CROP_SIZE, FACE_MODEL_DIMENSION } from "./config";

export type FaceEmbedder = {
  session: OrtWeb.InferenceSession;
  inputName: string;
  outputName: string;
  ort: typeof OrtWeb;
};

let ortModule: Promise<typeof OrtWeb> | null = null;

async function loadRuntime(wasm: ArrayBuffer): Promise<typeof OrtWeb> {
  if (!ortModule) {
    ortModule = (async () => {
      const ort = await import("onnxruntime-web/wasm");
      // Single-threaded SIMD: multi-threading needs cross-origin isolation,
      // which would change headers for the whole app for no real gain here.
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.simd = true;
      ort.env.wasm.proxy = false;
      ort.env.wasm.wasmBinary = wasm;
      return ort as unknown as typeof OrtWeb;
    })().catch((error: unknown) => {
      ortModule = null;
      throw error;
    });
  }

  return ortModule;
}

export async function createEmbedder(
  model: ArrayBuffer,
  wasm: ArrayBuffer,
): Promise<FaceEmbedder> {
  const ort = await loadRuntime(wasm);
  const session = await ort.InferenceSession.create(new Uint8Array(model), {
    executionProviders: ["wasm"],
    graphOptimizationLevel: "all",
    // The SFace export declares unused initializers; ORT logs each one at
    // warning level, which would flood the console.
    logSeverityLevel: 3,
  });

  const [inputName] = session.inputNames;
  const [outputName] = session.outputNames;
  if (!inputName || !outputName) throw new Error("Face model has no inputs or outputs.");

  return { session, inputName, outputName, ort };
}

/** Median-face features: 112x112 RGB, NCHW, raw 0-255 values (no /255). */
export async function embedFace(
  embedder: FaceEmbedder,
  crop: HTMLCanvasElement,
): Promise<Float32Array> {
  const context = crop.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas 2D is unavailable in this browser.");

  const { data } = context.getImageData(0, 0, FACE_CROP_SIZE, FACE_CROP_SIZE);
  const plane = FACE_CROP_SIZE * FACE_CROP_SIZE;
  const input = new Float32Array(plane * 3);

  for (let i = 0; i < plane; i++) {
    input[i] = data[i * 4];
    input[plane + i] = data[i * 4 + 1];
    input[plane * 2 + i] = data[i * 4 + 2];
  }

  const tensor = new embedder.ort.Tensor("float32", input, [
    1,
    3,
    FACE_CROP_SIZE,
    FACE_CROP_SIZE,
  ]);
  const result = await embedder.session.run({ [embedder.inputName]: tensor });
  const output = result[embedder.outputName];

  if (!output || !(output.data instanceof Float32Array)) {
    throw new Error("Face model returned no embedding.");
  }
  if (output.data.length !== FACE_MODEL_DIMENSION) {
    throw new Error(`Unexpected embedding size: ${output.data.length}.`);
  }

  return l2Normalize(output.data);
}

function l2Normalize(vector: Float32Array): Float32Array {
  let sum = 0;
  for (const value of vector) sum += value * value;

  const magnitude = Math.sqrt(sum) || 1;
  const normalized = new Float32Array(vector.length);
  for (let i = 0; i < vector.length; i++) normalized[i] = vector[i] / magnitude;
  return normalized;
}
