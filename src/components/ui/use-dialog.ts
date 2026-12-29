"use client";

import { useEffect, useRef } from "react";
import type { RefObject } from "react";

/**
 * The four things an element claiming `aria-modal="true"` owes the user.
 *
 * Written once and shared by `Drawer` and `Modal`, because this is the most
 * error-prone code in the component layer and two copies would eventually
 * disagree. Both components previously declared `aria-modal` while doing
 * none of it, which meant a screen reader was told the rest of the page was
 * inert while the keyboard could still walk straight out into it
 * (docs/UI_IMPLEMENTATION_PLAN.md §J.2 #3, #4).
 *
 * 1. **Trap** — Tab cycles within the panel.
 * 2. **Restore** — focus returns to whatever opened it.
 * 3. **Lock** — the page behind does not scroll.
 * 4. **Escape** — closes, so an operator at speed never reaches for a mouse
 *    (docs/DESIGN.md §58).
 */

/**
 * Everything tabbable, in document order.
 *
 * `tabindex="-1"` is excluded deliberately: it is focusable by script — which
 * is how the panel itself receives focus when it holds no control — but it is
 * not part of the tab ring.
 */
const TABBABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  // Not the one under a `Select`, which only its button may reach.
  "select:not([disabled]):not([tabindex='-1'])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

function tabbableWithin(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(TABBABLE)).filter(
    // `offsetParent` is null for anything `display: none`, which is what a
    // collapsed section inside an open dialog looks like. Trapping onto an
    // invisible control would strand the keyboard.
    (element) => element.offsetParent !== null || element === document.activeElement,
  );
}

/**
 * Marks the scrollable body of a dialog, so opening focus lands on the first
 * field a person will type into rather than on the Close button in the
 * header — which is what comes first in document order, and what the drawer
 * used to focus while its comment claimed otherwise.
 */
export const DIALOG_BODY_ATTRIBUTE = "data-dialog-body";

export interface DialogOptions {
  open: boolean;
  onClose: () => void;
  /**
   * Where focus goes on open.
   *
   * Without it: the first tabbable inside `[data-dialog-body]`, which is the
   * first form field; failing that the first tabbable anywhere in the panel;
   * failing that the panel itself.
   *
   * A confirmation passes its Cancel button, so that a stray Enter or Space
   * dismisses rather than commits.
   */
  initialFocus?: RefObject<HTMLElement | null>;
}

/**
 * The panels that are open, the newest last. Only that one answers the keyboard:
 * otherwise Escape in a small dialog also closed the drawer under it, and took
 * whatever had been typed there with it.
 */
const openPanels: HTMLElement[] = [];

export function useDialog(
  panelRef: RefObject<HTMLElement | null>,
  { open, onClose, initialFocus }: DialogOptions,
): void {
  // Held in a ref rather than state: re-rendering on open would be a wasted
  // pass, and this value must survive every render until close.
  const previouslyFocused = useRef<HTMLElement | null>(null);

  // `onClose` is frequently an inline arrow, so depending on it directly
  // would tear down and rebuild the trap on every parent render — and with
  // it the scroll lock and the initial focus. Kept current in an effect of
  // its own rather than assigned during render, which `react-hooks/refs`
  // forbids and which would misbehave under a double render anyway.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;

    const panel = panelRef.current;
    if (!panel) return;

    previouslyFocused.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    // Move focus in. Prefer the first field in the body over the Close
    // button that precedes it in the markup, so typing starts immediately.
    // A panel with no control at all still takes focus itself, so a screen
    // reader lands inside the dialog rather than staying where it was;
    // `tabIndex={-1}` on the panel is what makes that possible.
    const dialogBody = panel.querySelector<HTMLElement>(`[${DIALOG_BODY_ATTRIBUTE}]`);
    const target =
      initialFocus?.current ??
      (dialogBody ? tabbableWithin(dialogBody)[0] : undefined) ??
      tabbableWithin(panel)[0] ??
      panel;
    target.focus();

    openPanels.push(panel);

    const onKeyDown = (event: KeyboardEvent) => {
      if (openPanels.at(-1) !== panel) return;
      if (event.key === "Escape") {
        // An open dropdown takes the first Escape, as a native one does.
        if (panel.querySelector('button[role="combobox"][aria-expanded="true"]')) return;
        event.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (event.key !== "Tab") return;

      const tabbable = tabbableWithin(panel);
      if (tabbable.length === 0) {
        // Nothing to cycle between, so the only correct answer is to stay.
        event.preventDefault();
        panel.focus();
        return;
      }

      const first = tabbable[0];
      const last = tabbable[tabbable.length - 1];
      // `length === 0` is handled above, so these are present — but
      // `noUncheckedIndexedAccess` cannot see that, and asserting would be
      // a worse answer than simply leaving focus alone.
      if (!first || !last) return;

      const active = document.activeElement;

      // Wrap at both ends. The `!panel.contains(active)` case catches focus
      // that escaped by some other route — a click on the page behind, say —
      // and pulls it back rather than leaving the trap broken.
      if (event.shiftKey && (active === first || !panel.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !panel.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };

    // Capture phase: a dialog opened from inside another listener should
    // still get Escape first, and this keeps the trap ahead of anything a
    // screen has bound on the document.
    document.addEventListener("keydown", onKeyDown, true);

    // Lock background scroll. The previous value is restored rather than
    // assumed to be empty, so nesting a confirmation over a drawer does not
    // leave the page permanently unscrollable.
    const { body } = document;
    const previousOverflow = body.style.overflow;
    body.style.overflow = "hidden";

    return () => {
      openPanels.splice(openPanels.indexOf(panel), 1);
      document.removeEventListener("keydown", onKeyDown, true);
      body.style.overflow = previousOverflow;

      // Restore focus, but only if it is still inside the panel being torn
      // down. If the closing action moved focus somewhere deliberate — a
      // confirmation handing focus to the next control — stealing it back
      // would undo that.
      const active = document.activeElement;
      const stillInside = active instanceof HTMLElement && panel.contains(active);
      if ((stillInside || active === document.body) && previouslyFocused.current?.isConnected) {
        previouslyFocused.current.focus();
      }
    };
  }, [open, panelRef, initialFocus]);
}
