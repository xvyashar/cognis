import type { FaceLandmarker } from "@mediapipe/tasks-vision";

import { loadFaceAssets, requireBuffer } from "../assets";
import type { FaceCanvas } from "../canvas";
import { FACE_FILES } from "../config";
import { createEmbedder, embedFace, type FaceEmbedder } from "../embedder";
import { runEnrollment } from "../pipeline";
import { createLandmarker } from "../tasks";
import type { WorkerRequest, WorkerResponse } from "./protocol";

// Avoids pulling the whole webworker lib into the app's tsconfig.
type WorkerScope = {
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void;
  addEventListener(
    type: "message",
    listener: (event: MessageEvent<WorkerRequest>) => void,
  ): void;
};

const scope = self as unknown as WorkerScope;

let landmarker: FaceLandmarker | null = null;
let embedder: FaceEmbedder | null = null;

/** Enrollment only: the live preview runs on the page, where the GPU works. */
async function init(): Promise<void> {
  try {
    const files = await loadFaceAssets((progress) =>
      scope.postMessage({ type: "progress", progress }),
    );

    landmarker = await createLandmarker(
      requireBuffer(files, FACE_FILES.landmarkerModel),
    );
    embedder = await createEmbedder(
      requireBuffer(files, FACE_FILES.recognizerModel),
      requireBuffer(files, FACE_FILES.ortWasm),
    );

    scope.postMessage({ type: "ready" });
  } catch (error) {
    scope.postMessage({ type: "init-error", message: messageOf(error) });
  }
}

/** Workers have no `toDataURL`; an object URL works in the page just as well. */
async function encodePreview(canvas: FaceCanvas): Promise<string> {
  const blob = await (canvas as OffscreenCanvas).convertToBlob({
    type: "image/jpeg",
    quality: 0.9,
  });
  return URL.createObjectURL(blob);
}

async function handleAnalyze({
  id,
  frame,
  origin,
}: Extract<WorkerRequest, { type: "analyze" }>): Promise<void> {
  try {
    if (!landmarker || !embedder) {
      throw new Error("The face models are not loaded yet.");
    }
    const activeLandmarker = landmarker;
    const activeEmbedder = embedder;

    const result = await runEnrollment(
      {
        detect: (still) => activeLandmarker.detect(still),
        embed: (crop) => embedFace(activeEmbedder, crop),
        encodePreview,
      },
      frame,
      origin,
    );

    // The vector is the only large payload worth transferring.
    const transfer = result.ok ? [result.embedding.vector.buffer as ArrayBuffer] : [];
    scope.postMessage({ type: "analyze", id, result }, transfer);
  } catch (error) {
    frame.close();
    scope.postMessage({ type: "request-error", id, message: messageOf(error) });
  }
}

scope.addEventListener("message", (event) => {
  const request = event.data;

  switch (request.type) {
    case "init":
      void init();
      return;
    case "analyze":
      void handleAnalyze(request);
      return;
  }
});

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "Face inference failed.";
}
