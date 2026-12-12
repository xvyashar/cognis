export type FaceEmbedding = {
  vector: Float32Array;
  model: string;
  dim: number;
  quality: number;
  capturedAt: string;
  source: "camera" | "upload";
};

export type FaceSummary = {
  model: string;
  quality: number | null;
  createdAt: string;
};

export type FaceIssueCode =
  | "no_face"
  | "multiple_faces"
  | "too_small"
  | "bad_pose"
  | "too_blurry"
  | "bad_lighting"
  | "align_failed";

export type FaceEnrollmentSuccess = {
  ok: true;
  embedding: FaceEmbedding;
  previewUrl: string;
};

export type FaceEnrollmentFailure = {
  ok: false;
  code: FaceIssueCode;
  message: string;
};

export type FaceEnrollmentResult = FaceEnrollmentSuccess | FaceEnrollmentFailure;

export type FaceAssetState = {
  id: string;
  state: "pending" | "downloading" | "ready";
  loaded: number;
  total: number;
};
