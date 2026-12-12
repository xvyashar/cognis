import { apiRequest } from "@/lib/api";

export type DuplicateMatch = { memberId: string; memberName: string; score: number };

/**
 * The vectors stay on the server, so the duplicate warning is a metadata
 * lookup. A failed check only skips the warning; it must not block enrollment.
 */
export async function checkDuplicate(
  vector: Float32Array,
  token: string | null,
  excludeMemberId: string | null,
): Promise<DuplicateMatch | null> {
  if (!token) return null;

  try {
    return await apiRequest<DuplicateMatch | null>("/members/embeddings/check", {
      method: "POST",
      token,
      body: {
        embedding: Array.from(vector),
        excludeMemberId: excludeMemberId ?? undefined,
      },
    });
  } catch {
    return null;
  }
}
