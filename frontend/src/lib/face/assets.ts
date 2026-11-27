import { FACE_ASSET_GROUPS } from "./config";
import type { FaceAssetState } from "./types";

/** Bytes downloaded so far across every asset, for a single progress bar. */
export type AssetProgress = { loaded: number; total: number };

/**
 * Downloads every runtime file and keeps the ones the graph builders need.
 * Cached by the browser, so a second visit is a cache hit per file.
 */
export async function loadFaceAssets(
  onProgress: (progress: AssetProgress) => void,
): Promise<Map<string, ArrayBuffer>> {
  const states: FaceAssetState[] = FACE_ASSET_GROUPS.map((group) => ({
    id: group.id,
    state: "pending",
    loaded: 0,
    total: 0,
  }));

  const totals = { loaded: 0, total: 0 };
  const emit = createEmitter(() => {
    totals.loaded = states.reduce((sum, asset) => sum + asset.loaded, 0);
    totals.total = states.reduce((sum, asset) => sum + asset.total, 0);
    onProgress({ ...totals });
  });

  await Promise.all(
    FACE_ASSET_GROUPS.flatMap((group, groupIndex) =>
      group.files.map(async (url) => {
        const size = await readSize(url);
        if (size > 0) states[groupIndex].total += size;
        emit();
      }),
    ),
  );

  const buffers = new Map<string, ArrayBuffer>();

  for (const [groupIndex, group] of FACE_ASSET_GROUPS.entries()) {
    const state = states[groupIndex];
    state.state = "downloading";
    emit();

    for (const url of group.files) {
      const buffer = await download(url, (chunk, total) => {
        state.loaded += chunk;
        if (total > 0 && state.total < state.loaded) state.total = state.loaded;
        emit();
      });
      if (group.keepBuffer) buffers.set(url, buffer);
    }

    state.loaded = state.total = Math.max(state.total, state.loaded);
    state.state = "ready";
    emit();
  }

  return buffers;
}

/** A kept buffer means config listed the file in a `keepBuffer` group. */
export function requireBuffer(
  files: Map<string, ArrayBuffer>,
  url: string,
): ArrayBuffer {
  const buffer = files.get(url);
  if (!buffer) throw new Error(`Face asset ${url} was not kept in memory.`);
  return buffer;
}

function createEmitter(notify: () => void) {
  let last = 0;
  let scheduled: ReturnType<typeof setTimeout> | null = null;

  return () => {
    const now = Date.now();
    const wait = 80 - (now - last);
    if (wait <= 0) {
      last = now;
      notify();
      return;
    }
    if (scheduled) return;
    scheduled = setTimeout(() => {
      scheduled = null;
      last = Date.now();
      notify();
    }, wait);
  };
}

async function readSize(url: string): Promise<number> {
  try {
    const response = await fetch(url, { method: "HEAD", cache: "force-cache" });
    if (!response.ok) return 0;
    return Number(response.headers.get("content-length")) || 0;
  } catch {
    return 0;
  }
}

async function download(
  url: string,
  onChunk: (bytes: number, total: number) => void,
): Promise<ArrayBuffer> {
  const response = await fetch(url, { cache: "force-cache" });
  if (!response.ok) throw new Error(`Could not load ${url} (HTTP ${response.status}).`);

  const declared = Number(response.headers.get("content-length")) || 0;
  if (!response.body) {
    const buffer = await response.arrayBuffer();
    onChunk(buffer.byteLength, Math.max(declared, buffer.byteLength));
    return buffer;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    onChunk(value.byteLength, declared);
  }

  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes.buffer;
}
