"use client";

import Link from "next/link";

import { FaceCamera } from "@/components/face-camera";
import { Logo } from "@/components/logo";
import { previewFace } from "@/lib/face/live-preview";

export default function CheckInPage() {
  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="flex w-full shrink-0 items-center justify-between border-b border-line px-6 py-4 sm:px-10">
        <Link
          href="/"
          className="text-sm font-semibold tracking-tight focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
        >
          <Logo />
        </Link>
        <span className="text-xs uppercase tracking-[0.18em] text-muted">
          Check-in
        </span>
      </header>

      <main className="flex min-h-0 w-full flex-1 flex-col items-center gap-4 px-6 py-5 sm:gap-5 sm:px-10 sm:py-6">
        <div className="flex shrink-0 flex-col items-center gap-1.5 text-center">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Check in
          </h1>
          <p className="max-w-md text-sm leading-6 text-muted">
            Stand in front of the camera and hold still until the square settles
            on your face.
          </p>
        </div>

        <FaceCamera
          preview={previewFace}
          className="min-h-0 w-full max-w-4xl flex-1"
          frameClassName="min-h-0 flex-1"
        />
      </main>
    </div>
  );
}
