"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  apiRequest,
  fetchAllPages,
  type Paginated,
} from "@/lib/api";
import { readSession } from "@/lib/auth/session";
import { ConfirmDialog } from "../_components/confirm-dialog";
import { DateTimePicker } from "../_components/date-time-picker";
import { DownloadIcon, XIcon } from "../_components/icons";
import { Pagination } from "../_components/pagination";
import { RowActions } from "../_components/row-actions";
import {
  formatDateTime,
  fromLocalDateTimeValue,
  toLocalDateTimeValue,
} from "../_lib/datetime";

const NOT_ATTACHED = "not-attached";

const fieldClass =
  "w-full rounded-md border border-line bg-background px-3 py-2 text-sm text-foreground transition-colors placeholder:text-muted focus:border-muted focus:outline-none";

type ApiAttendance = {
  id: string;
  eventId: string | null;
  eventName: string;
  deviceId: string | null;
  deviceName: string;
  memberId: string;
  memberName: string;
  memberIdentifier: string;
  memberEmail: string;
  checkedInAt: string;
  similarityScore: number;
  source: string;
};

type ApiEvent = {
  id: string;
  name: string;
};

type ApiDevice = {
  id: string;
  name: string;
};

type AttendanceLog = Omit<ApiAttendance, "checkedInAt"> & {
  checkedInAt: string;
};

function adminToken() {
  return readSession("admin")?.accessToken ?? null;
}

function messageOf(cause: unknown, fallback: string) {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}

function toEndOfMinuteIso(value: string) {
  const iso = fromLocalDateTimeValue(value);
  return iso ? new Date(Date.parse(iso) + 59_999).toISOString() : "";
}

function attendanceFilterParams(options: {
  q: string;
  tags: string[];
  from: string;
  to: string;
}) {
  const params = new URLSearchParams();
  if (options.q) params.set("q", options.q);
  if (options.tags.length > 0) params.set("tags", options.tags.join(","));
  if (options.from) {
    const fromIso = fromLocalDateTimeValue(options.from);
    if (fromIso) params.set("from", fromIso);
  }
  if (options.to) {
    const toIso = toEndOfMinuteIso(options.to);
    if (toIso) params.set("to", toIso);
  }
  return params;
}

/**
 * Escapes a CSV cell and neutralises values a spreadsheet would treat as a
 * formula, so exports of member-supplied strings stay inert when opened.
 */
function csvCell(value: string) {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;

  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export default function AttendanceLogsPage() {
  const [logs, setLogs] = useState<AttendanceLog[]>([]);
  const [events, setEvents] = useState<ApiEvent[]>([]);
  const [devices, setDevices] = useState<ApiDevice[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const cursor = cursors[cursors.length - 1] ?? null;
  const [editing, setEditing] = useState<AttendanceLog | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AttendanceLog | null>(
    null,
  );
  const [formEventId, setFormEventId] = useState("");
  const [formDeviceId, setFormDeviceId] = useState("");
  const [formCheckedInAt, setFormCheckedInAt] = useState("");
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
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

    Promise.all([
      fetchAllPages<ApiEvent>("/events", { token }),
      fetchAllPages<ApiDevice>("/devices", { token }),
    ])
      .then(([eventList, deviceList]) => {
        if (!active) return;
        setEvents(eventList.map((event) => ({ id: event.id, name: event.name })));
        setDevices(
          deviceList.map((device) => ({ id: device.id, name: device.name })),
        );
      })
      .catch((cause: unknown) => {
        if (active) {
          setLoadError(messageOf(cause, "Could not load attendance filters."));
        }
      });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  useEffect(() => {
    const token = adminToken();
    if (!token) return;

    let active = true;

    const params = attendanceFilterParams({
      q: debouncedQuery,
      tags: selectedTags,
      from,
      to,
    });
    if (cursor) params.set("cursor", cursor);
    const queryString = params.toString();

    apiRequest<Paginated<ApiAttendance>>(
      `/attendance${queryString ? `?${queryString}` : ""}`,
      { token },
    )
      .then((page) => {
        if (!active) return;
        setLogs(
          page.items.map((row) => ({
            ...row,
            checkedInAt: toLocalDateTimeValue(row.checkedInAt),
          })),
        );
        setNextCursor(page.nextCursor);
        setLoadError("");
      })
      .catch((cause: unknown) => {
        if (active) {
          setLoadError(messageOf(cause, "Could not load attendance logs."));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadKey, cursor, debouncedQuery, selectedTags, from, to]);

  const hasFilters =
    query.trim() !== "" || selectedTags.length > 0 || from !== "" || to !== "";

  function toggleTag(id: string) {
    setLoading(true);
    setCursors([null]);
    setSelectedTags((current) =>
      current.includes(id)
        ? current.filter((tag) => tag !== id)
        : [...current, id],
    );
  }

  function clearFilters() {
    if (hasFilters) {
      setLoading(true);
      setCursors([null]);
    }
    setQuery("");
    setSelectedTags([]);
    setFrom("");
    setTo("");
  }

  function openEdit(log: AttendanceLog) {
    setEditing(log);
    setFormEventId(log.eventId ?? "");
    setFormDeviceId(log.deviceId ?? "");
    setFormCheckedInAt(log.checkedInAt);
    setFormError("");
    dialogRef.current?.showModal();
  }

  async function removeLog(id: string) {
    const token = adminToken();
    if (!token) return;

    setActionError("");

    try {
      await apiRequest<void>(`/attendance/${id}`, { method: "DELETE", token });
      setLogs((current) => current.filter((log) => log.id !== id));
    } catch (cause) {
      setActionError(messageOf(cause, "Could not delete the attendance log."));
    }
  }

  function closeEdit() {
    dialogRef.current?.close();
  }

  async function submitEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || !editing) return;

    const token = adminToken();
    if (!token) return;

    if (!formCheckedInAt) {
      setFormError("Choose a check-in date and time.");
      return;
    }

    const checkedInAt = fromLocalDateTimeValue(formCheckedInAt);
    if (!checkedInAt) {
      setFormError("Choose a valid check-in date and time.");
      return;
    }

    setSubmitting(true);
    setFormError("");

    try {
      const updated = await apiRequest<ApiAttendance>(
        `/attendance/${editing.id}`,
        {
          method: "PATCH",
          token,
          body: {
            eventId: formEventId || null,
            deviceId: formDeviceId || null,
            checkedInAt,
          },
        },
      );
      const row: AttendanceLog = {
        ...updated,
        checkedInAt: toLocalDateTimeValue(updated.checkedInAt),
      };
      setLogs((current) =>
        current
          .map((log) => (log.id === row.id ? row : log))
          .sort((a, b) => b.checkedInAt.localeCompare(a.checkedInAt)),
      );
      dialogRef.current?.close();
    } catch (cause) {
      setFormError(messageOf(cause, "Could not save the attendance log."));
    } finally {
      setSubmitting(false);
    }
  }

  async function exportReport() {
    const token = adminToken();
    if (!token || exporting) return;

    setExporting(true);
    setActionError("");

    try {
      const params = attendanceFilterParams({
        q: debouncedQuery,
        tags: selectedTags,
        from,
        to,
      });
      const queryString = params.toString();
      const rows = await fetchAllPages<ApiAttendance>(
        `/attendance${queryString ? `?${queryString}` : ""}`,
        { token },
      );
      if (rows.length === 0) return;

      const header = [
        "Member",
        "Identifier",
        "Email",
        "Event",
        "Device",
        "Checked in",
      ];
      const lines = rows.map((log) => [
        log.memberName,
        log.memberIdentifier,
        log.memberEmail,
        log.eventName,
        log.deviceName,
        formatDateTime(toLocalDateTimeValue(log.checkedInAt)),
      ]);

      const csv = [header, ...lines]
        .map((row) => row.map(csvCell).join(","))
        .join("\r\n");
      const url = URL.createObjectURL(
        new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }),
      );
      const link = document.createElement("a");

      link.href = url;
      link.download = `attendance-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (cause) {
      setActionError(
        messageOf(cause, "Could not export the attendance logs."),
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Attendance Logs
          </h1>
          <p className="mt-2 text-sm text-muted">
            Review check-ins across events and export them.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void exportReport()}
          disabled={exporting}
          className="inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-md bg-foreground px-3 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:pointer-events-none disabled:opacity-40 sm:w-auto"
        >
          <DownloadIcon />
          {exporting ? "Exporting…" : "Export report"}
        </button>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="relative w-full sm:max-w-xs">
            <span className="sr-only">Search members</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name, ID or email"
              autoComplete="off"
              className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-foreground transition-colors placeholder:text-muted focus:border-muted focus:outline-none"
            />
          </label>
          <p className="text-xs text-muted">
            {logs.length} shown
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            ...events.map((event) => ({ id: event.id, name: event.name })),
            { id: NOT_ATTACHED, name: "Not Attached" },
          ].map((tag) => {
            const selected = selectedTags.includes(tag.id);

            return (
              <button
                key={tag.id}
                type="button"
                aria-pressed={selected}
                onClick={() => toggleTag(tag.id)}
                className={`rounded-md border px-2 py-1 text-xs transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                  selected
                    ? "border-foreground bg-foreground text-background"
                    : "border-line text-muted hover:bg-surface-hover hover:text-foreground"
                }`}
              >
                {tag.name}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-end">
            <div className="flex w-full flex-col gap-1.5 sm:w-72">
              <span className="text-xs text-muted">From</span>
              <DateTimePicker
                value={from}
                onChange={(value) => {
                  setLoading(true);
                  setCursors([null]);
                  setFrom(value);
                  if (value && to && value > to) setTo(value);
                }}
                placeholder="Any time"
                ariaLabel="Checked in from"
              />
            </div>
            <div className="flex w-full flex-col gap-1.5 sm:w-72">
              <span className="text-xs text-muted">To</span>
              <DateTimePicker
                value={to}
                onChange={(value) => {
                  setLoading(true);
                  setCursors([null]);
                  setTo(value);
                  if (value && from && value < from) setFrom(value);
                }}
                placeholder="Any time"
                ariaLabel="Checked in to"
                defaultTime="23:59"
              />
            </div>
          </div>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="self-start rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground sm:self-auto"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {actionError && <p className="text-xs text-danger">{actionError}</p>}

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

      {loading ? (
        <p className="py-12 text-center text-sm text-muted">
          Loading attendance logs…
        </p>
      ) : logs.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted">
          No check-ins yet. Checked-in members will appear here.
        </p>
      ) : logs.length === 0 && hasFilters ? (
        <p className="py-12 text-center text-sm text-muted">
          No logs match the current filters.
        </p>
      ) : (
        <>
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[680px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                  <th className="pb-3 font-medium">Member</th>
                  <th className="pb-3 font-medium">Event</th>
                  <th className="pb-3 font-medium">Device</th>
                  <th className="pb-3 font-medium">Checked in</th>
                  <th className="pb-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr
                    key={log.id}
                    className="border-b border-line/60 transition-colors last:border-0 hover:bg-surface-hover/40"
                  >
                    <td className="py-4 pr-4">
                      <p className="font-medium">{log.memberName}</p>
                      {log.memberIdentifier && (
                        <p className="mt-0.5 text-xs text-muted">
                          {log.memberIdentifier}
                        </p>
                      )}
                    </td>
                    <td className="py-4 pr-4">{log.eventName}</td>
                    <td className="py-4 pr-4">{log.deviceName || "—"}</td>
                    <td className="py-4 tabular-nums">
                      {formatDateTime(log.checkedInAt)}
                    </td>
                    <td className="py-4 text-right">
                      <RowActions
                        label={`check-in for ${log.memberName}`}
                        onEdit={() => openEdit(log)}
                        onDelete={() => setPendingDelete(log)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="flex flex-col gap-3 lg:hidden">
            {logs.map((log) => (
              <li
                key={log.id}
                className="rounded-lg border border-line bg-surface p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{log.memberName}</p>
                    {log.memberIdentifier && (
                      <p className="mt-0.5 truncate text-xs text-muted">
                        {log.memberIdentifier}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-muted">{log.eventName}</p>
                    <p className="mt-1 text-xs text-muted">
                      Device: {log.deviceName || "—"}
                    </p>
                    <p className="mt-2 text-xs tabular-nums text-muted">
                      {formatDateTime(log.checkedInAt)}
                    </p>
                  </div>
                  <RowActions
                    label={`check-in for ${log.memberName}`}
                    onEdit={() => openEdit(log)}
                    onDelete={() => setPendingDelete(log)}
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
          setEditing(null);
          setFormEventId("");
          setFormDeviceId("");
          setFormCheckedInAt("");
          setFormError("");
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current) dialogRef.current?.close();
        }}
        aria-labelledby="attendance-dialog-title"
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-hidden rounded-lg border border-line bg-surface p-0 text-foreground backdrop:bg-black/70"
      >
        <form
          onSubmit={submitEdit}
          className="flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col"
        >
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div>
              <h2 id="attendance-dialog-title" className="text-sm font-semibold">
                Edit attendance log
              </h2>
              <p className="mt-1 text-xs text-muted">
                Change the event, device or check-in time for{" "}
                {editing?.memberName}.
              </p>
            </div>
            <button
              type="button"
              onClick={closeEdit}
              aria-label="Close"
              className="-mr-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              <XIcon />
            </button>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-muted">Event</span>
              <select
                value={formEventId}
                onChange={(event) => {
                  setFormEventId(event.target.value);
                  setFormError("");
                }}
                className={fieldClass}
              >
                <option value="">Not Attached</option>
                {events.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-muted">Device</span>
              <select
                value={formDeviceId}
                onChange={(event) => {
                  setFormDeviceId(event.target.value);
                  setFormError("");
                }}
                className={fieldClass}
              >
                <option value="">None</option>
                {devices.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted">Checked in</span>
              <DateTimePicker
                value={formCheckedInAt}
                onChange={(value) => {
                  setFormCheckedInAt(value);
                  setFormError("");
                }}
                placeholder="Choose date and time"
                ariaLabel="Checked in date and time"
              />
            </div>
          </div>

          {formError && (
            <p className="px-5 pt-3 text-xs text-danger">{formError}</p>
          )}

          <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
            <button
              type="button"
              onClick={closeEdit}
              className="rounded-md px-3 py-1.5 text-sm text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-foreground px-3 py-1.5 text-sm font-medium text-background transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:opacity-60"
            >
              {submitting ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
      </dialog>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={`Delete check-in for ${pendingDelete?.memberName ?? "member"}?`}
        description="The attendance log is removed permanently. This cannot be undone."
        confirmLabel="Delete log"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) void removeLog(pendingDelete.id);
          setPendingDelete(null);
        }}
      />
    </div>
  );
}
