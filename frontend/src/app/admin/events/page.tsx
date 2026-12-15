"use client";

import {
  useEffect,
  useMemo,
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
import {
  CalendarIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PlusIcon,
  XIcon,
} from "../_components/icons";
import { Pagination } from "../_components/pagination";
import { RowActions } from "../_components/row-actions";
import type { AdminEvent } from "../_data/events";
import type { Member } from "../_data/members";
import {
  formatDatePart,
  formatFullDate,
  formatTimeRange,
  fromLocalDateTimeValue,
  hours,
  isoWeekdays,
  longMonths,
  minutes,
  pad,
  parseDateTime,
  toDateTimeValue,
  toLocalDateTimeValue,
  weekdayOf,
} from "../_lib/datetime";

type ApiEvent = Omit<AdminEvent, "startsAt" | "endsAt"> & {
  startsAt: string;
  endsAt: string;
  createdAt: string;
  updatedAt: string;
};

function adminToken() {
  return readSession("admin")?.accessToken ?? null;
}

function messageOf(cause: unknown, fallback: string) {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}

function toEventRow(event: ApiEvent): AdminEvent {
  return {
    id: event.id,
    name: event.name,
    description: event.description,
    memberIds: event.memberIds,
    isOpen: event.isOpen,
    startsAt: toLocalDateTimeValue(event.startsAt),
    endsAt: toLocalDateTimeValue(event.endsAt),
    isRepeating: event.isRepeating,
    repeatDays: event.repeatDays,
  };
}

const fieldClass =
  "w-full rounded-md border border-line bg-background px-3 py-2 text-sm text-foreground transition-colors placeholder:text-muted focus:border-muted focus:outline-none";

const timeSelectClass =
  "appearance-none rounded-md border border-line bg-background py-1.5 pr-6 pl-2 text-sm tabular-nums text-foreground transition-colors focus:border-muted focus:outline-none disabled:cursor-not-allowed disabled:opacity-50";

type EventForm = {
  name: string;
  description: string;
  startsAt: string;
  endsAt: string;
  isOpen: boolean;
  memberIds: string[];
  isRepeating: boolean;
  repeatDays: number[];
};

function createEmptyForm(): EventForm {
  return {
    name: "",
    description: "",
    startsAt: "",
    endsAt: "",
    isOpen: true,
    memberIds: [],
    isRepeating: false,
    repeatDays: [],
  };
}

function currentMonth() {
  const today = new Date();
  return { year: today.getFullYear(), month: today.getMonth() + 1 };
}

/** Only shown before the popover opens, which always recomputes the month. */
const initialMonth = { year: 2026, month: 1 };

/** Minutes since the epoch for a form value, in UTC to keep offsets DST-free. */
function timestampOf(value: string) {
  const parts = parseDateTime(value);
  if (!parts) return null;

  const [rawHour = "0", rawMinute = "0"] = parts.time.split(":");

  return Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    Number(rawHour),
    Number(rawMinute),
  );
}

function offsetValue(value: string, minutes: number) {
  const base = timestampOf(value);
  if (base === null) return "";

  const date = new Date(base + minutes * 60_000);

  return toDateTimeValue({
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    time: `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`,
  });
}

/** ISO weekday (1 = Mon .. 7 = Sun) of a form value. */
function isoWeekdayOf(value: string) {
  const parts = parseDateTime(value);
  if (!parts) return null;

  const weekday = weekdayOf(parts.year, parts.month, parts.day);
  return weekday === 0 ? 7 : weekday;
}

function formatRepeatDays(days: number[]) {
  if (days.length === 0) return "";
  if (days.length === 7) return "Every day";

  const weekdays = [1, 2, 3, 4, 5];
  if (days.length === 5 && weekdays.every((day) => days.includes(day))) {
    return "Every weekday";
  }

  return `Every ${days.map((day) => isoWeekdays[day - 1]).join(", ")}`;
}

function memberSummary(event: AdminEvent) {
  if (event.isOpen) return "All members";
  if (event.memberIds.length === 0) return "No members";

  return event.memberIds.length === 1
    ? "1 member"
    : `${event.memberIds.length} members`;
}

export default function EventsPage() {
  const [events, setEvents] = useState<AdminEvent[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [actionError, setActionError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const cursor = cursors[cursors.length - 1] ?? null;
  const [form, setForm] = useState<EventForm>(createEmptyForm);
  const [formError, setFormError] = useState("");
  const [pickerQuery, setPickerQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AdminEvent | null>(null);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState(initialMonth);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);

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

    fetchAllPages<Member>("/members", { token })
      .then((memberList) => {
        if (active) setMembers(memberList);
      })
      .catch((cause: unknown) => {
        if (active) {
          setLoadError(messageOf(cause, "Could not load members."));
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

    const params = new URLSearchParams();
    if (cursor) params.set("cursor", cursor);
    if (debouncedQuery) params.set("q", debouncedQuery);
    const queryString = params.toString();

    apiRequest<Paginated<ApiEvent>>(
      `/events${queryString ? `?${queryString}` : ""}`,
      { token },
    )
      .then((page) => {
        if (!active) return;
        setEvents(page.items.map(toEventRow));
        setNextCursor(page.nextCursor);
        setLoadError("");
      })
      .catch((cause: unknown) => {
        if (active) {
          setLoadError(messageOf(cause, "Could not load events."));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadKey, cursor, debouncedQuery]);

  const activeMembers = useMemo(
    () => members.filter((member) => member.isActive),
    [members],
  );

  const pickerMembers = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return activeMembers;

    return activeMembers.filter((member) =>
      [member.fullName, member.identifier].some((value) =>
        value.toLowerCase().includes(q),
      ),
    );
  }, [activeMembers, pickerQuery]);

  const selectedDateTime = parseDateTime(form.startsAt);
  const selectedEndDateTime = parseDateTime(form.endsAt);
  const selectedTime = selectedDateTime?.time ?? "09:00";
  const [pickerHour = "09", pickerMinute = "00"] = selectedTime.split(":");
  const selectedEndTime =
    selectedEndDateTime?.time ??
    parseDateTime(offsetValue(form.startsAt, 60))?.time ??
    "10:00";
  const [pickerEndHour = "10", pickerEndMinute = "00"] =
    selectedEndTime.split(":");
  const endsNextDay =
    !!selectedDateTime &&
    !!selectedEndDateTime &&
    form.endsAt.slice(0, 10) > form.startsAt.slice(0, 10);

  const monthStart = new Date(Date.UTC(viewMonth.year, viewMonth.month - 1, 1));
  const mondayOffset = (monthStart.getUTCDay() + 6) % 7;
  const visibleDays = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(
      Date.UTC(viewMonth.year, viewMonth.month - 1, 1 - mondayOffset + index),
    );

    return {
      year: date.getUTCFullYear(),
      month: date.getUTCMonth() + 1,
      day: date.getUTCDate(),
      inMonth: date.getUTCMonth() === viewMonth.month - 1,
    };
  });

  useEffect(() => {
    if (!isPickerOpen) return;

    function handlePointerDown(event: PointerEvent) {
      if (!pickerRef.current?.contains(event.target as Node)) {
        setIsPickerOpen(false);
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    return () =>
      document.removeEventListener("pointerdown", handlePointerDown);
  }, [isPickerOpen]);

  function mergeEvent(updated: ApiEvent) {
    const row = toEventRow(updated);
    setEvents((current) =>
      current.map((event) => (event.id === row.id ? row : event)),
    );
  }

  async function removeEvent(id: string) {
    const token = adminToken();
    if (!token) return;

    setActionError("");

    try {
      await apiRequest<void>(`/events/${id}`, { method: "DELETE", token });
      setEvents((current) => current.filter((event) => event.id !== id));
    } catch (cause) {
      setActionError(messageOf(cause, "Could not delete the event."));
    }
  }

  async function toggleOpen(event: AdminEvent) {
    const token = adminToken();
    if (!token) return;

    setActionError("");

    try {
      mergeEvent(
        await apiRequest<ApiEvent>(`/events/${event.id}`, {
          method: "PATCH",
          token,
          body: { isOpen: !event.isOpen },
        }),
      );
    } catch (cause) {
      setActionError(messageOf(cause, "Could not change the event status."));
    }
  }

  async function toggleRepeating(event: AdminEvent) {
    const token = adminToken();
    if (!token) return;

    setActionError("");

    try {
      mergeEvent(
        await apiRequest<ApiEvent>(`/events/${event.id}`, {
          method: "PATCH",
          token,
          body: event.isRepeating
            ? { isRepeating: false }
            : {
                isRepeating: true,
                repeatDays:
                  event.repeatDays.length > 0
                    ? event.repeatDays
                    : [isoWeekdayOf(event.startsAt) ?? 1],
              },
        }),
      );
    } catch (cause) {
      setActionError(messageOf(cause, "Could not change the repeat status."));
    }
  }

  function openAddDialog() {
    setEditingId(null);
    setForm(createEmptyForm());
    setFormError("");
    setPickerQuery("");
    setIsPickerOpen(false);
    showDialog();
  }

  function openEditDialog(event: AdminEvent) {
    setEditingId(event.id);
    setForm({
      name: event.name,
      description: event.description,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      isOpen: event.isOpen,
      memberIds: event.memberIds,
      isRepeating: event.isRepeating,
      repeatDays: event.repeatDays,
    });
    setFormError("");
    setPickerQuery("");
    setIsPickerOpen(false);
    showDialog();
  }

  function showDialog() {
    dialogRef.current?.showModal();
    dialogRef.current
      ?.querySelector<HTMLInputElement>('input[name="eventName"]')
      ?.focus();
  }

  function closeDialog() {
    dialogRef.current?.close();
  }

  function updateForm(patch: Partial<EventForm>) {
    setForm((current) => ({ ...current, ...patch }));
    setFormError("");
  }

  function toggleFormOpen() {
    updateForm({ isOpen: !form.isOpen });
  }

  function toggleFormRepeating() {
    if (form.isRepeating) {
      updateForm({ isRepeating: false });
      return;
    }

    updateForm({
      isRepeating: true,
      repeatDays:
        form.repeatDays.length > 0
          ? form.repeatDays
          : [isoWeekdayOf(form.startsAt) ?? 1],
    });
  }

  function toggleFormMember(id: string) {
    updateForm({
      memberIds: form.memberIds.includes(id)
        ? form.memberIds.filter((memberId) => memberId !== id)
        : [...form.memberIds, id],
    });
  }

  function toggleFormDay(day: number) {
    updateForm({
      repeatDays: form.repeatDays.includes(day)
        ? form.repeatDays.filter((value) => value !== day)
        : [...form.repeatDays, day].sort((a, b) => a - b),
    });
  }

  function selectAllMembers() {
    updateForm({ memberIds: activeMembers.map((member) => member.id) });
  }

  function moveMonth(delta: number) {
    const date = new Date(
      Date.UTC(viewMonth.year, viewMonth.month - 1 + delta, 1),
    );

    setViewMonth({
      year: date.getUTCFullYear(),
      month: date.getUTCMonth() + 1,
    });
  }

  function openPicker() {
    const parsed = parseDateTime(form.startsAt);

    setViewMonth(
      parsed ? { year: parsed.year, month: parsed.month } : currentMonth(),
    );
    setIsPickerOpen(true);
  }

  function togglePicker() {
    if (isPickerOpen) {
      setIsPickerOpen(false);
      return;
    }

    openPicker();
  }

  /** Keeps the previously chosen duration when the start moves. */
  function endFor(startsAt: string) {
    const start = timestampOf(form.startsAt);
    const end = timestampOf(form.endsAt);
    const duration =
      start !== null && end !== null && end > start
        ? Math.round((end - start) / 60_000)
        : 60;

    return offsetValue(startsAt, duration);
  }

  function withStartDate(hour: string, minute: string) {
    const parsed = parseDateTime(form.startsAt);
    const today = new Date();
    const datePart = parsed
      ? formatDatePart(parsed.year, parsed.month, parsed.day)
      : formatDatePart(
          today.getFullYear(),
          today.getMonth() + 1,
          today.getDate(),
        );

    return `${datePart}T${hour}:${minute}`;
  }

  function selectDay(year: number, month: number, day: number) {
    const startsAt = `${formatDatePart(year, month, day)}T${selectedTime}`;
    updateForm({ startsAt, endsAt: endFor(startsAt) });
    setViewMonth({ year, month });
  }

  function selectStartTime(hour: string, minute: string) {
    const startsAt = withStartDate(hour, minute);
    updateForm({ startsAt, endsAt: endFor(startsAt) });
  }

  function selectEndTime(hour: string, minute: string) {
    const parsed = parseDateTime(form.startsAt);
    if (!parsed) return;

    const sameDay = `${formatDatePart(parsed.year, parsed.month, parsed.day)}T${hour}:${minute}`;
    updateForm({
      endsAt:
        sameDay > form.startsAt ? sameDay : offsetValue(sameDay, 1440),
    });
  }

  function selectToday() {
    const today = new Date();
    const year = today.getFullYear();
    const month = today.getMonth() + 1;
    const day = today.getDate();
    const startsAt = `${formatDatePart(year, month, day)}T${selectedTime}`;

    updateForm({ startsAt, endsAt: endFor(startsAt) });
    setViewMonth({ year, month });
  }

  async function submitEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const token = adminToken();
    if (!token) return;

    const name = form.name.trim();
    if (!name) {
      setFormError("Enter an event name.");
      return;
    }
    if (!form.startsAt) {
      setFormError("Choose a start date and time.");
      return;
    }
    if (!form.endsAt) {
      setFormError("Choose an end time.");
      return;
    }
    if (form.endsAt <= form.startsAt) {
      setFormError("End time must be after the start time.");
      return;
    }
    if (!form.isOpen && form.memberIds.length === 0) {
      setFormError("Select at least one allowed member.");
      return;
    }
    if (form.isRepeating && form.repeatDays.length === 0) {
      setFormError("Select at least one repeat day.");
      return;
    }

    const values = {
      name,
      description: form.description.trim(),
      startsAt: fromLocalDateTimeValue(form.startsAt),
      endsAt: fromLocalDateTimeValue(form.endsAt),
      isOpen: form.isOpen,
      memberIds: form.memberIds,
      isRepeating: form.isRepeating,
      repeatDays: [...form.repeatDays].sort((a, b) => a - b),
    };

    setSubmitting(true);
    setFormError("");

    try {
      if (editingId) {
        mergeEvent(
          await apiRequest<ApiEvent>(`/events/${editingId}`, {
            method: "PATCH",
            token,
            body: values,
          }),
        );
      } else {
        const created = await apiRequest<ApiEvent>("/events", {
          method: "POST",
          token,
          body: values,
        });
        const row = toEventRow(created);
        setEvents((current) =>
          [...current, row].sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
        );
      }

      setQuery("");
      dialogRef.current?.close();
    } catch (cause) {
      setFormError(messageOf(cause, "Could not save the event."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Events</h1>
          <p className="mt-2 text-sm text-muted">
            Create and manage events and who can attend.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddDialog}
          className="inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-md bg-foreground px-3 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground sm:w-auto"
        >
          <PlusIcon />
          Add event
        </button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <label className="relative w-full sm:max-w-xs">
          <span className="sr-only">Search events</span>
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
          {events.length} shown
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
        <p className="py-12 text-center text-sm text-muted">Loading events…</p>
      ) : events.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted">
          No events yet. Add your first event to get started.
        </p>
      ) : events.length === 0 && debouncedQuery ? (
        <p className="py-12 text-center text-sm text-muted">
          No events match “{query}”.
        </p>
      ) : (
        <>
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                  <th className="pb-3 font-medium">Event</th>
                  <th className="pb-3 font-medium">When</th>
                  <th className="pb-3 font-medium">Members</th>
                  <th className="pb-3 font-medium">Open</th>
                  <th className="pb-3 font-medium">Repeating</th>
                  <th className="pb-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => (
                  <tr
                    key={event.id}
                    className="border-b border-line/60 transition-colors last:border-0 hover:bg-surface-hover/40"
                  >
                    <td className="py-4 pr-4 font-medium">{event.name}</td>
                    <td className="py-4 pr-4">
                      <p>{formatTimeRange(event.startsAt, event.endsAt)}</p>
                      {event.isRepeating && event.repeatDays.length > 0 && (
                        <p className="mt-0.5 text-xs text-muted">
                          {formatRepeatDays(event.repeatDays)}
                        </p>
                      )}
                    </td>
                    <td className="py-4 pr-4 text-muted">
                      {memberSummary(event)}
                    </td>
                    <td className="py-4 pr-4">
                      <Switch
                        checked={event.isOpen}
                        onChange={() => void toggleOpen(event)}
                        label={event.isOpen ? "Open" : "Restricted"}
                        ariaLabel={`Toggle ${event.name} open status`}
                      />
                    </td>
                    <td className="py-4 pr-4">
                      <Switch
                        checked={event.isRepeating}
                        onChange={() => void toggleRepeating(event)}
                        label={event.isRepeating ? "Weekly" : "One-off"}
                        ariaLabel={`Toggle ${event.name} repeat status`}
                      />
                    </td>
                    <td className="py-4 text-right">
                      <RowActions
                        label={event.name}
                        onEdit={() => openEditDialog(event)}
                        onDelete={() => setPendingDelete(event)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="flex flex-col gap-3 lg:hidden">
            {events.map((event) => (
              <li
                key={event.id}
                className="rounded-lg border border-line bg-surface p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{event.name}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {formatTimeRange(event.startsAt, event.endsAt)}
                    </p>
                    {event.isRepeating && event.repeatDays.length > 0 && (
                      <p className="text-xs text-muted">
                        {formatRepeatDays(event.repeatDays)}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-muted">
                      {memberSummary(event)}
                    </p>
                  </div>
                  <RowActions
                    label={event.name}
                    onEdit={() => openEditDialog(event)}
                    onDelete={() => setPendingDelete(event)}
                  />
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-4">
                  <Switch
                    checked={event.isOpen}
                    onChange={() => void toggleOpen(event)}
                    label={event.isOpen ? "Open" : "Restricted"}
                    ariaLabel={`Toggle ${event.name} open status`}
                  />
                  <Switch
                    checked={event.isRepeating}
                    onChange={() => void toggleRepeating(event)}
                    label={event.isRepeating ? "Weekly" : "One-off"}
                    ariaLabel={`Toggle ${event.name} repeat status`}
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
          setForm(createEmptyForm());
          setEditingId(null);
          setFormError("");
          setPickerQuery("");
          setIsPickerOpen(false);
        }}
        onCancel={(event) => {
          if (isPickerOpen) {
            event.preventDefault();
            setIsPickerOpen(false);
          }
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current) dialogRef.current?.close();
        }}
        aria-labelledby="event-dialog-title"
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-hidden rounded-lg border border-line bg-surface p-0 text-foreground backdrop:bg-black/70"
      >
        <form
          onSubmit={submitEvent}
          className="flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col"
        >
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div>
              <h2 id="event-dialog-title" className="text-sm font-semibold">
                {editingId ? "Edit event" : "Add event"}
              </h2>
              <p className="mt-1 text-xs text-muted">
                Set when the event runs and who may attend.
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

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-muted">Name</span>
              <input
                name="eventName"
                required
                autoComplete="off"
                placeholder="Annual General Meeting"
                value={form.name}
                onChange={(event) => updateForm({ name: event.target.value })}
                className={fieldClass}
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-muted">Description</span>
              <textarea
                name="description"
                rows={3}
                placeholder="Optional details"
                value={form.description}
                onChange={(event) =>
                  updateForm({ description: event.target.value })
                }
                className={fieldClass}
              />
            </label>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted">Date and time</span>
              <div ref={pickerRef} className="relative">
                <button
                  type="button"
                  onClick={togglePicker}
                  aria-haspopup="dialog"
                  aria-expanded={isPickerOpen}
                  aria-label={
                    form.startsAt
                      ? `Date and time, ${formatTimeRange(
                          form.startsAt,
                          form.endsAt,
                        )}`
                      : "Select date and time"
                  }
                  className={`${fieldClass} flex items-center justify-between gap-3 text-left`}
                >
                  <span className={form.startsAt ? "" : "text-muted"}>
                    {form.startsAt
                      ? formatTimeRange(form.startsAt, form.endsAt)
                      : "Select date and time"}
                  </span>
                  <CalendarIcon />
                </button>

                {isPickerOpen && (
                  <div
                    role="dialog"
                    aria-label="Choose date and time"
                    className="absolute left-0 top-full z-20 mt-2 w-full max-w-xs rounded-lg border border-line bg-surface p-3"
                  >
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => moveMonth(-1)}
                        aria-label="Previous month"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                      >
                        <ChevronLeftIcon />
                      </button>
                      <p className="text-xs font-medium">
                        {longMonths[viewMonth.month - 1]} {viewMonth.year}
                      </p>
                      <button
                        type="button"
                        onClick={() => moveMonth(1)}
                        aria-label="Next month"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                      >
                        <ChevronRightIcon />
                      </button>
                    </div>

                    <div className="mt-2 grid grid-cols-7 gap-1 text-center text-[11px] text-muted">
                      {isoWeekdays.map((label) => (
                        <span key={label} className="py-1">
                          {label.slice(0, 2)}
                        </span>
                      ))}
                    </div>

                    <div className="mt-1 grid grid-cols-7 gap-1">
                      {visibleDays.map((date) => {
                        const selected: boolean =
                          selectedDateTime?.year === date.year &&
                          selectedDateTime.month === date.month &&
                          selectedDateTime.day === date.day;

                        return (
                          <button
                            key={formatDatePart(date.year, date.month, date.day)}
                            type="button"
                            onClick={() =>
                              selectDay(date.year, date.month, date.day)
                            }
                            aria-label={formatFullDate(
                              date.year,
                              date.month,
                              date.day,
                            )}
                            aria-pressed={selected}
                            className={`flex h-8 items-center justify-center rounded-md text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                              selected
                                ? "bg-foreground text-background"
                                : date.inMonth
                                  ? "text-foreground hover:bg-surface-hover"
                                  : "text-muted hover:bg-surface-hover"
                            }`}
                          >
                            {date.day}
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-3 flex flex-col gap-2 border-t border-line pt-3">
                      <TimeSelects
                        label="Starts"
                        hour={pickerHour}
                        minute={pickerMinute}
                        onChange={selectStartTime}
                      />
                      <TimeSelects
                        label="Ends"
                        hour={pickerEndHour}
                        minute={pickerEndMinute}
                        disabled={!selectedDateTime}
                        onChange={selectEndTime}
                      />
                      {endsNextDay && (
                        <p className="text-right text-[11px] text-muted">
                          Ends the next day
                        </p>
                      )}
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-line pt-2">
                      <button
                        type="button"
                        onClick={selectToday}
                        className="rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                      >
                        Today
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsPickerOpen(false)}
                        className="rounded-md px-2 py-1 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-muted">Open to all members</span>
                <Switch
                  checked={form.isOpen}
                  onChange={toggleFormOpen}
                  label={form.isOpen ? "Open" : "Restricted"}
                  ariaLabel="Open to all members"
                />
              </div>
              <p className="text-xs text-muted">
                When on, every member may attend.
              </p>
            </div>

            {!form.isOpen && (
              <div className="flex flex-col gap-2">
                <span className="text-xs text-muted">Allowed members</span>
                <input
                  type="search"
                  value={pickerQuery}
                  onChange={(event) => setPickerQuery(event.target.value)}
                  placeholder="Search members"
                  autoComplete="off"
                  aria-label="Search allowed members"
                  className={fieldClass}
                />
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-muted">
                    {form.memberIds.length} selected
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={selectAllMembers}
                      className="rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                    >
                      Select all
                    </button>
                    <button
                      type="button"
                      onClick={() => updateForm({ memberIds: [] })}
                      className="rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="max-h-44 overflow-y-auto rounded-md border border-line">
                  {pickerMembers.length === 0 ? (
                    <p className="px-3 py-4 text-center text-xs text-muted">
                      No members match
                    </p>
                  ) : (
                    pickerMembers.map((member) => {
                      const checked = form.memberIds.includes(member.id);

                      return (
                        <label
                          key={member.id}
                          className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm transition-colors hover:bg-surface-hover"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleFormMember(member.id)}
                            className="peer sr-only"
                          />
                          <span
                            aria-hidden="true"
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-foreground ${
                              checked
                                ? "border-foreground bg-foreground text-background"
                                : "border-line bg-background"
                            }`}
                          >
                            {checked && <CheckIcon />}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate">
                              {member.fullName}
                            </span>
                            <span className="block truncate text-xs text-muted">
                              {member.identifier}
                            </span>
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-muted">Repeats weekly</span>
                <Switch
                  checked={form.isRepeating}
                  onChange={toggleFormRepeating}
                  label={form.isRepeating ? "Weekly" : "One-off"}
                  ariaLabel="Repeats weekly"
                />
              </div>
              {form.isRepeating && (
                <div className="flex flex-wrap gap-1.5">
                  {isoWeekdays.map((label, index) => {
                    const day = index + 1;
                    const selected = form.repeatDays.includes(day);

                    return (
                      <button
                        key={day}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleFormDay(day)}
                        className={`rounded-md border px-2 py-1 text-xs transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                          selected
                            ? "border-foreground bg-foreground text-background"
                            : "border-line text-muted hover:bg-surface-hover hover:text-foreground"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {formError && (
            <p className="px-5 pt-3 text-xs text-danger">{formError}</p>
          )}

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
                  : "Add event"}
            </button>
          </div>
        </form>
      </dialog>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={`Delete ${pendingDelete?.name ?? "event"}?`}
        description="The event and its attendance logs will no longer be available from this list."
        confirmLabel="Delete event"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) void removeEvent(pendingDelete.id);
          setPendingDelete(null);
        }}
      />
    </div>
  );
}

function Switch({
  checked,
  onChange,
  label,
  ariaLabel,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={onChange}
      className="inline-flex items-center gap-2 rounded-md py-1 text-sm text-muted transition-colors hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
    >
      <span
        className={`relative inline-flex h-4 w-8 items-center rounded-full border transition-colors ${
          checked
            ? "border-foreground bg-foreground"
            : "border-line bg-surface-hover"
        }`}
      >
        <span
          className={`h-3 w-3 rounded-full transition-transform ${
            checked
              ? "translate-x-[18px] bg-background"
              : "translate-x-0.5 bg-muted"
          }`}
        />
      </span>
      <span>{label}</span>
    </button>
  );
}

function TimeSelects({
  label,
  hour,
  minute,
  disabled = false,
  onChange,
}: {
  label: string;
  hour: string;
  minute: string;
  disabled?: boolean;
  onChange: (hour: string, minute: string) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-muted">{label}</span>
      <div className="flex items-center gap-1.5">
        <span className="relative inline-flex">
          <select
            aria-label={`${label} hour`}
            value={hour}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value, minute)}
            className={timeSelectClass}
          >
            {hours.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
          <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-1.5 h-3 w-3 -translate-y-1/2 text-muted" />
        </span>
        <span className="text-muted">:</span>
        <span className="relative inline-flex">
          <select
            aria-label={`${label} minute`}
            value={minute}
            disabled={disabled}
            onChange={(event) => onChange(hour, event.target.value)}
            className={timeSelectClass}
          >
            {minutes.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
          <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-1.5 h-3 w-3 -translate-y-1/2 text-muted" />
        </span>
      </div>
    </div>
  );
}
