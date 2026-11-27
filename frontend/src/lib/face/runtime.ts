import type { AssetProgress } from "./assets";
import type { LiveFaceBox } from "./live";
import { previewFace } from "./live-preview";
import type { FaceEmbedding, FaceEnrollmentResult } from "./types";
import type { WorkerRequest, WorkerResponse } from "./worker/protocol";

export type { LiveFaceBox } from "./live";

/**
 * The only door to face inference, split by where the work belongs:
 * enrollment (rare, heavy) runs in a worker so it never blocks the page, and
 * the live preview runs on the main thread because MediaPipe only gets its GPU
 * delegate there.
 *
 * Every method takes ownership of its `ImageBitmap`.
 */
export type FaceRuntime = {
  analyze(
    frame: ImageBitmap,
    origin: FaceEmbedding["source"],
  ): Promise<FaceEnrollmentResult>;
  preview(frame: ImageBitmap): Promise<LiveFaceBox | null>;
};

type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};

let runtimePromise: Promise<FaceRuntime> | null = null;
let latestProgress: AssetProgress | null = null;

/**
 * Starts the worker once per page. Later calls share it and replay the last
 * progress value instead of downloading again.
 */
export function loadFaceRuntime(
  onProgress: (progress: AssetProgress | null) => void,
): Promise<FaceRuntime> {
  if (runtimePromise) {
    onProgress(latestProgress);
    return runtimePromise;
  }

  runtimePromise = startWorker((progress) => {
    latestProgress = progress;
    onProgress(progress);
  }).catch((error: unknown) => {
    runtimePromise = null;
    latestProgress = null;
    throw error;
  });

  return runtimePromise;
}

function startWorker(
  onProgress: (progress: AssetProgress | null) => void,
): Promise<FaceRuntime> {
  const worker = new Worker(new URL("./worker/face-worker.ts", import.meta.url), {
    type: "module",
    name: "face-runtime",
  });

  const pending = new Map<number, Pending>();
  let nextId = 1;

  let resolveReady: () => void = () => undefined;
  let rejectReady: (error: Error) => void = () => undefined;
  const ready = new Promise<void>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });

  worker.addEventListener("message", (event: MessageEvent<WorkerResponse>) => {
    const message = event.data;

    switch (message.type) {
      case "progress":
        onProgress(message.progress);
        return;
      case "ready":
        resolveReady();
        return;
      case "init-error":
        rejectReady(new Error(message.message));
        return;
      case "analyze": {
        const entry = pending.get(message.id);
        pending.delete(message.id);
        entry?.resolve(message.result);
        return;
      }
      case "request-error": {
        const entry = pending.get(message.id);
        pending.delete(message.id);
        entry?.reject(new Error(message.message));
        return;
      }
    }
  });

  const call = <T>(
    request: Extract<WorkerRequest, { id: number }>,
    transfer: Transferable[],
  ): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      pending.set(request.id, { resolve: resolve as (value: unknown) => void, reject });
      worker.postMessage(request, transfer);
    });

  worker.postMessage({ type: "init" } satisfies WorkerRequest);

  return ready.then<FaceRuntime>(() => ({
    async analyze(frame, origin) {
      return call<FaceEnrollmentResult>(
        { type: "analyze", id: nextId++, frame, origin },
        [frame],
      );
    },

    preview: previewFace,
  }));
}
