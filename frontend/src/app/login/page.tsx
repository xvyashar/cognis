"use client";

import { useState, type FormEvent } from "react";

import { AuthPage } from "@/components/auth-page";
import { apiRequest } from "@/lib/api";
import { writeSession } from "@/lib/auth/session";

const fieldClass =
  "w-full rounded-md border border-line bg-background px-3 py-2 text-sm text-foreground transition-colors placeholder:text-muted focus:border-muted focus:outline-none";

type AdminSession = {
  accessToken: string;
  user: { role: "admin"; username: string };
};

export default function AdminLoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setError("");

    try {
      const session = await apiRequest<AdminSession>("/auth/admin/login", {
        method: "POST",
        body: { username: username.trim(), password },
      });

      writeSession("admin", {
        accessToken: session.accessToken,
        label: session.user.username,
      });
      window.location.replace("/admin");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not sign in.",
      );
      setSubmitting(false);
    }
  }

  return (
    <AuthPage
      title="Admin sign in"
      description="Only the administrator account can open the admin console."
    >
      <form
        method="post"
        onSubmit={submit}
        className="flex flex-col gap-4"
      >
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-muted">Username</span>
          <input
            name="username"
            required
            autoComplete="username"
            autoFocus
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            className={fieldClass}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-muted">Password</span>
          <input
            name="password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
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
