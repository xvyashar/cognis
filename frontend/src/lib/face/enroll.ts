import { estimateSimilarity, renderWarp, scaleAffine } from "./align";
import {
  FACE_ALIGNMENT_TARGET,
  FACE_ASSET_GROUPS,
  FACE_CROP_SIZE,
  FACE_DUPLICATE_SIMILARITY,
  FACE_FILES,
  FACE_LIVE_BOX_PADDING,
  FACE_LIVE_FRAME_WIDTH,
  FACE_MODEL_DIMENSION,
  FACE_MODEL_ID,
  FACE_PREVIEW_SIZE,
} from "./config";
import { createEmbedder, embedFace, type FaceEmbedder } from "./embedder";
import { createLandmarker } from "./landmarker";
import {
  evaluateQuality,
  faceGeometry,
  faceGeometryIssues,
} from "./quality";
import type {
  FaceAssetState,
  FaceEnrollmentResult,
  FaceIssueCode,
  FaceEmbedding,
} from "./types";

export type FaceRuntime = {
  landmarker: Awaited<ReturnType<typeof createLandmarker>>;
  embedder: FaceEmbedder;
};

let runtimePromise: Promise<FaceRuntime> | null = null;
let activeRuntime: FaceRuntime | null = null;
let latestAssets: FaceAssetState[] | null = null;

const FAILURE_MESSAGES: Record<FaceIssueCode, string> = {
  no_face: "No face found. Face the camera or pick a photo with a clear face.",
  multiple_faces: "More than one face is visible. Use a photo of a single person.",
  too_small: "The face is too small. Move closer or use a higher-resolution photo.",
  bad_pose: "Look straight at the camera, with your head level.",
  too_blurry: "The image is out of focus. Hold still and try again.",
  bad_lighting: "Lighting is too dark or too bright. Use even, front-facing light.",
  align_failed: "The face could not be aligned. Try a straight, front-facing photo.",
};

export async function loadFaceRuntime(
  onProgress: (assets: FaceAssetState[]) => void,
): Promise<FaceRuntime> {
  if (runtimePromise) {
    if (latestAssets) onProgress(latestAssets);
    return runtimePromise;
  }

  runtimePromise = (async () => {
    const files = await downloadAssets((assets) => {
      latestAssets = assets;
      onProgress(assets);
    });
    const landmarker = await createLandmarker(files.get(FACE_FILES.landmarkerModel)!);
    const embedder = await createEmbedder(
      files.get(FACE_FILES.recognizerModel)!,
      files.get(FACE_FILES.ortWasm)!,
    );
    activeRuntime = { landmarker, embedder };
    landmarkerMode = "IMAGE";
    return activeRuntime;
  })().catch((error: unknown) => {
    runtimePromise = null;
    activeRuntime = null;
    latestAssets = null;
    throw error;
  });

  return runtimePromise;
}

function summarise(assets: FaceAssetState[]): FaceAssetState[] {
  return assets.map((asset) => ({ ...asset }));
}

async function downloadAssets(
  onProgress: (assets: FaceAssetState[]) => void,
): Promise<Map<string, ArrayBuffer>> {
  const assets: FaceAssetState[] = FACE_ASSET_GROUPS.map((group) => ({
    id: group.id,
    label: group.label,
    state: "pending",
    loaded: 0,
    total: 0,
  }));

  const emit = createEmitter(() => onProgress(summarise(assets)));

  await Promise.all(
    FACE_ASSET_GROUPS.flatMap((group, groupIndex) =>
      group.files.map(async (url) => {
        const size = await readSize(url);
        if (size > 0) assets[groupIndex].total += size;
        emit();
      }),
    ),
  );

  const buffers = new Map<string, ArrayBuffer>();

  for (const [groupIndex, group] of FACE_ASSET_GROUPS.entries()) {
    const asset = assets[groupIndex];
    asset.state = "downloading";
    emit();

    for (const url of group.files) {
      const buffer = await download(url, (chunk, total) => {
        asset.loaded += chunk;
        if (total > 0 && asset.total < asset.loaded) asset.total = asset.loaded;
        emit();
      });
      if (group.keepBuffer) buffers.set(url, buffer);
    }

    asset.loaded = asset.total = Math.max(asset.total, asset.loaded);
    asset.state = "ready";
    emit();
  }

  return buffers;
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

export async function analyzeFace(
  source: HTMLCanvasElement,
  origin: "camera" | "upload",
): Promise<FaceEnrollmentResult> {
  if (!runtimePromise) {
    return { ok: false, code: "align_failed", message: "Face models are not loaded yet." };
  }

  const runtime = await runtimePromise;
  await switchLandmarkerMode("IMAGE");
  const frame = { width: source.width, height: source.height };
  const detected = runtime.landmarker.detect(source);

  if (detected.faceLandmarks.length === 0) {
    return fail("no_face");
  }
  if (detected.faceLandmarks.length > 1) {
    return fail("multiple_faces");
  }

  const landmarks = detected.faceLandmarks[0];
  const geometry = faceGeometry(frame, landmarks);
  const geometryIssues = faceGeometryIssues(geometry);
  if (geometryIssues.length > 0) return fail(geometryIssues[0]);

  const transform = estimateSimilarity(geometry.alignmentPoints, FACE_ALIGNMENT_TARGET);
  if (!transform) return fail("align_failed");

  const scale = Math.hypot(transform[0], transform[1]);
  if (!Number.isFinite(scale) || scale <= 0.05 || scale > 20) return fail("align_failed");

  const crop = renderWarp(source, transform, FACE_CROP_SIZE, true);
  const quality = evaluateQuality(geometry, crop);
  if (quality.issues.length > 0) return fail(quality.issues[0]);

  const vector = await embedFace(runtime.embedder, crop);
  if (vector.length !== FACE_MODEL_DIMENSION) {
    throw new Error(`Unexpected embedding size: ${vector.length}.`);
  }

  const preview = renderWarp(
    source,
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
    previewUrl: preview.toDataURL("image/jpeg", 0.9),
    metrics: {
      quality: quality.score,
      sharpness: quality.metrics.sharpness,
      luma: quality.metrics.luma,
      roll: geometry.roll,
      interocular: geometry.interocular,
    },
  };
}

function fail(code: FaceIssueCode): FaceEnrollmentResult {
  return { ok: false, code, message: FAILURE_MESSAGES[code] };
}

export function isFaceRuntimeReady() {
  return runtimePromise !== null;
}

export type LiveFaceBox = { x: number; y: number; size: number };

let landmarkerMode: "IMAGE" | "VIDEO" = "IMAGE";
let modeSwitch: Promise<void> = Promise.resolve();

function switchLandmarkerMode(mode: "IMAGE" | "VIDEO"): Promise<void> {
  const switchMode = async () => {
    const runtime = activeRuntime;
    if (!runtime || landmarkerMode === mode) return;
    await runtime.landmarker.setOptions({ runningMode: mode });
    landmarkerMode = mode;
  };

  // Serialised, and still attempted when an earlier switch failed.
  modeSwitch = modeSwitch.then(switchMode, switchMode);
  return modeSwitch;
}

/**
 * Video mode keeps landmark tracking between frames, which is what makes the
 * preview follow a moving head instead of re-detecting from scratch.
 */
export function startLiveTracking() {
  return switchLandmarkerMode("VIDEO");
}

/** Analysis of a still frame must not inherit the video tracker's state. */
export function stopLiveTracking() {
  return switchLandmarkerMode("IMAGE");
}

let liveFrame: { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } | null =
  null;

function getLiveFrame(width: number, height: number) {
  if (!liveFrame) {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) return null;
    liveFrame = { canvas, context };
  }

  if (liveFrame.canvas.width !== width || liveFrame.canvas.height !== height) {
    liveFrame.canvas.width = width;
    liveFrame.canvas.height = height;
  }

  return liveFrame;
}

/**
 * One preview frame of face detection, in source-video pixels. Returns null
 * until the runtime is loaded, while the camera has no frame, or when the
 * frame does not hold exactly one face.
 */
export function detectLiveFace(
  source: HTMLVideoElement,
  timestamp: number,
): LiveFaceBox | null {
  const runtime = activeRuntime;
  const { videoWidth, videoHeight } = source;
  if (!runtime || !videoWidth || !videoHeight) return null;

  const scale = Math.min(1, FACE_LIVE_FRAME_WIDTH / videoWidth);
  const frame = getLiveFrame(
    Math.max(1, Math.round(videoWidth * scale)),
    Math.max(1, Math.round(videoHeight * scale)),
  );
  if (!frame) return null;

  frame.context.drawImage(source, 0, 0, frame.canvas.width, frame.canvas.height);

  let detected: ReturnType<FaceRuntime["landmarker"]["detect"]>;
  try {
    detected =
      landmarkerMode === "VIDEO"
        ? runtime.landmarker.detectForVideo(frame.canvas, timestamp)
        : runtime.landmarker.detect(frame.canvas);
  } catch {
    return null;
  }

  if (detected.faceLandmarks.length !== 1) return null;

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const landmark of detected.faceLandmarks[0]) {
    const x = landmark.x * videoWidth;
    const y = landmark.y * videoHeight;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const size = Math.max(maxX - minX, maxY - minY) * FACE_LIVE_BOX_PADDING;
  if (!Number.isFinite(size) || size <= 0) return null;

  return {
    x: (minX + maxX) / 2 - size / 2,
    y: (minY + maxY) / 2 - size / 2,
    size,
  };
}

export function findDuplicate(
  embedding: FaceEmbedding,
  others: { memberName: string; embedding: FaceEmbedding }[],
): { memberName: string; score: number } | null {
  let best: { memberName: string; score: number } | null = null;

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

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  const length = Math.min(a.length, b.length);
  for (let i = 0; i < length; i++) dot += a[i] * b[i];
  return dot;
}
