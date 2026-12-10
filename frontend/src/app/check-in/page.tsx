"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

import { AuthGuard } from "@/components/auth-guard";
import { FaceCamera } from "@/components/face-camera";
import { Logo } from "@/components/logo";
import { clearSession, readSession } from "@/lib/auth/session";
import { previewFace } from "@/lib/face/live-preview";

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

  function signOut() {
    clearSession("device");
    window.location.replace("/check-in/login");
  }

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
