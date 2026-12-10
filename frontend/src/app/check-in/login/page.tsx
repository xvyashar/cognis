"use client";

import { useState, type FormEvent } from "react";

import { AuthPage } from "@/components/auth-page";
import { apiRequest } from "@/lib/api";
import { writeSession } from "@/lib/auth/session";

const fieldClass =
  "w-full rounded-md border border-line bg-background px-3 py-2 font-mono text-sm text-foreground transition-colors placeholder:font-sans placeholder:text-muted focus:border-muted focus:outline-none";

type DeviceSession = {
  accessToken: string;
  device: { id: string; name: string };
};

export default function DeviceLoginPage() {
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setError("");

    try {
      const session = await apiRequest<DeviceSession>("/auth/device/login", {
        method: "POST",
        body: { token: token.trim() },
      });

      writeSession("device", {
        accessToken: session.accessToken,
        label: session.device.name,
      });
      window.location.replace("/check-in");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not sign in.",
      );
      setSubmitting(false);
    }
  }

  return (
    <AuthPage
      title="Device sign in"
      description="Enter the access token issued for this device in the admin console."
    >
      <form
        method="post"
        onSubmit={submit}
        className="flex flex-col gap-4"
      >
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-muted">Access token</span>
          <input
            name="token"
            required
            autoComplete="off"
            autoFocus
            spellCheck={false}
            placeholder="cgn_…"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            className={fieldClass}
          />
        </label>

        {error && <p className="text-xs text-danger">{error}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="mt-2 inline-flex items-center justify-center rounded-md bg-foreground px-3 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:opacity-60"
        >
          {submitting ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </AuthPage>
  );
}
