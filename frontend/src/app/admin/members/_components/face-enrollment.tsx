"use client";

import { useRef, useState } from "react";

import type { AssetProgress } from "@/lib/face/assets";
import { checkDuplicate } from "@/lib/face/duplicates";
import { loadFaceRuntime, type FaceRuntime } from "@/lib/face/runtime";
import { bitmapFromFile } from "@/lib/face/source";
import type {
  FaceEmbedding,
  FaceEnrollmentSuccess,
  FaceSummary,
} from "@/lib/face/types";

import { FaceCamera } from "@/components/face-camera";

type LoadState =
  | { phase: "idle" }
  | { phase: "loading"; progress: AssetProgress | null }
  | { phase: "ready" }
  | { phase: "error"; message: string };

type Attempt =
  | { phase: "idle" }
  | { phase: "working" }
  | { phase: "failed"; message: string }
  | {
      phase: "done";
      result: FaceEnrollmentSuccess;
      duplicate: { memberName: string; score: number } | null;
    };

type Mode = "camera" | "upload";

export function FaceEnrollmentSection({
  value,
  enrolled,
  token,
  excludeMemberId,
  onChange,
  onRemove,
}: {
  value: FaceEmbedding | null;
  enrolled: FaceSummary | null;
  token: string | null;
  excludeMemberId: string | null;
  onChange: (embedding: FaceEmbedding) => void;
  onRemove: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [load, setLoad] = useState<LoadState>({ phase: "idle" });
  const [attempt, setAttempt] = useState<Attempt>({ phase: "idle" });
  const [mode, setMode] = useState<Mode>("upload");
  const [runtime, setRuntime] = useState<FaceRuntime | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const stored = value ?? enrolled;
  const storedQuality = value ? value.quality : enrolled?.quality;
  const storedDate = value
    ? new Date(value.capturedAt)
    : enrolled
      ? new Date(enrolled.createdAt)
      : null;

  async function startRuntime() {
    setLoad({ phase: "loading", progress: null });
    try {
      const loaded = await loadFaceRuntime((progress) => {
        if (progress) setLoad({ phase: "loading", progress });
      });
      setRuntime(loaded);
      setLoad({ phase: "ready" });
    } catch (error) {
      setLoad({
        phase: "error",
        message:
          error instanceof Error
            ? error.message
            : "The face models could not be loaded.",
      });
    }
  }

  function expand() {
    setExpanded(true);
    setReplacing(value === null && enrolled === null);
    if (runtime) {
      setLoad({ phase: "ready" });
      return;
    }
    if (load.phase === "idle") void startRuntime();
  }

  async function analyse(frame: ImageBitmap, origin: Mode) {
    const active = runtime;
    if (!active) {
      frame.close();
      setAttempt({ phase: "failed", message: "The face models are not loaded yet." });
      return;
    }

    setAttempt({ phase: "working" });
    await nextPaint();
    try {
      const result = await active.analyze(frame, origin);
      if (!result.ok) {
        setAttempt({ phase: "failed", message: result.message });
        return;
      }

      const duplicate = await checkDuplicate(
        result.embedding.vector,
        token,
        excludeMemberId,
      );
      if (duplicate) {
        setAttempt({ phase: "done", result, duplicate });
        return;
      }

      onChange(result.embedding);
      setReplacing(false);
      setAttempt({ phase: "done", result, duplicate: null });
    } catch (error) {
      setAttempt({
        phase: "failed",
        message:
          error instanceof Error
            ? error.message
            : "The face could not be processed. Try another image.",
      });
    }
  }

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setUploadError("");

    try {
      const frame = await bitmapFromFile(file);
      await analyse(frame, "upload");
    } catch (error) {
      setUploadError(
        error instanceof Error ? error.message : "That image could not be read.",
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function reset() {
    setAttempt({ phase: "idle" });
    setUploadError("");
    setReplacing(true);
  }

  const showCapture =
    load.phase === "ready" &&
    attempt.phase === "idle" &&
    (stored === null || replacing);

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-line bg-background/50 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-xs font-medium">Face enrollment</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {storedQuality !== undefined && storedQuality !== null
              ? `Face on file · quality ${Math.round(storedQuality)}/100`
              : "Optional. The face is used to recognize this member at check-in."}
          </p>
        </div>
        {!expanded && (
          <button
            type="button"
            onClick={expand}
            className="shrink-0 rounded-md border border-line px-2.5 py-1 text-xs text-foreground transition-colors hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            {stored ? "Replace face" : "Add face"}
          </button>
        )}
      </div>

      {expanded && load.phase === "loading" && (
        <AssetProgress progress={load.progress} />
      )}

      {expanded && load.phase === "error" && (
        <div className="flex flex-col gap-2">
          <p role="alert" className="text-xs text-danger">
            {load.message}
          </p>
          <button
            type="button"
            onClick={() => void startRuntime()}
            className="self-start rounded-md border border-line px-2.5 py-1 text-xs transition-colors hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            Retry download
          </button>
        </div>
      )}

      {expanded && load.phase === "ready" && (
        <>
          {attempt.phase === "working" && <EnrollmentPending />}

          {attempt.phase === "failed" && (
            <div className="flex flex-col gap-2">
              <p role="alert" className="text-xs leading-relaxed text-danger">
                {attempt.message}
              </p>
              <button
                type="button"
                onClick={reset}
                className="self-start rounded-md border border-line px-2.5 py-1 text-xs transition-colors hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
              >
                Try again
              </button>
            </div>
          )}

          {attempt.phase === "done" && (
            <EnrollmentResult
              result={attempt.result}
              duplicate={attempt.duplicate}
              onRetake={reset}
              onUseAnyway={() => {
                onChange(attempt.result.embedding);
                setReplacing(false);
                setAttempt({
                  phase: "done",
                  result: attempt.result,
                  duplicate: null,
                });
              }}
              onRemove={() => {
                onRemove();
                reset();
              }}
            />
          )}

          {attempt.phase === "idle" && stored && !replacing && (
            <div className="flex items-center justify-between gap-3 rounded-md border border-line px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-xs">Face on file</p>
                <p className="mt-0.5 text-xs text-muted">
                  Quality {storedQuality !== null && storedQuality !== undefined
                    ? `${Math.round(storedQuality)}/100`
                    : "unknown"}
                  {storedDate ? ` · ${storedDate.toLocaleDateString()}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  onClick={() => setReplacing(true)}
                  className="rounded-md border border-line px-2.5 py-1 text-xs transition-colors hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                >
                  Replace
                </button>
                <button
                  type="button"
                  onClick={onRemove}
                  className="rounded-md border border-line px-2.5 py-1 text-xs text-muted transition-colors hover:bg-surface-hover hover:text-danger focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
                >
                  Remove
                </button>
              </div>
            </div>
          )}

          {showCapture && (
            <>
              <div className="flex gap-1 rounded-md border border-line p-1">
                {(["upload", "camera"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => {
                      setMode(option);
                      setUploadError("");
                    }}
                    aria-pressed={mode === option}
                    className={`flex-1 rounded px-2 py-1 text-xs capitalize transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                      mode === option
                        ? "bg-surface-hover text-foreground"
                        : "text-muted hover:text-foreground"
                    }`}
                  >
                    {option}
                  </button>
                ))}
              </div>

              {mode === "camera" ? (
                runtime && (
                  <FaceCamera
                    preview={runtime.preview}
                    onCaptured={(frame) => void analyse(frame, "camera")}
                  />
                )
              ) : (
                <div className="flex flex-col gap-2">
                  <input
                    ref={fileInputRef}
                    id="face-upload"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(event) => void handleFile(event.target.files?.[0])}
                  />
                  <label
                    htmlFor="face-upload"
                    className="grid cursor-pointer place-items-center rounded-lg border border-dashed border-line px-4 py-8 text-center text-xs text-muted transition-colors hover:border-muted hover:text-foreground focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-foreground"
                  >
                    Choose an image
                    <span className="mt-1 text-[11px]">
                      JPEG, PNG or WebP · one face, front-facing
                    </span>
                  </label>
                  {uploadError && (
                    <p role="alert" className="text-xs text-danger">
                      {uploadError}
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

function AssetProgress({ progress }: { progress: AssetProgress | null }) {
  const total = progress?.total ?? 0;
  const percent =
    progress && total > 0
      ? Math.min(100, Math.round((progress.loaded / total) * 100))
      : 0;

  return (
    <div className="flex flex-col gap-2 rounded-md border border-line bg-surface px-3 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-xs font-medium">Loading face libraries…</p>
        <p className="text-xs tabular-nums text-muted">
          {total > 0 ? `${percent}%` : "starting…"}
        </p>
      </div>

      <div
        role="progressbar"
        aria-label="Loading face libraries"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-1 w-full overflow-hidden rounded-full bg-line"
      >
        <div
          className="h-full rounded-full bg-foreground transition-[width] duration-200"
          style={{ width: `${percent}%` }}
        />
      </div>

      <p className="text-[11px] leading-relaxed text-muted">
        One-time download, cached by the browser. Face images never leave this
        device.
      </p>
    </div>
  );
}

function EnrollmentResult({
  result,
  duplicate,
  onRetake,
  onUseAnyway,
  onRemove,
}: {
  result: FaceEnrollmentSuccess;
  duplicate: { memberName: string; score: number } | null;
  onRetake: () => void;
  onUseAnyway: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-3">
        <div
          role="img"
          aria-label="Aligned face preview"
          className="h-20 w-20 shrink-0 rounded-md border border-line bg-cover bg-center"
          style={{ backgroundImage: `url(${result.previewUrl})` }}
        />
        <div className="min-w-0 self-center">
          <p className="text-xs text-success">
            {duplicate ? "Face captured" : "Face ready"}
          </p>
          <p className="mt-0.5 text-xs text-muted">
            Quality {result.embedding.quality}/100
          </p>
        </div>
      </div>

      {duplicate ? (
        <div className="flex flex-col gap-2 rounded-md border border-warning/40 px-3 py-2.5">
          <p role="alert" className="text-xs leading-relaxed text-warning">
            This face looks like {duplicate.memberName} (
            {Math.round(duplicate.score * 100)}% match). Enrolling it again would
            create two profiles for one person.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onUseAnyway}
              className="rounded-md border border-line px-2.5 py-1 text-xs transition-colors hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              Use anyway
            </button>
            <button
              type="button"
              onClick={onRetake}
              className="rounded-md px-2.5 py-1 text-xs text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              Retake
            </button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onRetake}
            className="rounded-md border border-line px-2.5 py-1 text-xs transition-colors hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            Retake
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="rounded-md px-2.5 py-1 text-xs text-muted transition-colors hover:bg-surface-hover hover:text-danger focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
          >
            Remove
          </button>
        </div>
      )}
    </div>
  );
}

/** Detection blocks the main thread, so let the loading state reach the screen first. */
function nextPaint() {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 0));
  });
}

function EnrollmentPending() {
  return (
    <div
      role="status"
      className="flex flex-col items-center gap-3 rounded-md border border-line bg-surface px-4 py-10"
    >
      <span
        aria-hidden
        className="h-6 w-6 animate-spin rounded-full border-2 border-line border-t-foreground"
      />
      <div className="text-center">
        <p className="text-xs font-medium">Preparing face…</p>
        <p className="mt-1 text-[11px] leading-relaxed text-muted">
          Checking the image and building the face profile.
        </p>
      </div>
    </div>
  );
}
