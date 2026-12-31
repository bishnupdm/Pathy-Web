import { useEffect, useRef } from "react";
import type { RefObject } from "react";

/**
 * What a list opened by a button shares, whichever list it is: `Select`'s and
 * `Menu`'s.
 *
 * Both are drawn in a portal at a fixed position. A table scrolls inside its
 * own box, and a scrolling box cuts off whatever hangs out of it.
 */

/** Between the button and its list. */
export const GAP = 4;
/** Between the list and the edge of the window. */
export const EDGE = 8;

/**
 * Where the list is drawn: the dialog the button is in, or the page. Inside a
 * dialog's own element, or a screen reader told that the rest of the page is
 * inert could not reach the list.
 */
export function hostOf(button: HTMLElement): Element {
  return button.closest('[aria-modal="true"]') ?? document.body;
}

/**
 * Closes the list on a press outside it, and when anything behind it scrolls
 * or the window changes size, since it would no longer be beside its button.
 */
export function useClosing({
  open,
  buttonRef,
  listRef,
  onClose,
}: {
  open: boolean;
  buttonRef: RefObject<HTMLElement | null>;
  listRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}): void {
  // Usually an inline function, which would set everything up again each render.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: PointerEvent): void {
      const target = event.target as Node;
      if (!buttonRef.current?.contains(target) && !listRef.current?.contains(target)) {
        closeRef.current();
      }
    }
    function onScroll(event: Event): void {
      if (!listRef.current?.contains(event.target as Node)) closeRef.current();
    }
    function onResize(): void {
      closeRef.current();
    }

    document.addEventListener("pointerdown", onPointerDown);
    // Capture, because the scroll may belong to a table or a drawer.
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open, buttonRef, listRef]);
}
