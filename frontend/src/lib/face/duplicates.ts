import { FACE_DUPLICATE_SIMILARITY } from "./config";
import type { FaceEmbedding } from "./types";

export type DuplicateMatch = { memberName: string; score: number };

/** Embeddings are L2-normalised, so the dot product is the cosine. */
export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  const length = Math.min(a.length, b.length);
  for (let i = 0; i < length; i++) dot += a[i] * b[i];
  return dot;
}

export function findDuplicate(
  embedding: FaceEmbedding,
  others: { memberName: string; embedding: FaceEmbedding }[],
): DuplicateMatch | null {
  let best: DuplicateMatch | null = null;

  for (const other of others) {
    if (other.embedding.model !== embedding.model) continue;
    const score = cosineSimilarity(embedding.vector, other.embedding.vector);
    if (score < FACE_DUPLICATE_SIMILARITY) continue;
    if (!best || score > best.score) {
      best = { memberName: other.memberName, score };
    }
  }

  return best;
}
