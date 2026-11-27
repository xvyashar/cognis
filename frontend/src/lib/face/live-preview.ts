import type { FaceLandmarker } from "@mediapipe/tasks-vision";

import { FACE_FILES } from "./config";
import { liveFaceBox, type LiveFaceBox } from "./live";
import { createLandmarker } from "./tasks";

/**
 * The preview runs on the main thread on purpose: MediaPipe only gets its GPU
 * delegate there, which is roughly twice as fast per frame as the CPU path a
 * worker is stuck with. One detect is ~20 ms, so the page drops to ~30 fps
 * while the camera is open, but the square follows motion closely.
 */
let landmarkerPromise: Promise<FaceLandmarker> | null = null;
let timestamp = 0;

async function loadLandmarker(): Promise<FaceLandmarker> {
  const response = await fetch(FACE_FILES.landmarkerModel, { cache: "force-cache" });
  if (!response.ok) {
    throw new Error(`Could not load the face model (HTTP ${response.status}).`);
  }

  return createLandmarker(await response.arrayBuffer(), "VIDEO");
}

/** Takes ownership of `frame`. Null until the model is warm, or when the
 * frame does not hold exactly one face. */
export async function previewFace(frame: ImageBitmap): Promise<LiveFaceBox | null> {
  try {
    const landmarker = await (landmarkerPromise ??= loadLandmarker());

    // MediaPipe needs strictly increasing timestamps for video frames.
    timestamp = Math.max(timestamp + 1, Math.round(performance.now()));

    return liveFaceBox(
      (still) => landmarker.detectForVideo(still, timestamp),
      frame,
    );
  } catch {
    return null;
  } finally {
    frame.close();
  }
}
