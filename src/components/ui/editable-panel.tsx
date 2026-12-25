"use client";

import { Pencil } from "lucide-react";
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
  children: ReactNode;
}) {
  return (
    <SurfacePanel
      title={title}
      bodyClassName="px-xl py-lg"
      action={
        canEdit && !editing ? (
          <Button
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

      {children}

      {editing ? (
        <div className="mt-lg flex items-center justify-end gap-md">
          <Button variant="ghost" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" onClick={onSave} loading={saving} loadingLabel="Saving…">
            Save
          </Button>
        </div>
      ) : footnote === undefined ? null : (
        <p className="mt-lg text-caption text-ink-muted">{footnote}</p>
      )}
    </SurfacePanel>
  );
}
