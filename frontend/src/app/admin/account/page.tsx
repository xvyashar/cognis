"use client";

import { useEffect, useState, type FormEvent } from "react";

import { apiRequest } from "@/lib/api";
import { readSession, writeSession } from "@/lib/auth/session";

const fieldClass =
  "w-full rounded-md border border-line bg-background px-3 py-2 text-sm text-foreground transition-colors placeholder:text-muted focus:border-muted focus:outline-none";

const passwordMinLength = 8;

type AdminAccount = {
  username: string;
  createdAt: string;
  updatedAt: string;
};

function messageOf(cause: unknown, fallback: string) {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}

export default function AccountPage() {
  const [account, setAccount] = useState<AdminAccount | null>(null);
  const [loadError, setLoadError] = useState("");
  const [username, setUsername] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const token = readSession("admin")?.accessToken ?? null;
    if (!token) return;

    let active = true;

    apiRequest<AdminAccount>("/admin/account", { token })
      .then((value) => {
        if (!active) return;
        setAccount(value);
        setUsername(value.username);
      })
      .catch((cause: unknown) => {
        if (active) {
          setLoadError(messageOf(cause, "Could not load the admin account."));
        }
      });

    return () => {
      active = false;
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const token = readSession("admin")?.accessToken ?? null;
    if (!token) return;

    const nextUsername = username.trim();
    if (!nextUsername) {
      setError("Enter a username.");
      return;
    }
    if (!currentPassword) {
      setError("Enter your current password.");
      return;
    }
    if (newPassword && newPassword.length < passwordMinLength) {
      setError(`The new password must be at least ${passwordMinLength} characters.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("The new passwords do not match.");
      return;
    }

    const changes: Record<string, string> = { currentPassword };
    if (account && nextUsername !== account.username) changes.username = nextUsername;
    if (newPassword) changes.newPassword = newPassword;

    if (!changes.username && !changes.newPassword) {
      setNotice("Nothing to save.");
      setError("");
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");

    try {
      const updated = await apiRequest<AdminAccount>("/admin/account", {
        method: "PATCH",
        token,
        body: changes,
      });

      writeSession("admin", { accessToken: token, label: updated.username });
      setAccount(updated);
      setUsername(updated.username);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setNotice("Account updated.");
    } catch (cause) {
      setError(messageOf(cause, "Could not save the account."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex max-w-lg flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Account</h1>
        <p className="mt-2 text-sm text-muted">
          These credentials sign you in to the admin console. The values in the
          environment only create the first account.
        </p>
      </div>

      {loadError && <p className="text-xs text-danger">{loadError}</p>}

      <form onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-muted">Username</span>
          <input
            name="username"
            required
            autoComplete="username"
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
              setError("");
              setNotice("");
            }}
            className={fieldClass}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-muted">Current password</span>
          <input
            name="currentPassword"
            type="password"
            required
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => {
              setCurrentPassword(event.target.value);
              setError("");
              setNotice("");
            }}
            className={fieldClass}
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs text-muted">New password</span>
            <input
              name="newPassword"
              type="password"
              autoComplete="new-password"
              minLength={passwordMinLength}
              placeholder="Leave empty to keep it"
              value={newPassword}
              onChange={(event) => {
                setNewPassword(event.target.value);
                setError("");
                setNotice("");
              }}
              className={fieldClass}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs text-muted">Confirm new password</span>
            <input
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => {
                setConfirmPassword(event.target.value);
                setError("");
                setNotice("");
              }}
              className={fieldClass}
            />
          </label>
        </div>

        {error && <p className="text-xs text-danger">{error}</p>}
        {notice && <p className="text-xs text-success">{notice}</p>}

        {account && (
          <p className="text-xs text-muted">
            Last updated {new Date(account.updatedAt).toLocaleString()}.
          </p>
        )}

        <div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center rounded-md bg-foreground px-3 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:opacity-60"
          >
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </form>
    </div>
  );
}
