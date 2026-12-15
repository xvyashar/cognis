"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import { apiRequest, type Paginated } from "@/lib/api";
import { readSession } from "@/lib/auth/session";
import type { FaceEmbedding, FaceSummary } from "@/lib/face/types";
import { ConfirmDialog } from "../_components/confirm-dialog";
import { PlusIcon, XIcon } from "../_components/icons";
import { Pagination } from "../_components/pagination";
import { RowActions } from "../_components/row-actions";
import { FaceEnrollmentSection } from "./_components/face-enrollment";
import type { Member } from "../_data/members";

const fieldClass =
  "w-full rounded-md border border-line bg-background px-3 py-2 text-sm text-foreground transition-colors placeholder:text-muted focus:border-muted focus:outline-none";

const emptyForm = { fullName: "", identifier: "", email: "" };

function adminToken() {
  return readSession("admin")?.accessToken ?? null;
}

function messageOf(cause: unknown, fallback: string) {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}

export default function MembersPage() {
  const [members, setMembers] = useState<Member[]>([]);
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
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Member | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [pendingFace, setPendingFace] = useState<FaceEmbedding | null>(null);
  const [faceRemoved, setFaceRemoved] = useState(false);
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

    apiRequest<Paginated<Member>>(
      `/members${queryString ? `?${queryString}` : ""}`,
      { token },
    )
      .then((page) => {
        if (!active) return;
        setMembers(page.items);
        setNextCursor(page.nextCursor);
        setLoadError("");
      })
      .catch((cause: unknown) => {
        if (active) {
          setLoadError(messageOf(cause, "Could not load members."));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadKey, cursor, debouncedQuery]);

  async function deleteMember(id: string) {
    const token = adminToken();
    if (!token) return;

    setActionError("");

    try {
      await apiRequest<void>(`/members/${id}`, { method: "DELETE", token });
      if (members.length === 1 && cursors.length > 1) {
        setLoading(true);
        setCursors((current) => current.slice(0, -1));
      } else {
        setMembers((current) => current.filter((member) => member.id !== id));
      }
    } catch (cause) {
      setActionError(messageOf(cause, "Could not delete the member."));
    }
  }

  async function toggleMember(member: Member) {
    const token = adminToken();
    if (!token) return;

    setActionError("");

    try {
      const updated = await apiRequest<Member>(`/members/${member.id}`, {
        method: "PATCH",
        token,
        body: { isActive: !member.isActive },
      });

      setMembers((current) =>
        current.map((entry) => (entry.id === updated.id ? updated : entry)),
      );
    } catch (cause) {
      setActionError(messageOf(cause, "Could not change the member status."));
    }
  }

  function openAddDialog() {
    setEditingId(null);
    setForm(emptyForm);
    setPendingFace(null);
    setFaceRemoved(false);
    setFormError("");
    showDialog();
  }

  function openEditDialog(member: Member) {
    setEditingId(member.id);
    setForm({
      fullName: member.fullName,
      identifier: member.identifier,
      email: member.email,
    });
    setPendingFace(null);
    setFaceRemoved(false);
    setFormError("");
    showDialog();
  }

  function showDialog() {
    setDialogOpen(true);
    dialogRef.current?.showModal();
    dialogRef.current
      ?.querySelector<HTMLInputElement>('input[name="fullName"]')
      ?.focus();
  }

  function closeDialog() {
    dialogRef.current?.close();
  }

  function updateField(field: keyof typeof emptyForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setFormError("");
  }

  async function submitMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const token = adminToken();
    if (!token) return;

    const fullName = form.fullName.trim();
    if (!fullName) {
      setFormError("Enter the member's name.");
      return;
    }

    const values = {
      fullName,
      identifier: form.identifier.trim(),
      email: form.email.trim(),
    };

    setSubmitting(true);
    setFormError("");

    const isNew = editingId === null;

    try {
      let saved = isNew
        ? await apiRequest<Member>("/members", {
            method: "POST",
            token,
            body: values,
          })
        : await apiRequest<Member>(`/members/${editingId}`, {
            method: "PATCH",
            token,
            body: values,
          });

      try {
        if (pendingFace) {
          const face = await apiRequest<FaceSummary>(
            `/members/${saved.id}/embeddings`,
            {
              method: "POST",
              token,
              body: {
                embedding: Array.from(pendingFace.vector),
                model: pendingFace.model,
                quality: pendingFace.quality,
                source: pendingFace.source,
              },
            },
          );
          saved = { ...saved, face };
        } else if (faceRemoved) {
          await apiRequest<void>(`/members/${saved.id}/embeddings`, {
            method: "DELETE",
            token,
          });
          saved = { ...saved, face: null };
        }
      } catch (cause) {
        setEditingId(saved.id);
        setMembers((current) =>
          isNew
            ? [saved, ...current]
            : current.map((member) =>
                member.id === saved.id ? saved : member,
              ),
        );
        setFormError(
          messageOf(
            cause,
            "The member was saved, but the face could not be stored.",
          ),
        );
        return;
      }

      setMembers((current) =>
        isNew
          ? [saved, ...current]
          : current.map((member) =>
              member.id === saved.id ? saved : member,
            ),
      );

      setQuery("");
      dialogRef.current?.close();
    } catch (cause) {
      setFormError(messageOf(cause, "Could not save the member."));
    } finally {
      setSubmitting(false);
    }
  }

  const storedFace = editingId
    ? (members.find((member) => member.id === editingId)?.face ?? null)
    : null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Members</h1>
          <p className="mt-2 text-sm text-muted">
            Manage enrolled members and their faces.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddDialog}
          className="inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-md bg-foreground px-3 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground sm:w-auto"
        >
          <PlusIcon />
          Add member
        </button>
      </div>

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
          {members.length} shown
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
        <p className="py-12 text-center text-sm text-muted">Loading members…</p>
      ) : members.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted">
          No members yet. Add your first member to get started.
        </p>
      ) : members.length === 0 && debouncedQuery ? (
        <p className="py-12 text-center text-sm text-muted">
          No members match “{query}”.
        </p>
      ) : (
        <>
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                  <th className="pb-3 font-medium">Member</th>
                  <th className="pb-3 font-medium">Identifier</th>
                  <th className="pb-3 font-medium">Email</th>
                  <th className="pb-3 font-medium">Status</th>
                  <th className="pb-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr
                    key={member.id}
                    className="border-b border-line/60 transition-colors last:border-0 hover:bg-surface-hover/40"
                  >
                    <td className="py-4 pr-4 font-medium">
                      {member.fullName}
                    </td>
                    <td className="py-4 pr-4 text-muted">
                      {member.identifier}
                    </td>
                    <td className="py-4 pr-4 text-muted">{member.email}</td>
                    <td className="py-4 pr-4">
                      <MemberStatusButton
                        member={member}
                        onToggle={() => void toggleMember(member)}
                      />
                    </td>
                    <td className="py-4 text-right">
                      <RowActions
                        label={member.fullName}
                        onEdit={() => openEditDialog(member)}
                        onDelete={() => setPendingDelete(member)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="flex flex-col gap-3 lg:hidden">
            {members.map((member) => (
              <li
                key={member.id}
                className="rounded-lg border border-line bg-surface p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{member.fullName}</p>
                    {member.identifier && (
                      <p className="mt-0.5 truncate text-xs text-muted">
                        {member.identifier}
                      </p>
                    )}
                    {member.email && (
                      <p className="truncate text-xs text-muted">
                        {member.email}
                      </p>
                    )}
                  </div>
                  <RowActions
                    label={member.fullName}
                    onEdit={() => openEditDialog(member)}
                    onDelete={() => setPendingDelete(member)}
                  />
                </div>
                <div className="mt-3">
                  <MemberStatusButton
                    member={member}
                    onToggle={() => void toggleMember(member)}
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
          setPendingFace(null);
          setFaceRemoved(false);
          setDialogOpen(false);
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current) dialogRef.current?.close();
        }}
        aria-labelledby="member-dialog-title"
        className="m-auto max-h-[calc(100vh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-lg border border-line bg-surface p-0 text-foreground backdrop:bg-black/70"
      >
        <form onSubmit={submitMember}>
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div>
              <h2 id="member-dialog-title" className="text-sm font-semibold">
                {editingId ? "Edit member" : "Add member"}
              </h2>
              <p className="mt-1 text-xs text-muted">
                Optionally enroll a face for check-in.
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
              <span className="text-xs text-muted">Full name</span>
              <input
                name="fullName"
                required
                autoComplete="off"
                placeholder="Amara Okafor"
                value={form.fullName}
                onChange={(event) => updateField("fullName", event.target.value)}
                className={fieldClass}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-muted">Identifier</span>
              <input
                name="identifier"
                autoComplete="off"
                placeholder="EMP-007"
                value={form.identifier}
                onChange={(event) =>
                  updateField("identifier", event.target.value)
                }
                className={fieldClass}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-muted">Email</span>
              <input
                name="email"
                type="email"
                autoComplete="off"
                placeholder="name@example.com"
                value={form.email}
                onChange={(event) => updateField("email", event.target.value)}
                className={fieldClass}
              />
            </label>

            <FaceEnrollmentSection
              key={dialogOpen ? "open" : "closed"}
              value={pendingFace}
              enrolled={faceRemoved ? null : storedFace}
              token={adminToken()}
              excludeMemberId={editingId}
              onChange={(embedding) => {
                setPendingFace(embedding);
                setFaceRemoved(false);
              }}
              onRemove={() => {
                setPendingFace(null);
                setFaceRemoved(storedFace !== null);
              }}
            />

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
                  : "Add member"}
            </button>
          </div>
        </form>
      </dialog>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={`Delete ${pendingDelete?.fullName ?? "member"}?`}
        description="This permanently removes the member, their face data, event memberships and attendance history. This cannot be undone."
        confirmLabel="Delete member"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) void deleteMember(pendingDelete.id);
          setPendingDelete(null);
        }}
      />
    </div>
  );
}

function MemberStatusButton({
  member,
  onToggle,
}: {
  member: Member;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={member.isActive}
      aria-label={`Toggle ${member.fullName} status`}
      title={member.isActive ? "Deactivate member" : "Activate member"}
      className={`-ml-1.5 inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-sm transition-colors hover:bg-surface-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
        member.isActive ? "text-success" : "text-muted"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          member.isActive ? "bg-success" : "bg-muted"
        }`}
      />
      {member.isActive ? "Active" : "Inactive"}
    </button>
  );
}
