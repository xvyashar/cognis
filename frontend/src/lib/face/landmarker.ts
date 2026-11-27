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

export async function createLandmarker(model: ArrayBuffer): Promise<FaceLandmarker> {
  const { FaceLandmarker } = await import("@mediapipe/tasks-vision");

  const create = async (delegate: "GPU" | "CPU") => {
    // tasks-vision hands `globalThis.Module` to the wasm loader as its module
    // config, then clears it once the module is built.
    const scope = globalThis as typeof globalThis & { Module?: unknown };
    scope.Module = MODULE_CONFIG;
    try {
      return await FaceLandmarker.createFromOptions(
        {
          wasmLoaderPath: FACE_FILES.mediapipeLoader,
          wasmBinaryPath: FACE_FILES.mediapipeWasm,
        },
        {
          baseOptions: { modelAssetBuffer: new Uint8Array(model), delegate },
          runningMode: "IMAGE",
          numFaces: 2,
          minFaceDetectionConfidence: 0.5,
        },
      );
    } finally {
      delete scope.Module;
    }
  };

  try {
    return await create("GPU");
  } catch {
    return create("CPU");
  }
}
