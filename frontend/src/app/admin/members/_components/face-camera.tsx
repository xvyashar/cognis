"use client";

import { useEffect, useRef, useState } from "react";

import { FACE_LIVE_INTERVAL_MS } from "@/lib/face/config";
import {
  detectLiveFace,
  startLiveTracking,
  stopLiveTracking,
  type LiveFaceBox,
} from "@/lib/face/enroll";
import { canvasFromVideo } from "@/lib/face/source";

type CameraState = "starting" | "ready" | "error";

export function FaceCamera({
  onCaptured,
}: {
  onCaptured: (canvas: HTMLCanvasElement) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<CameraState>("starting");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;

    async function start() {
      if (!window.isSecureContext) {
        setState("error");
        setMessage("Camera access needs HTTPS or localhost. Upload a photo instead.");
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setState("error");
        setMessage("This browser does not offer camera access. Upload a photo instead.");
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        const video = videoRef.current;
        if (!video) return;

        video.srcObject = stream;
        await video.play().catch(() => undefined);
        if (!cancelled) setState("ready");
      } catch (error) {
        if (cancelled) return;
        setState("error");
        setMessage(cameraErrorMessage(error));
      }
    }

    void start();

    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    if (state !== "ready") return;

    let stopped = false;
    let frame = 0;
    let lastRun = 0;
    let timestamp = 0;

    const tick = (now: number) => {
      if (stopped) return;
      frame = requestAnimationFrame(tick);
      if (now - lastRun < FACE_LIVE_INTERVAL_MS) return;
      lastRun = now;

      const video = videoRef.current;
      const overlay = overlayRef.current;
      if (!video || !overlay) return;

      // MediaPipe needs strictly increasing timestamps for video frames.
      timestamp = Math.max(timestamp + 1, Math.round(now));
      drawFaceBox(overlay, video, detectLiveFace(video, timestamp));
    };

    void startLiveTracking()
      .catch(() => undefined)
      .then(() => {
        if (!stopped) frame = requestAnimationFrame(tick);
      });

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      void stopLiveTracking().catch(() => undefined);
    };
  }, [state]);

  async function capture() {
    const video = videoRef.current;
    if (!video || state !== "ready") return;

    try {
      onCaptured(await canvasFromVideo(video));
    } catch (error) {
      setState("error");
      setMessage(error instanceof Error ? error.message : "Could not read the camera frame.");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="relative aspect-square overflow-hidden rounded-lg border border-line bg-black">
        <video
          ref={videoRef}
          muted
          playsInline
          className="h-full w-full -scale-x-100 object-cover"
        />
        <canvas
          ref={overlayRef}
          aria-hidden
          className="pointer-events-none absolute inset-0 h-full w-full -scale-x-100"
        />
        {state === "starting" && (
          <p className="absolute inset-0 grid place-items-center text-xs text-muted">
            Starting camera…
          </p>
        )}
        {state === "error" && (
          <p className="absolute inset-0 grid place-items-center px-6 text-center text-xs leading-relaxed text-muted">
            {message}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={capture}
        disabled={state !== "ready"}
        className="rounded-md bg-foreground px-3 py-1.5 text-sm font-medium text-background transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40"
      >
        Take photo
      </button>
    </div>
  );
}

function drawFaceBox(
  canvas: HTMLCanvasElement,
  video: HTMLVideoElement,
  box: LiveFaceBox | null,
) {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const { width: boxWidth, height: boxHeight } = canvas.getBoundingClientRect();
  const width = Math.round(boxWidth * ratio);
  const height = Math.round(boxHeight * ratio);

  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  const context = canvas.getContext("2d");
  if (!context) return;

  context.clearRect(0, 0, width, height);
  if (!box || !video.videoWidth || !video.videoHeight) return;

  // The preview is object-cover, so map source pixels through the same
  // uniform scale and centring offsets the browser picks.
  const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
  const offsetX = (width - video.videoWidth * scale) / 2;
  const offsetY = (height - video.videoHeight * scale) / 2;

  const x = offsetX + box.x * scale;
  const y = offsetY + box.y * scale;
  const side = box.size * scale;

  // A white outline alone disappears on a bright frame; the halo keeps it
  // readable against skin, walls and windows alike.
  context.lineWidth = Math.max(4, 4 * ratio);
  context.strokeStyle = "rgba(0, 0, 0, 0.35)";
  context.strokeRect(x, y, side, side);

  context.lineWidth = Math.max(2, 2 * ratio);
  context.strokeStyle = "rgba(255, 255, 255, 0.9)";
  context.strokeRect(x, y, side, side);
}

function cameraErrorMessage(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError") {
      return "Camera permission was blocked. Allow access in the browser or upload a photo.";
    }
    if (error.name === "NotFoundError") {
      return "No camera was found on this device. Upload a photo instead.";
    }
    if (error.name === "NotReadableError") {
      return "Another app is using the camera. Close it or upload a photo.";
    }
  }

  return "The camera could not be started. Upload a photo instead.";
}
