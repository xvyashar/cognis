export type Point = { x: number; y: number };

export const FACE_MODEL_ID = "sface-2021dec-int8";
export const FACE_MODEL_DIMENSION = 128;
export const FACE_CROP_SIZE = 112;
export const FACE_PREVIEW_SIZE = 224;
export const FACE_MAX_SOURCE_EDGE = 1280;

// Live preview: tracking runs on a downscaled copy, at most once per interval.
export const FACE_LIVE_FRAME_WIDTH = 320;
export const FACE_LIVE_INTERVAL_MS = 33;
export const FACE_LIVE_BOX_PADDING = 1.25;
export const FACE_MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

// A duplicate-enrollment warning needs a stricter bar than a check-in match.
export const FACE_DUPLICATE_SIMILARITY = 0.45;

// Canonical 112x112 targets from ArcFace/SFace (OpenCV FaceRecognizerSF alignCrop).
export const FACE_ALIGNMENT_TARGET: readonly Point[] = [
  { x: 38.2946, y: 51.6963 },
  { x: 73.5318, y: 51.5014 },
  { x: 56.0252, y: 71.7366 },
  { x: 41.5493, y: 92.3655 },
  { x: 70.7299, y: 92.2041 },
];

export const FACE_FILES = {
  landmarkerModel: "/models/face_landmarker.task",
  recognizerModel: "/models/face_recognition_sface_2021dec_int8.onnx",
  ortWasm: "/ort/ort-wasm-simd-threaded.wasm",
  mediapipeLoader: "/mediapipe/wasm/vision_wasm_internal.js",
  mediapipeWasm: "/mediapipe/wasm/vision_wasm_internal.wasm",
} as const;

export type FaceAssetGroup = {
  id: string;
  files: string[];
  keepBuffer: boolean;
};

// Ordered so the detector becomes usable before the larger recogniser lands.
export const FACE_ASSET_GROUPS: readonly FaceAssetGroup[] = [
  {
    id: "detection-runtime",
    files: [FACE_FILES.mediapipeLoader, FACE_FILES.mediapipeWasm],
    keepBuffer: false,
  },
  {
    id: "detector-model",
    files: [FACE_FILES.landmarkerModel],
    keepBuffer: true,
  },
  {
    id: "recognition-model",
    files: [FACE_FILES.recognizerModel],
    keepBuffer: true,
  },
  {
    id: "recognition-runtime",
    files: [FACE_FILES.ortWasm],
    keepBuffer: true,
  },
];

// Score shape: how far a metric must travel from "just acceptable" to
// "perfect", and how much each part weighs in the 0-100 quality number.
export const FACE_QUALITY_SCORE = {
  faceRatioRange: 0.25,
  rollDeg: 30,
  yawRatio: 0.6,
  sharpness: 120,
  idealLuma: 128,
  clippedRatio: 0.3,
  weights: { sharpness: 0.3, lighting: 0.25, pose: 0.25, size: 0.2 },
} as const;

export const FACE_QUALITY = {
  minInterocularPx: 40,
  minFaceRatio: 0.18,
  maxRollDeg: 12,
  maxYawRatio: 0.3,
  minLuma: 55,
  maxLuma: 205,
  maxClippedRatio: 0.12,
  // Calibrated on 112px aligned crops: sharp captures score in the thousands,
  // a 4px blur on a 1024px source lands near 180, heavy blur below 45.
  minSharpness: 120,
} as const;
