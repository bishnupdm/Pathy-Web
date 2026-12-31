"use client";

import type { ReactNode } from "react";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";

/**
 * What is asked before a report is released, wherever it is released from —
 * docs/DESIGN.md §44.
 */
export function ReleaseDialog({
  open,
  number,
  printing = false,
  busy,
  error,
  onConfirm,
  onClose,
  children,
}: {
  open: boolean;
  /** Null where the report has not been made yet, so it has no number. */
  number: string | null;
  /** It is printed as soon as it is released. */
  printing?: boolean;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
  /** What to know about this one before releasing it. */
  children?: ReactNode;
}) {
  return (
    <ConfirmDialog
      open={open}
      title={printing ? "Release and print report?" : "Release report?"}
      consequence={
        <div className="flex flex-col gap-sm">
          {/* §44: say what it does, not "are you sure". */}
          <p className="text-body text-ink">
            {printing ? "A report is released before it is printed. " : null}
            This will make {number ?? "the report"} available to the patient. The released version
            cannot be edited.
          </p>
          <p className="text-small text-ink-secondary">
            Releasing is the authorisation: there is no separate approval step after this.
          </p>
          <p className="text-small text-ink-secondary">
            A correction afterwards is an amendment: a new version carrying a reason. What this one
            says is kept.
          </p>
        </div>
      }
      confirmLabel={printing ? "Release and print" : "Release report"}
      busyLabel="Releasing…"
      busy={busy}
      error={error}
      onConfirm={onConfirm}
      onClose={onClose}
    >
      {children}
    </ConfirmDialog>
  );
}
