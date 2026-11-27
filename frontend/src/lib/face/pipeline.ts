import type { FaceLandmarkerResult } from "@mediapipe/tasks-vision";

import { estimateSimilarity, renderWarp, scaleAffine } from "./align";
import type { FaceCanvas } from "./canvas";
import {
  FACE_ALIGNMENT_TARGET,
  FACE_CROP_SIZE,
  FACE_MODEL_DIMENSION,
  FACE_MODEL_ID,
  FACE_PREVIEW_SIZE,
} from "./config";
import { evaluateQuality, faceGeometry, faceGeometryIssues } from "./quality";
import type { FaceEmbedding, FaceEnrollmentResult, FaceIssueCode } from "./types";

/**
 * What the pipeline needs from the outside world. Everything here is injected
 * so the same code runs on the main thread or in a worker, and can be tested
 * without loading 43 MB of runtimes.
 */
export type EnrollmentDeps = {
  /** Landmarks of one still frame; the caller owns the running mode. */
  detect: (frame: ImageBitmap) => FaceLandmarkerResult;
  /** L2-normalised embedding of an aligned crop. */
  embed: (crop: FaceCanvas) => Promise<Float32Array>;
  /** A URL the UI can show, encoded however the caller's environment allows. */
  encodePreview: (canvas: FaceCanvas) => Promise<string>;
};

const FAILURE_MESSAGES: Record<FaceIssueCode, string> = {
  no_face: "No face found. Face the camera or pick a photo with a clear face.",
  multiple_faces: "More than one face is visible. Use a photo of a single person.",
  too_small: "The face is too small. Move closer or use a higher-resolution photo.",
  bad_pose: "Look straight at the camera, with your head level.",
  too_blurry: "The image is out of focus. Hold still and try again.",
  bad_lighting: "Lighting is too dark or too bright. Use even, front-facing light.",
  align_failed: "The face could not be aligned. Try a straight, front-facing photo.",
};

/** Takes ownership of `frame` and always closes it. */
export async function runEnrollment(
  deps: EnrollmentDeps,
  frame: ImageBitmap,
  origin: FaceEmbedding["source"],
): Promise<FaceEnrollmentResult> {
  try {
    return await enroll(deps, frame, origin);
  } finally {
    frame.close();
  }
}

async function enroll(
  deps: EnrollmentDeps,
  frame: ImageBitmap,
  origin: FaceEmbedding["source"],
): Promise<FaceEnrollmentResult> {
  const size = { width: frame.width, height: frame.height };
  const detected = deps.detect(frame);

  if (detected.faceLandmarks.length === 0) return fail("no_face");
  if (detected.faceLandmarks.length > 1) return fail("multiple_faces");

  const geometry = faceGeometry(size, detected.faceLandmarks[0]);
  const geometryIssues = faceGeometryIssues(geometry);
  if (geometryIssues.length > 0) return fail(geometryIssues[0]);

  const transform = estimateSimilarity(
    geometry.alignmentPoints,
    FACE_ALIGNMENT_TARGET,
  );
  if (!transform) return fail("align_failed");

  const scale = Math.hypot(transform[0], transform[1]);
  if (!Number.isFinite(scale) || scale <= 0.05 || scale > 20) return fail("align_failed");

  const crop = renderWarp(frame, transform, FACE_CROP_SIZE, true);
  const quality = evaluateQuality(geometry, crop);
  if (quality.issues.length > 0) return fail(quality.issues[0]);

  // `embed` validates the model's output size against FACE_MODEL_DIMENSION.
  const vector = await deps.embed(crop);

  const preview = renderWarp(
    frame,
    scaleAffine(transform, FACE_PREVIEW_SIZE / FACE_CROP_SIZE),
    FACE_PREVIEW_SIZE,
  );

  const embedding: FaceEmbedding = {
    vector,
    model: FACE_MODEL_ID,
    dim: FACE_MODEL_DIMENSION,
    quality: quality.score,
    capturedAt: new Date().toISOString(),
    source: origin,
  };

  return {
    ok: true,
    embedding,
    previewUrl: await deps.encodePreview(preview),
  };
}

function fail(code: FaceIssueCode): FaceEnrollmentResult {
  return { ok: false, code, message: FAILURE_MESSAGES[code] };
}
