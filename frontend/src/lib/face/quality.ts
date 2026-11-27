import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

import type { Point } from "./config";
import { FACE_QUALITY } from "./config";

export type FaceGeometry = {
  alignmentPoints: Point[];
  interocular: number;
  faceRatio: number;
  roll: number;
  yawRatio: number;
};

// Iris centres are stable head-pose anchors; fall back to eye corners if a
// model build omits the refined landmark set.
const LEFT_IRIS = 468;
const RIGHT_IRIS = 473;
const LEFT_EYE_OUTER = 33;
const RIGHT_EYE_OUTER = 263;
const NOSE_TIP = 4;
const MOUTH_LEFT = 61;
const MOUTH_RIGHT = 291;

export function faceGeometry(
  frame: { width: number; height: number },
  landmarks: NormalizedLandmark[],
): FaceGeometry {
  const point = (index: number): Point => ({
    x: landmarks[index].x * frame.width,
    y: landmarks[index].y * frame.height,
  });

  const eyeA =
    landmarks.length > RIGHT_IRIS ? point(LEFT_IRIS) : point(LEFT_EYE_OUTER);
  const eyeB =
    landmarks.length > RIGHT_IRIS ? point(RIGHT_IRIS) : point(RIGHT_EYE_OUTER);

  const [leftEye, rightEye] = eyeA.x <= eyeB.x ? [eyeA, eyeB] : [eyeB, eyeA];
  const mouthA = point(MOUTH_LEFT);
  const mouthB = point(MOUTH_RIGHT);
  const [leftMouth, rightMouth] =
    mouthA.x <= mouthB.x ? [mouthA, mouthB] : [mouthB, mouthA];

  const nose = point(NOSE_TIP);

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const landmark of landmarks) {
    const x = landmark.x * frame.width;
    const y = landmark.y * frame.height;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const interocular = distance(leftEye, rightEye);
  const eyeMidX = (leftEye.x + rightEye.x) / 2;
  const shorterSide = Math.min(frame.width, frame.height);

  return {
    alignmentPoints: [leftEye, rightEye, nose, leftMouth, rightMouth],
    interocular,
    faceRatio:
      Math.min(maxX - minX, maxY - minY) / Math.max(1, shorterSide),
    roll: Math.abs(
      (Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x) * 180) /
        Math.PI,
    ),
    yawRatio: interocular > 0 ? Math.abs(nose.x - eyeMidX) / interocular : 1,
  };
}

export function faceGeometryIssues(geometry: FaceGeometry) {
  const issues: ("too_small" | "bad_pose")[] = [];

  if (
    geometry.interocular < FACE_QUALITY.minInterocularPx ||
    geometry.faceRatio < FACE_QUALITY.minFaceRatio
  ) {
    issues.push("too_small");
  }

  if (
    geometry.roll > FACE_QUALITY.maxRollDeg ||
    geometry.yawRatio > FACE_QUALITY.maxYawRatio
  ) {
    issues.push("bad_pose");
  }

  return issues;
}

export function measureCrop(crop: HTMLCanvasElement) {
  const context = crop.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas 2D is unavailable in this browser.");

  const { width, height } = crop;
  const { data } = context.getImageData(0, 0, width, height);
  const grey = new Float32Array(width * height);
  let lumaSum = 0;
  let clipped = 0;

  for (let i = 0; i < grey.length; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const value = 0.299 * r + 0.587 * g + 0.114 * b;
    grey[i] = value;
    lumaSum += value;
    if (value < 16 || value > 240) clipped += 1;
  }

  let laplacianSum = 0;
  let laplacianSquares = 0;
  let count = 0;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const index = y * width + x;
      const value =
        grey[index - width] +
        grey[index + width] +
        grey[index - 1] +
        grey[index + 1] -
        4 * grey[index];
      laplacianSum += value;
      laplacianSquares += value * value;
      count += 1;
    }
  }

  const mean = count > 0 ? laplacianSum / count : 0;
  const variance = count > 0 ? laplacianSquares / count - mean * mean : 0;

  return {
    sharpness: variance,
    luma: lumaSum / grey.length,
    clipped: clipped / grey.length,
  };
}

export function evaluateQuality(geometry: FaceGeometry, crop: HTMLCanvasElement) {
  const cropMetrics = measureCrop(crop);
  const issues: ("too_blurry" | "bad_lighting")[] = [];

  if (cropMetrics.sharpness < FACE_QUALITY.minSharpness) issues.push("too_blurry");
  if (
    cropMetrics.luma < FACE_QUALITY.minLuma ||
    cropMetrics.luma > FACE_QUALITY.maxLuma ||
    cropMetrics.clipped > FACE_QUALITY.maxClippedRatio
  ) {
    issues.push("bad_lighting");
  }

  const sizeScore = clamp01(
    (geometry.faceRatio - FACE_QUALITY.minFaceRatio) / 0.25,
  );
  const poseScore =
    clamp01(1 - geometry.roll / 30) * clamp01(1 - geometry.yawRatio / 0.6);
  const lightScore =
    clamp01(1 - Math.abs(cropMetrics.luma - 128) / 128) *
    clamp01(1 - cropMetrics.clipped / 0.3);
  const sharpnessScore = clamp01(cropMetrics.sharpness / 120);

  const score = Math.round(
    100 *
      (0.3 * sharpnessScore +
        0.25 * lightScore +
        0.25 * poseScore +
        0.2 * sizeScore),
  );

  return { issues, score, metrics: cropMetrics };
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
