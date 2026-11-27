import type { AssetProgress } from "../assets";
import type { FaceEmbedding, FaceEnrollmentResult } from "../types";

export type WorkerRequest =
  | { type: "init" }
  | { type: "analyze"; id: number; frame: ImageBitmap; origin: FaceEmbedding["source"] };

export type WorkerResponse =
  | { type: "progress"; progress: AssetProgress }
  | { type: "ready" }
  | { type: "init-error"; message: string }
  | { type: "analyze"; id: number; result: FaceEnrollmentResult }
  | { type: "request-error"; id: number; message: string };
