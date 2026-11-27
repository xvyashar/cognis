import type { Point } from "./config";

// Canvas setTransform order: a, b, c, d, e, f.
export type Affine = [number, number, number, number, number, number];

/**
 * Least-squares similarity transform (rotation, uniform scale, translation)
 * mapping `source` onto `target`. Rotation-only, so a mirrored capture can
 * never be silently flipped into a plausible-looking crop.
 */
export function estimateSimilarity(
  source: readonly Point[],
  target: readonly Point[],
): Affine | null {
  if (source.length < 3 || source.length !== target.length) return null;

  const n = source.length;
  let sourceMeanX = 0;
  let sourceMeanY = 0;
  let targetMeanX = 0;
  let targetMeanY = 0;

  for (let i = 0; i < n; i++) {
    sourceMeanX += source[i].x;
    sourceMeanY += source[i].y;
    targetMeanX += target[i].x;
    targetMeanY += target[i].y;
  }
  sourceMeanX /= n;
  sourceMeanY /= n;
  targetMeanX /= n;
  targetMeanY /= n;

  let covarianceCos = 0;
  let covarianceSin = 0;
  let variance = 0;

  for (let i = 0; i < n; i++) {
    const x = source[i].x - sourceMeanX;
    const y = source[i].y - sourceMeanY;
    const u = target[i].x - targetMeanX;
    const v = target[i].y - targetMeanY;

    covarianceCos += u * x + v * y;
    covarianceSin += v * x - u * y;
    variance += x * x + y * y;
  }

  if (variance < 1e-6) return null;

  const magnitude = Math.hypot(covarianceCos, covarianceSin);
  if (!Number.isFinite(magnitude) || magnitude < 1e-9) return null;

  const scale = magnitude / variance;
  const a = (scale * covarianceCos) / magnitude;
  const b = (scale * covarianceSin) / magnitude;

  const e = targetMeanX - (a * sourceMeanX - b * sourceMeanY);
  const f = targetMeanY - (b * sourceMeanX + a * sourceMeanY);

  return [a, b, -b, a, e, f];
}

export function scaleAffine(transform: Affine, factor: number): Affine {
  return [
    transform[0] * factor,
    transform[1] * factor,
    transform[2] * factor,
    transform[3] * factor,
    transform[4] * factor,
    transform[5] * factor,
  ];
}

export function renderWarp(
  source: CanvasImageSource,
  transform: Affine,
  size: number,
  readFrequently = false,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;

  const context = canvas.getContext("2d", { willReadFrequently: readFrequently });
  if (!context) throw new Error("Canvas 2D is unavailable in this browser.");

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.setTransform(...transform);
  context.drawImage(source, 0, 0);

  return canvas;
}
