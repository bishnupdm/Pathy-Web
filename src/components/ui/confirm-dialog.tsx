"use client";

import { useRef } from "react";
import type { ReactNode } from "react";

import { Button } from "./button";
import { Modal, useModalDescriptionId } from "./modal";

/**
 * Confirmation — docs/DESIGN.md §44, §45.
 *
 * §44 gives the shape almost verbatim: not "Are you sure?", but what the
 * action *does*.
 *
 *     Release report?
 *
 *     This will make the report available to the patient.
 *     The released version cannot be edited.
 *
 *     [ Cancel ]  [ Release report ]
 *
 * So `consequence` is required. A confirmation that cannot say what will
 * happen is a confirmation that should not exist (§84: unnecessary
 * confirmation dialogs), and the ones that do exist here are the acts that
 * cannot be undone — release, verify, reject, amend, cancel, retire.
 *
 * ## Enter never confirms
 *
 * Focus opens on Cancel. A person who has hit Enter twice too fast dismisses
 * the dialog rather than releasing a report, and `Modal`'s own Escape
 * handling means the fast exit is always the safe one.
 */
export function ConfirmDialog({
  open,
  title,
  consequence,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "primary",
  busy = false,
  busyLabel,
  error,
  disabled = false,
  onConfirm,
  onClose,
  children,
}: {
  open: boolean;
  /** A question or an imperative — "Release report?", "Confirm verification". */
  title: string;
  /** What will happen. Shown as the dialog's accessible description. */
  consequence: ReactNode;
  /** Repeats the verb. Never "OK". */
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "primary" | "destructive" | "exit";
  busy?: boolean;
  busyLabel?: string;
  /** A refusal that came back from the server, shown in place. */
  error?: string | null;
  /** Blocks confirmation — an unmet precondition such as a missing reason. */
  disabled?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  /**
   * Anything the decision needs beyond its consequence: the list of values
   * being signed, or the reason field a rejection requires.
   */
  children?: ReactNode;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const describedById = useModalDescriptionId();

  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
      describedById={describedById}
      initialFocus={cancelRef}
      tone={tone === "destructive" ? "danger" : "neutral"}
      footer={
        <>
          <Button ref={cancelRef} type="button" onClick={onClose} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={tone}
            loading={busy}
            loadingLabel={busyLabel}
            disabled={disabled}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-md">
        <div id={describedById} className="text-body text-ink">
          {consequence}
        </div>

        {children}

        {error ? (
          <p role="alert" className="rounded-md bg-error-soft px-md py-sm text-small text-error">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
