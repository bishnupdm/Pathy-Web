"use client";

import { useRef } from "react";
import { X } from "lucide-react";
import type { ReactNode } from "react";

import { IconButton } from "./icon-button";
import { DIALOG_BODY_ATTRIBUTE, useDialog } from "./use-dialog";

/**
 * Side drawer for create and edit — docs/DESIGN.md §42, §43.
 *
 * A drawer rather than a modal: it keeps the table visible behind it, so a
 * user editing one record can still see the list they are working through.
 *
 * ## Forms, not decisions
 *
 * §43 reserves modals for confirmation, destructive actions and focused
 * decisions. Use `ConfirmDialog` for those. This is for the thing being
 * filled in — a patient, a visit, a payment, a critical-value call, an
 * amendment's values.
 *
 * ## It now honours `aria-modal`
 *
 * Focus is trapped while open, restored to whatever opened it on close, and
 * the page behind does not scroll. Previously this element claimed
 * `aria-modal="true"` while doing none of that, so a keyboard could tab
 * straight out into a page a screen reader had been told was inert
 * (docs/UI_IMPLEMENTATION_PLAN.md §J.2 #3, #4). The behaviour lives in
 * `useDialog`, shared with `Modal`.
 */
export function Drawer({
  open,
  title,
  description,
  onClose,
  children,
  footer,
}: {
  open: boolean;
  title: string;
  /** One line under the title, where the drawer's purpose needs saying. */
  description?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialog(panelRef, { open, onClose });

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-(--z-overlay) flex justify-end">
      <div className="absolute inset-0 bg-ink/32" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        // Focusable by script so a drawer with no control still receives
        // focus; excluded from the tab ring by the negative value.
        tabIndex={-1}
        className="relative flex h-full w-full max-w-[480px] flex-col bg-surface shadow-dialog outline-none"
      >
        <header className="flex items-start justify-between gap-md border-b border-border px-xxl py-lg">
          <div className="min-w-0">
            <h2 className="text-section-title text-ink">{title}</h2>
            {description ? (
              <p className="mt-xs text-small text-ink-secondary">{description}</p>
            ) : null}
          </div>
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
          <footer className="flex justify-end gap-md border-t border-border px-xxl py-lg">
            {footer}
          </footer>
        ) : null}
      </div>
    </div>
  );
}
