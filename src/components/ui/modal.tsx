"use client";

import { useId, useRef } from "react";
import { X } from "lucide-react";
import type { ReactNode, RefObject } from "react";

import { IconButton } from "./icon-button";
import { DIALOG_BODY_ATTRIBUTE, useDialog } from "./use-dialog";

/**
 * A centred modal — docs/DESIGN.md §43.
 *
 * §43 reserves this for confirmation, short forms, destructive actions and
 * focused decisions, and warns against large workflows inside one. A drawer
 * reads as "a form to fill in"; a modal reads as "a decision to make", and
 * the two irreversible acts in this product — releasing a report and
 * verifying a result — are decisions.
 *
 * Below the tablet breakpoint it becomes a bottom sheet, which is where a
 * thumb is.
 */
export function Modal({
  open,
  title,
  onClose,
  children,
  footer,
  describedById,
  initialFocus,
  tone = "neutral",
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /**
   * Id of the element describing the consequence. Supplied by
   * `ConfirmDialog`; set it for any modal that states one.
   */
  describedById?: string;
  /**
   * Where focus lands. A confirmation passes its Cancel button, so that a
   * stray Enter or Space dismisses rather than commits.
   */
  initialFocus?: RefObject<HTMLElement | null>;
  /**
   * `danger` promotes the dialog to `alertdialog`, which asks a screen
   * reader to interrupt rather than queue.
   */
  tone?: "neutral" | "danger";
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialog(panelRef, { open, onClose, initialFocus });

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-(--z-overlay) flex items-end justify-center tablet:items-center">
      <div className="absolute inset-0 bg-ink/32" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role={tone === "danger" ? "alertdialog" : "dialog"}
        aria-modal="true"
        aria-label={title}
        aria-describedby={describedById}
        tabIndex={-1}
        className={
          "relative flex max-h-[90dvh] w-full flex-col bg-surface shadow-dialog outline-none " +
          "rounded-t-xl tablet:max-w-120 tablet:rounded-xl"
        }
      >
        <header className="flex items-start justify-between gap-md border-b border-border px-xxl py-lg">
          <h2 className="text-section-title text-ink">{title}</h2>
          <IconButton
            label="Close"
            icon={<X aria-hidden="true" className="size-4" />}
            onClick={onClose}
          />
        </header>

        <div {...{ [DIALOG_BODY_ATTRIBUTE]: "" }} className="flex-1 overflow-y-auto px-xxl py-xl">
          {children}
        </div>

        {footer ? (
          <footer className="flex flex-wrap justify-end gap-md border-t border-border px-xxl py-lg">
            {footer}
          </footer>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Generates the id a `Modal` needs for `aria-describedby`.
 *
 * A hook rather than a prop so a caller building its own modal body cannot
 * forget to wire the two together.
 */
export function useModalDescriptionId(): string {
  return useId();
}
