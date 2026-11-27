import type { FaceLandmarkerResult } from "@mediapipe/tasks-vision";

import { createCanvas2d, type Canvas2d, type FaceCanvas } from "./canvas";
import { FACE_LIVE_BOX_PADDING } from "./config";
import { faceBounds } from "./quality";

/** A square around the face, as fractions of the frame (size of its width). */
export type LiveFaceBox = { x: number; y: number; size: number };

/** One frame of detection; the caller owns the task and its running mode. */
export type LiveDetect = (frame: FaceCanvas) => FaceLandmarkerResult;

/**
 * A padded square around the single visible face. Returns null when no face or
 * several are visible, or when the detector throws on a frame the graph has
 * already moved past.
 */
export function liveFaceBox(
  detect: LiveDetect,
  frame: ImageBitmap,
): LiveFaceBox | null {
  let detected: FaceLandmarkerResult;
  try {
    detected = detect(prepareFrame(frame));
  } catch {
    return null;
  }

  if (detected.faceLandmarks.length !== 1) return null;

  const { minX, minY, maxX, maxY } = faceBounds(
    { width: frame.width, height: frame.height },
    detected.faceLandmarks[0],
  );

  const size = Math.max(maxX - minX, maxY - minY) * FACE_LIVE_BOX_PADDING;
  if (!Number.isFinite(size) || size <= 0) return null;

  // Normalised by the frame the detector saw, which is usually much smaller
  // than the video element, so the caller can map it at any display size.
  return {
    x: (minX + maxX) / 2 / frame.width - size / 2 / frame.width,
    y: (minY + maxY) / 2 / frame.height - size / 2 / frame.height,
    size: size / frame.width,
  };
}

let scratch: Canvas2d | null = null;

/**
 * A GPU-backed canvas uploads to the graph faster than a raw bitmap does; a
 * software-backed one (`willReadFrequently`) would be several times slower.
 */
function prepareFrame(frame: ImageBitmap): FaceCanvas {
  if (
    !scratch ||
    scratch.canvas.width !== frame.width ||
    scratch.canvas.height !== frame.height
  ) {
    scratch = createCanvas2d(frame.width, frame.height);
  }

  scratch.context.drawImage(frame, 0, 0);
  return scratch.canvas;
}
