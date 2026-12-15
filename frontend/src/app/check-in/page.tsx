"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";

import { AuthGuard } from "@/components/auth-guard";
import { FaceCamera } from "@/components/face-camera";
import { Logo } from "@/components/logo";
import { apiRequest } from "@/lib/api";
import { clearSession, readSession } from "@/lib/auth/session";
import type { AssetProgress } from "@/lib/face/assets";
import { previewFace } from "@/lib/face/live-preview";
import { loadFaceRuntime, type FaceRuntime } from "@/lib/face/runtime";
import type { FaceEmbedding } from "@/lib/face/types";

type MemberInfo = {
  id: string;
  fullName: string;
  identifier: string;
};

type EligibleEvent = {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  isRepeating: boolean;
  repeatDays: number[];
  alreadyCheckedIn: boolean;
};

type IdentifyResponse =
  | { matched: false; reason?: string }
  | {
      matched: true;
      member: MemberInfo;
      score: number;
      events: EligibleEvent[];
    };

type CheckInResponse = {
  status: "checked_in" | "already_checked_in";
  member: MemberInfo;
  event: { id: string; name: string } | null;
  checkedInAt: string;
  score: number;
};

type LoadState =
  | { phase: "loading"; progress: AssetProgress | null }
  | { phase: "ready" }
  | { phase: "error"; message: string };

type Phase = "camera" | "scanning" | "confirm" | "submitting" | "done";

type Identified = {
  embedding: FaceEmbedding;
  member: MemberInfo;
  score: number;
  events: EligibleEvent[];
  selectedEventId: string;
};

export default function CheckInPage() {
  return (
    <AuthGuard scope="device">
      <CheckInScreen />
    </AuthGuard>
  );
}

function subscribeToSession() {
  return () => {};
}

function CheckInScreen() {
  const deviceName = useSyncExternalStore(
    subscribeToSession,
    () => readSession("device")?.label ?? "",
    () => "",
  );

  const [runtime, setRuntime] = useState<FaceRuntime | null>(null);
  const [load, setLoad] = useState<LoadState>({
    phase: "loading",
    progress: null,
  });
  const [loadKey, setLoadKey] = useState(0);
  const [phase, setPhase] = useState<Phase>("camera");
  const [error, setError] = useState("");
  const [identified, setIdentified] = useState<Identified | null>(null);
  const [result, setResult] = useState<CheckInResponse | null>(null);

  useEffect(() => {
    let active = true;

    loadFaceRuntime((progress) => {
      if (active && progress) setLoad({ phase: "loading", progress });
    })
      .then((loaded) => {
        if (!active) return;
        setRuntime(loaded);
        setLoad({ phase: "ready" });
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setLoad({
          phase: "error",
          message:
            cause instanceof Error
              ? cause.message
              : "The face models could not be loaded.",
        });
      });

    return () => {
      active = false;
    };
  }, [loadKey]);

  useEffect(() => {
    if (phase !== "done") return;

    const timer = window.setTimeout(() => resetCheckIn(), 6000);
    return () => window.clearTimeout(timer);
  }, [phase]);

  function signOut() {
    clearSession("device");
    window.location.replace("/check-in/login");
  }

  function resetCheckIn() {
    setIdentified(null);
    setResult(null);
    setError("");
    setPhase("camera");
  }

  function selectEvent(eventId: string) {
    setIdentified((current) =>
      current ? { ...current, selectedEventId: eventId } : current,
    );
    setError("");
  }

  async function handleCaptured(frame: ImageBitmap) {
    const activeRuntime = runtime;
    const token = readSession("device")?.accessToken ?? null;
    if (!activeRuntime || !token) {
      frame.close();
      return;
    }

    setPhase("scanning");
    setError("");

    try {
      const analysis = await activeRuntime.analyze(frame, "camera");
      if (!analysis.ok) {
        setError(analysis.message);
        setPhase("camera");
        return;
      }

      URL.revokeObjectURL(analysis.previewUrl);
      const embedding = analysis.embedding;
      const response = await apiRequest<IdentifyResponse>(
        "/attendance/identify",
        {
          method: "POST",
          token,
          body: {
            embedding: Array.from(embedding.vector),
            model: embedding.model,
          },
        },
      );

      if (!response.matched) {
        setError(
          "Face not recognized. Try again or ask an admin to enroll your face.",
        );
        setPhase("camera");
        return;
      }

      setIdentified({
        embedding,
        member: response.member,
        score: response.score,
        events: response.events,
        selectedEventId: response.events[0]?.id ?? "",
      });
      setPhase("confirm");
    } catch (cause) {
      setError(messageOf(cause, "The face could not be checked. Try again."));
      setPhase("camera");
    }
  }

  async function confirmCheckIn() {
    const token = readSession("device")?.accessToken ?? null;
    if (!identified || !token) return;
    if (identified.events.length > 0 && !identified.selectedEventId) return;

    setPhase("submitting");
    setError("");

    try {
      const response = await apiRequest<CheckInResponse>("/attendance", {
        method: "POST",
        token,
        body: {
          embedding: Array.from(identified.embedding.vector),
          model: identified.embedding.model,
          eventId: identified.selectedEventId || null,
        },
      });
      setResult(response);
      setPhase("done");
    } catch (cause) {
      setError(messageOf(cause, "Could not record the check-in."));
      setPhase("confirm");
    }
  }

  const subtitle =
    phase === "confirm" || phase === "submitting"
      ? "Choose the event to check into, then confirm."
      : phase === "done"
        ? "Check-in complete."
        : "Stand in front of the camera and press Scan face.";

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="flex w-full shrink-0 items-center justify-between border-b border-line px-6 py-4 sm:px-10">
        <Link
          href="/"
          className="text-sm font-semibold tracking-tight focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
        >
          <Logo />
        </Link>
        <div className="flex items-center gap-4">
          {deviceName && (
            <span className="text-xs uppercase tracking-[0.18em] text-muted">
              {deviceName}
            </span>
          )}
          <button
            type="button"
            onClick={signOut}
            className="text-xs text-muted transition-colors hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            Sign out
          </button>
        </div>
      </header>

      <main className="flex min-h-0 w-full flex-1 flex-col items-center gap-4 px-6 py-5 sm:gap-5 sm:px-10 sm:py-6">
        <div className="flex shrink-0 flex-col items-center gap-1.5 text-center">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Check in
          </h1>
          <p className="max-w-md text-sm leading-6 text-muted">{subtitle}</p>
        </div>

        {(phase === "camera" || phase === "scanning") && (
          <div className="flex min-h-0 w-full max-w-4xl flex-1 flex-col gap-3">
            <FaceCamera
              preview={runtime ? runtime.preview : previewFace}
              onCaptured={
                runtime && phase === "camera"
                  ? (frame) => void handleCaptured(frame)
                  : undefined
              }
              captureLabel="Scan face"
              className="min-h-0 flex-1"
              frameClassName="min-h-0 flex-1"
            />

            {load.phase === "loading" && (
              <KioskProgress progress={load.progress} />
            )}

            {load.phase === "error" && (
              <div className="flex shrink-0 items-center justify-between gap-3 rounded-md border border-line bg-surface px-3 py-2.5">
                <p role="alert" className="text-xs text-danger">
                  {load.message}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setLoad({ phase: "loading", progress: null });
                    setLoadKey((key) => key + 1);
                  }}
                  className="shrink-0 rounded-md border border-line px-2.5 py-1 text-xs transition-colors hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                >
                  Retry
                </button>
              </div>
            )}

            {phase === "scanning" && (
              <p
                role="status"
                className="flex shrink-0 items-center justify-center gap-2 text-xs text-muted"
              >
                <span
                  aria-hidden
                  className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-line border-t-foreground"
                />
                Recognizing face…
              </p>
            )}

            {error && (
              <p
                role="alert"
                className="shrink-0 text-center text-sm leading-relaxed text-danger"
              >
                {error}
              </p>
            )}
          </div>
        )}

        {(phase === "confirm" || phase === "submitting") && identified && (
          <div className="flex min-h-0 w-full max-w-lg flex-1 flex-col gap-5 overflow-y-auto rounded-lg border border-line bg-surface p-5">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-muted">
                Identified member
              </p>
              <h2 className="mt-1 text-lg font-semibold tracking-tight">
                {identified.member.fullName}
              </h2>
              {identified.member.identifier && (
                <p className="mt-0.5 text-xs text-muted">
                  {identified.member.identifier}
                </p>
              )}
            </div>

            {identified.events.length === 0 ? (
              <p className="rounded-md border border-line px-3 py-4 text-center text-sm text-muted">
                No events are open right now. Confirm to check in without an
                event.
              </p>
            ) : (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-xs text-muted">
                  Choose an event
                </legend>
                {identified.events.map((event) => {
                  const selected = identified.selectedEventId === event.id;

                  return (
                    <button
                      key={event.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={phase === "submitting"}
                      onClick={() => selectEvent(event.id)}
                      className={`flex w-full items-start justify-between gap-3 rounded-md border px-3 py-2.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-60 ${
                        selected
                          ? "border-foreground bg-surface-hover"
                          : "border-line hover:bg-surface-hover"
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">
                          {event.name}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted">
                          {formatWhen(event)}
                          {event.isRepeating ? " · Repeats weekly" : ""}
                        </span>
                      </span>
                      <span
                        aria-hidden
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                          selected
                            ? "border-foreground bg-foreground"
                            : "border-line"
                        }`}
                      >
                        {selected && (
                          <span className="h-1.5 w-1.5 rounded-full bg-background" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </fieldset>
            )}

            {error && (
              <p role="alert" className="text-sm leading-relaxed text-danger">
                {error}
              </p>
            )}

            <div className="mt-auto flex flex-col gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={resetCheckIn}
                disabled={phase === "submitting"}
                className="rounded-md px-3 py-2 text-sm text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:opacity-60"
              >
                Scan another face
              </button>
              <button
                type="button"
                onClick={() => void confirmCheckIn()}
                disabled={
                  phase === "submitting" ||
                  (identified.events.length > 0 && !identified.selectedEventId)
                }
                className="rounded-md bg-foreground px-3 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40"
              >
                {phase === "submitting" ? "Recording…" : "Confirm check-in"}
              </button>
            </div>
          </div>
        )}

        {phase === "done" && result && (
          <div className="flex min-h-0 w-full max-w-lg flex-1 flex-col items-center justify-center gap-4 text-center">
            <div className="flex w-full flex-col gap-2 rounded-lg border border-line bg-surface px-5 py-8">
              <p
                className={`text-sm font-medium ${
                  result.status === "checked_in" ? "text-success" : "text-muted"
                }`}
              >
                {result.status === "checked_in"
                  ? "Checked in"
                  : "Already checked in"}
              </p>
              <h2 className="text-xl font-semibold tracking-tight">
                {result.member.fullName}
              </h2>
              <p className="text-sm text-muted">
                {result.event?.name ?? "Not Attached"}
              </p>
              <p className="text-xs tabular-nums text-muted">
                {result.status === "checked_in"
                  ? `Recorded at ${formatTime(result.checkedInAt)}`
                  : `First check-in at ${formatTime(result.checkedInAt)}`}
              </p>
            </div>

            <button
              type="button"
              onClick={resetCheckIn}
              className="rounded-md bg-foreground px-3 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              Check in next person
            </button>
          </div>
        )}
      </main>
    </div>
  );
}

function KioskProgress({ progress }: { progress: AssetProgress | null }) {
  const total = progress?.total ?? 0;
  const percent =
    progress && total > 0
      ? Math.min(100, Math.round((progress.loaded / total) * 100))
      : 0;

  return (
    <div className="flex shrink-0 flex-col gap-1.5 rounded-md border border-line bg-surface px-3 py-2.5">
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
    </div>
  );
}

function formatWhen(event: Pick<EligibleEvent, "startsAt" | "endsAt">) {
  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);
  if (Number.isNaN(start.getTime())) return "";

  const date = start.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const startTime = formatTime(start);

  if (Number.isNaN(end.getTime())) return `${date}, ${startTime}`;

  const endTime = formatTime(end);
  if (start.toDateString() === end.toDateString()) {
    return `${date}, ${startTime} – ${endTime}`;
  }

  const endDate = end.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
  });
  return `${date}, ${startTime} – ${endDate}, ${endTime}`;
}

function formatTime(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function messageOf(cause: unknown, fallback: string) {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}
