"use client";

import { Pencil } from "lucide-react";
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SurfacePanel } from "@/components/ui/surface";

/**
 * A panel of facts that can become a form in place.
 *
 * Extracted verbatim from `LabIdentityCard` when `/profile` needed the same
 * thing for the caller's own account (`AGENTS.md`: build the shared
 * component, not the second copy). The chrome is identical on both screens
 * and the **content is the caller's** — which fields, which facts, and what
 * is deliberately not editable.
 *
 * Three behaviours it owns, so neither screen can get one of them wrong:
 *
 * - **`Edit` is absent, never disabled**, for somebody who may not write.
 *   A disabled control says "you could do this, but not now"; the truth is
 *   that this caller never can, and the screen says who to ask instead.
 * - **Nothing is saved until Save.** The caller holds the draft; this holds
 *   only the two buttons and the busy state, because a panel that owned the
 *   draft would have to know what shape it was.
 * - **The failure is shown here**, above the fields rather than as a toast:
 *   a message that disappears is the wrong place for "your change was not
 *   saved" while the change is still on screen.
 *
 * It is a real form while editing, so Enter saves and the browser checks a
 * required field or an address before anything is sent. Focus moves to the
 * first field on `Edit` and back to `Edit` afterwards.
 */
export function EditablePanel({
  title,
  canEdit,
  editing,
  onEdit,
  onCancel,
  onSave,
  saving = false,
  busy = false,
  error = null,
  errorTitle = "Not saved",
  editLabel = "Edit",
  footnote,
  className,
  children,
}: {
  title: string;
  /** Whether this caller may write at all — the permission the route needs. */
  canEdit: boolean;
  editing: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
  saving?: boolean;
  /** Something else is in flight — the initial read, usually. */
  busy?: boolean;
  error?: string | null;
  errorTitle?: string;
  editLabel?: string;
  /** Shown under the facts in read mode, where a panel has something to add. */
  footnote?: ReactNode;
  /** On the panel itself — a grid cell's stretch, usually. */
  className?: string;
  children: ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(editing);

  useEffect(() => {
    if (wasEditing.current === editing) return;
    wasEditing.current = editing;
    if (editing) form.current?.querySelector<HTMLElement>("input, textarea")?.focus();
    else editButton.current?.focus();
  }, [editing]);

  return (
    <SurfacePanel
      title={title}
      className={className}
      // The head keeps its height when `Edit` leaves it.
      headClassName="min-h-[57px]"
      bodyClassName="px-xl py-lg"
      action={
        canEdit && !editing ? (
          <Button
            ref={editButton}
            type="button"
            variant="secondary"
            size="sm"
            icon={<Pencil aria-hidden="true" className="size-4" />}
            onClick={onEdit}
            disabled={busy}
          >
            {editLabel}
          </Button>
        ) : null
      }
    >
      {error === null ? null : (
        <Alert tone="error" title={errorTitle} className="mb-lg">
          {error}
        </Alert>
      )}

      {editing ? (
        <form
          ref={form}
          onSubmit={(event) => {
            event.preventDefault();
            if (!saving) onSave();
          }}
        >
          {children}
          <div className="mt-xl flex items-center justify-end gap-md">
            <Button type="button" variant="ghost" onClick={onCancel} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving} loadingLabel="Saving…">
              Save
            </Button>
          </div>
        </form>
      ) : (
        <>
          {children}
          {footnote === undefined ? null : (
            <p className="mt-xl text-caption text-ink-muted">{footnote}</p>
          )}
        </>
      )}
    </SurfacePanel>
  );
}
