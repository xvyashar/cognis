"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";

import { apiRequest, type Paginated } from "@/lib/api";
import { readSession } from "@/lib/auth/session";
import { ConfirmDialog } from "../_components/confirm-dialog";
import { PlusIcon, RotateIcon, XIcon } from "../_components/icons";
import { Pagination } from "../_components/pagination";
import { RowActions } from "../_components/row-actions";
import {
  formatTimestamp,
  formatValidity,
  isTokenExpired,
  nowMs,
  validityLimits,
  type Device,
  type IssuedDeviceToken,
} from "../_lib/devices";

const fieldClass =
  "w-full rounded-md border border-line bg-background px-3 py-2 text-sm text-foreground transition-colors placeholder:text-muted focus:border-muted focus:outline-none";

const emptyForm = { name: "", description: "", validityDays: "30" };

const clockIntervalMs = 60_000;

type IssuedToken = { name: string; token: string };

function subscribeToClock(onChange: () => void) {
  const id = setInterval(onChange, clockIntervalMs);
  return () => clearInterval(id);
}

function getServerNow() {
  return null;
}

function adminToken() {
  return readSession("admin")?.accessToken ?? null;
}

function messageOf(cause: unknown, fallback: string) {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}

export default function DevicesPage() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [actionError, setActionError] = useState("");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const cursor = cursors[cursors.length - 1] ?? null;
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [issuedToken, setIssuedToken] = useState<IssuedToken | null>(null);
  const now = useSyncExternalStore(subscribeToClock, nowMs, getServerNow);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Device | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const timeout = setTimeout(() => {
      const next = query.trim();
      if (next === debouncedQuery) return;
      setLoading(true);
      setDebouncedQuery(next);
      setCursors([null]);
    }, 300);
    return () => clearTimeout(timeout);
  }, [query, debouncedQuery]);

  useEffect(() => {
    const token = adminToken();
    if (!token) return;

    let active = true;

    const params = new URLSearchParams();
    if (cursor) params.set("cursor", cursor);
    if (debouncedQuery) params.set("q", debouncedQuery);
    const queryString = params.toString();

    apiRequest<Paginated<Device>>(
      `/devices${queryString ? `?${queryString}` : ""}`,
      { token },
    )
      .then((page) => {
        if (!active) return;
        setDevices(page.items);
        setNextCursor(page.nextCursor);
        setLoadError("");
      })
      .catch((cause: unknown) => {
        if (active) {
          setLoadError(messageOf(cause, "Could not load devices."));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadKey, cursor, debouncedQuery]);

  async function removeDevice(id: string) {
    const token = adminToken();
    if (!token) return;

    setActionError("");

    try {
      await apiRequest<void>(`/devices/${id}`, { method: "DELETE", token });
      setDevices((current) => current.filter((device) => device.id !== id));
    } catch (cause) {
      setActionError(messageOf(cause, "Could not delete the device."));
    }
  }

  async function issueToken(device: Device) {
    const token = adminToken();
    if (!token) return;

    setActionError("");

    try {
      const issued = await apiRequest<IssuedDeviceToken>(
        `/devices/${device.id}/token`,
        { method: "POST", token },
      );

      setDevices((current) =>
        current.map((entry) =>
          entry.id === issued.device.id ? issued.device : entry,
        ),
      );
      setIssuedToken({ name: issued.device.name, token: issued.accessToken });
    } catch (cause) {
      setActionError(messageOf(cause, "Could not issue a new token."));
    }
  }

  function openAddDialog() {
    setEditingId(null);
    setForm(emptyForm);
    setFormError("");
    showDialog();
  }

  function openEditDialog(device: Device) {
    setEditingId(device.id);
    setForm({
      name: device.name,
      description: device.description,
      validityDays: String(device.tokenValidityDays),
    });
    setFormError("");
    showDialog();
  }

  function showDialog() {
    dialogRef.current?.showModal();
    dialogRef.current
      ?.querySelector<HTMLInputElement>('input[name="deviceName"]')
      ?.focus();
  }

  function closeDialog() {
    dialogRef.current?.close();
  }

  function updateField(field: keyof typeof emptyForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setFormError("");
  }

  async function submitDevice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const token = adminToken();
    if (!token) return;

    const name = form.name.trim();
    if (!name) {
      setFormError("Enter the device's name.");
      return;
    }

    const validityDays = Number(form.validityDays);
    if (
      !Number.isInteger(validityDays) ||
      validityDays < validityLimits.min ||
      validityDays > validityLimits.max
    ) {
      setFormError(
        `Validity must be a whole number of days between ${validityLimits.min} and ${validityLimits.max}.`,
      );
      return;
    }

    const values = {
      name,
      description: form.description.trim(),
      tokenValidityDays: validityDays,
    };

    setSubmitting(true);
    setFormError("");

    try {
      if (editingId) {
        const updated = await apiRequest<Device>(`/devices/${editingId}`, {
          method: "PATCH",
          token,
          body: values,
        });

        setDevices((current) =>
          current.map((device) =>
            device.id === updated.id ? updated : device,
          ),
        );
      } else {
        const issued = await apiRequest<IssuedDeviceToken>("/devices", {
          method: "POST",
          token,
          body: values,
        });

        setDevices((current) => [issued.device, ...current]);
        setIssuedToken({ name: issued.device.name, token: issued.accessToken });
      }

      setQuery("");
      dialogRef.current?.close();
    } catch (cause) {
      setFormError(messageOf(cause, "Could not save the device."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Devices</h1>
          <p className="mt-2 text-sm text-muted">
            Manage the cameras that submit attendance and their access tokens.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddDialog}
          className="inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-md bg-foreground px-3 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground sm:w-auto"
        >
          <PlusIcon />
          Add device
        </button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <label className="relative w-full sm:max-w-xs">
          <span className="sr-only">Search devices</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search name or description"
            autoComplete="off"
            className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-foreground transition-colors placeholder:text-muted focus:border-muted focus:outline-none"
          />
        </label>
        <p className="text-xs text-muted">
          {devices.length} shown
        </p>
      </div>

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-3">
          <p className="text-xs text-danger">{loadError}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setReloadKey((key) => key + 1);
            }}
            className="rounded-md border border-line px-2.5 py-1 text-xs text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            Retry
          </button>
        </div>
      )}

      {actionError && <p className="text-xs text-danger">{actionError}</p>}

      {loading ? (
        <p className="py-12 text-center text-sm text-muted">Loading devices…</p>
      ) : devices.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted">
          No devices yet. Add your first device to get started.
        </p>
      ) : devices.length === 0 && debouncedQuery ? (
        <p className="py-12 text-center text-sm text-muted">
          No devices match “{query}”.
        </p>
      ) : (
        <>
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                  <th className="pb-3 font-medium">Device</th>
                  <th className="pb-3 font-medium">Description</th>
                  <th className="pb-3 font-medium">Token validity</th>
                  <th className="pb-3 font-medium">Token</th>
                  <th className="pb-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {devices.map((device) => (
                  <tr
                    key={device.id}
                    className="border-b border-line/60 transition-colors last:border-0 hover:bg-surface-hover/40"
                  >
                    <td className="py-4 pr-4 font-medium">{device.name}</td>
                    <td className="py-4 pr-4">
                      <p className="max-w-[240px] truncate text-muted">
                        {device.description}
                      </p>
                    </td>
                    <td className="py-4 pr-4 text-muted">
                      {formatValidity(device.tokenValidityDays)}
                    </td>
                    <td className="py-4 pr-4">
                      <TokenCell device={device} now={now} />
                    </td>
                    <td className="py-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <TokenAction
                          device={device}
                          now={now}
                          onIssue={() => void issueToken(device)}
                        />
                        <RowActions
                          label={device.name}
                          onEdit={() => openEditDialog(device)}
                          onDelete={() => setPendingDelete(device)}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="flex flex-col gap-3 lg:hidden">
            {devices.map((device) => (
              <li
                key={device.id}
                className="rounded-lg border border-line bg-surface p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{device.name}</p>
                    {device.description && (
                      <p className="mt-0.5 text-xs text-muted">
                        {device.description}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-muted">
                      Token valid for {formatValidity(device.tokenValidityDays)}
                    </p>
                  </div>
                  <RowActions
                    label={device.name}
                    onEdit={() => openEditDialog(device)}
                    onDelete={() => setPendingDelete(device)}
                  />
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <TokenCell device={device} now={now} />
                  <TokenAction
                    device={device}
                    now={now}
                    onIssue={() => void issueToken(device)}
                  />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {!loading && (
        <Pagination
          hasPrevious={cursors.length > 1}
          hasNext={nextCursor !== null}
          loading={loading}
          onPrevious={() => {
            if (cursors.length <= 1) return;
            setLoading(true);
            setCursors((current) => current.slice(0, -1));
          }}
          onNext={() => {
            if (!nextCursor) return;
            setLoading(true);
            setCursors((current) => [...current, nextCursor]);
          }}
        />
      )}

      <dialog
        ref={dialogRef}
        onClose={() => {
          setForm(emptyForm);
          setFormError("");
          setEditingId(null);
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current) dialogRef.current?.close();
        }}
        aria-labelledby="device-dialog-title"
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-lg border border-line bg-surface p-0 text-foreground backdrop:bg-black/70"
      >
        <form onSubmit={submitDevice}>
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div>
              <h2 id="device-dialog-title" className="text-sm font-semibold">
                {editingId ? "Edit device" : "Add device"}
              </h2>
              <p className="mt-1 text-xs text-muted">
                {editingId
                  ? "Validity applies from the last token issue."
                  : "A token is issued when the device is saved."}
              </p>
            </div>
            <button
              type="button"
              onClick={closeDialog}
              aria-label="Close"
              className="-mr-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              <XIcon />
            </button>
          </div>

          <div className="flex flex-col gap-4 px-5 py-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-muted">Name</span>
              <input
                name="deviceName"
                required
                autoComplete="off"
                placeholder="Front desk kiosk"
                value={form.name}
                onChange={(event) => updateField("name", event.target.value)}
                className={fieldClass}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-muted">Description</span>
              <textarea
                name="description"
                rows={3}
                placeholder="Where the device is installed"
                value={form.description}
                onChange={(event) =>
                  updateField("description", event.target.value)
                }
                className={fieldClass}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-muted">
                Access token validity (days)
              </span>
              <input
                name="validityDays"
                type="number"
                required
                min={validityLimits.min}
                max={validityLimits.max}
                step={1}
                inputMode="numeric"
                value={form.validityDays}
                onChange={(event) =>
                  updateField("validityDays", event.target.value)
                }
                className={fieldClass}
              />
            </label>
            {formError && <p className="text-xs text-danger">{formError}</p>}
          </div>

          <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
            <button
              type="button"
              onClick={closeDialog}
              className="rounded-md px-3 py-1.5 text-sm text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-foreground px-3 py-1.5 text-sm font-medium text-background transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:opacity-60"
            >
              {submitting
                ? "Saving…"
                : editingId
                  ? "Save changes"
                  : "Add device"}
            </button>
          </div>
        </form>
      </dialog>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={`Delete ${pendingDelete?.name ?? "device"}?`}
        description="The device's access token stops working and it can no longer submit attendance."
        confirmLabel="Delete device"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) void removeDevice(pendingDelete.id);
          setPendingDelete(null);
        }}
      />

      <IssuedTokenDialog
        issued={issuedToken}
        onClose={() => setIssuedToken(null)}
      />
    </div>
  );
}

function TokenCell({
  device,
  now,
}: {
  device: Device;
  now: number | null;
}) {
  const expired = isTokenExpired(device, now);
  const expiresAt = formatTimestamp(device.tokenExpiresAt);

  return (
    <div className="flex flex-col gap-0.5">
      <code className="font-mono text-xs">{device.tokenPreview}</code>
      <span className={`text-xs ${expired ? "text-danger" : "text-muted"}`}>
        {expired ? "Expired" : "Expires"} {expiresAt}
      </span>
    </div>
  );
}

function TokenAction({
  device,
  now,
  onIssue,
}: {
  device: Device;
  now: number | null;
  onIssue: () => void;
}) {
  const expired = isTokenExpired(device, now);
  const label = expired ? "Re-generate" : "Rotate";

  return (
    <button
      type="button"
      onClick={onIssue}
      title={
        expired
          ? "Issue a fresh token for this device"
          : "Rotate the token and restart its lifetime"
      }
      aria-label={`${label} access token for ${device.name}`}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-line px-2 py-1 text-xs text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
    >
      <RotateIcon className="h-3.5 w-3.5" />
      {label}
    </button>
  );
}

function IssuedTokenDialog({
  issued,
  onClose,
}: {
  issued: IssuedToken | null;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (issued && !dialog.open) {
      setCopied(false);
      dialog.showModal();
    }
    if (!issued && dialog.open) dialog.close();
  }, [issued]);

  async function copyToken() {
    if (!issued) return;

    try {
      await navigator.clipboard.writeText(issued.token);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
      aria-labelledby="issued-token-title"
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-lg border border-line bg-surface p-0 text-foreground backdrop:bg-black/70"
    >
      <div className="flex flex-col gap-3 px-5 py-4">
        <h2 id="issued-token-title" className="text-sm font-semibold">
          Access token for {issued?.name ?? "device"}
        </h2>
        <p className="text-xs text-muted">
          Copy it now and enter it on the device. It is not shown again.
        </p>
        <code className="break-all rounded-md border border-line bg-background px-3 py-2 font-mono text-xs">
          {issued?.token}
        </code>
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => void copyToken()}
            className="rounded-md border border-line px-3 py-1.5 text-sm text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            {copied ? "Copied" : "Copy token"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-foreground px-3 py-1.5 text-sm font-medium text-background transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            Done
          </button>
        </div>
      </div>
    </dialog>
  );
}
