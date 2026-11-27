"use client";

import {
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";

import { createId } from "@/lib/id";
import type { FaceEmbedding } from "@/lib/face/types";
import { ConfirmDialog } from "../_components/confirm-dialog";
import { PlusIcon, XIcon } from "../_components/icons";
import { RowActions } from "../_components/row-actions";
import { FaceEnrollmentSection } from "./_components/face-enrollment";
import { mockMembers, type Member } from "../_data/members";

const fieldClass =
  "w-full rounded-md border border-line bg-background px-3 py-2 text-sm text-foreground transition-colors placeholder:text-muted focus:border-muted focus:outline-none";

const emptyForm = { fullName: "", identifier: "", email: "" };

export default function MembersPage() {
  const [members, setMembers] = useState(mockMembers);
  const [query, setQuery] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Member | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [pendingFace, setPendingFace] = useState<FaceEmbedding | null>(null);
  const [faceEnrollments, setFaceEnrollments] = useState<
    Record<string, FaceEmbedding>
  >({});
  const dialogRef = useRef<HTMLDialogElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return members;

    return members.filter((member) =>
      [member.fullName, member.identifier, member.email].some((value) =>
        value.toLowerCase().includes(q),
      ),
    );
  }, [members, query]);

  const otherFaces = useMemo(
    () =>
      members.flatMap((member) => {
        const embedding = faceEnrollments[member.id];
        if (!embedding || member.id === editingId) return [];
        return [{ memberName: member.fullName, embedding }];
      }),
    [members, faceEnrollments, editingId],
  );

  function removeMember(id: string) {
    setMembers((current) => current.filter((member) => member.id !== id));
    setFaceEnrollments((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  }

  function toggleMember(id: string) {
    setMembers((current) =>
      current.map((member) =>
        member.id === id ? { ...member, isActive: !member.isActive } : member,
      ),
    );
  }

  function openAddDialog() {
    setEditingId(null);
    setForm(emptyForm);
    setPendingFace(null);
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
    setPendingFace(faceEnrollments[member.id] ?? null);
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

  function submitMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const fullName = form.fullName.trim();
    if (!fullName) {
      setFormError("Enter the member's name.");
      return;
    }

    const identifier = form.identifier.trim();
    const duplicateIdentifier =
      identifier !== "" &&
      members.some(
        (member) =>
          member.id !== editingId &&
          member.identifier.toLowerCase() === identifier.toLowerCase(),
      );

    if (duplicateIdentifier) {
      setFormError(`Another member already uses ${identifier}.`);
      return;
    }

    const email = form.email.trim();
    const id = editingId ?? createId();

    if (editingId) {
      setMembers((current) =>
        current.map((member) =>
          member.id === editingId
            ? { ...member, fullName, identifier, email }
            : member,
        ),
      );
    } else {
      setMembers((current) => [
        {
          id,
          fullName,
          identifier,
          email,
          isActive: true,
        },
        ...current,
      ]);
    }

    setFaceEnrollments((current) => {
      const next = { ...current };
      if (pendingFace) next[id] = pendingFace;
      else delete next[id];
      return next;
    });

    setQuery("");
    dialogRef.current?.close();
  }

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
          {filtered.length} of {members.length} members
        </p>
      </div>

      {members.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted">
          No members yet. Add your first member to get started.
        </p>
      ) : filtered.length === 0 ? (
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
                {filtered.map((member) => (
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
                        onToggle={() => toggleMember(member.id)}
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
            {filtered.map((member) => (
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
                    onToggle={() => toggleMember(member.id)}
                  />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <dialog
        ref={dialogRef}
        onClose={() => {
          setForm(emptyForm);
          setFormError("");
          setEditingId(null);
          setPendingFace(null);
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
              others={otherFaces}
              onChange={setPendingFace}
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
              className="rounded-md bg-foreground px-3 py-1.5 text-sm font-medium text-background transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              {editingId ? "Save changes" : "Add member"}
            </button>
          </div>
        </form>
      </dialog>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={`Delete ${pendingDelete?.fullName ?? "member"}?`}
        description="Their enrollment and check-in history will no longer be available from this list."
        confirmLabel="Delete member"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) removeMember(pendingDelete.id);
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
