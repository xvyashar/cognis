import type { FaceLandmarker } from "@mediapipe/tasks-vision";

import { FACE_FILES } from "./config";

/**
 * TFLite writes informational lines ("INFO: Created TensorFlow Lite XNNPACK
 * delegate for CPU.") to the wasm module's stderr, and the loader defaults
 * `printErr` to console.error, which the dev overlay reports as an app error.
 */
const MODULE_CONFIG = {
  printErr(message: string) {
    if (/^\s*INFO:/i.test(message)) {
      console.debug(`[mediapipe] ${message}`);
      return;
    }
    console.warn(`[mediapipe] ${message}`);
  },
};

const LOADER = {
  wasmLoaderPath: FACE_FILES.mediapipeLoader,
  wasmBinaryPath: FACE_FILES.mediapipeWasm,
};

/** tasks-vision hands `globalThis.Module` to the wasm loader, then clears it. */
async function withModuleConfig<T>(create: () => Promise<T>): Promise<T> {
  const scope = globalThis as typeof globalThis & { Module?: unknown };
  scope.Module = MODULE_CONFIG;
  try {
    return await create();
  } finally {
    delete scope.Module;
  }
}

async function createTask<T>(
  build: (delegate: "GPU" | "CPU") => Promise<T>,
): Promise<T> {
  try {
    return await withModuleConfig(() => build("GPU"));
  } catch {
    return withModuleConfig(() => build("CPU"));
  }
}

/**
 * 478 landmarks of one frame. `VIDEO` tracks landmarks between frames and is
 * used for the live preview; `IMAGE` re-detects from scratch for enrollment.
 */
export async function createLandmarker(
  model: ArrayBuffer,
  runningMode: "IMAGE" | "VIDEO" = "IMAGE",
): Promise<FaceLandmarker> {
  const { FaceLandmarker } = await import("@mediapipe/tasks-vision");

  return createTask((delegate) =>
    FaceLandmarker.createFromOptions(LOADER, {
      baseOptions: { modelAssetBuffer: new Uint8Array(model), delegate },
      runningMode,
      numFaces: 2,
      minFaceDetectionConfidence: 0.5,
    }),
  );
}
