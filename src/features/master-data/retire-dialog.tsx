"use client";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";

/**
 * Retirement is confirmed, and the consequence is stated rather than implied:
 * this is configuration the whole laboratory orders against (docs/DESIGN.md
 * §44, §45). It is a modal and not a second drawer — nothing else is open
 * behind it.
 */
export function RetireDialog({
  name,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  /** The record being retired, or null while nobody is asking. */
  name: string | null;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <ConfirmDialog
      open={name !== null}
      title={`Retire ${name ?? ""}?`}
      tone="destructive"
      consequence={
        <div className="flex flex-col gap-sm">
          <p className="text-body text-ink">
            It stops appearing anywhere new work is created, from the moment you confirm.
          </p>
          <ul className="flex list-inside list-disc flex-col gap-xs text-small text-ink-secondary">
            <li>Existing cases, samples, results and reports keep pointing at it, unchanged.</li>
            <li>It stays in this list under Retired, and can be reinstated at any time.</li>
            <li>Nothing is deleted — history has to keep resolving.</li>
          </ul>
        </div>
      }
      confirmLabel="Retire"
      busyLabel="Retiring…"
      busy={busy}
      error={error}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}
