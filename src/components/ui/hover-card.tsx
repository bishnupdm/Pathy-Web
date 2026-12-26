"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";

/** Long enough that sweeping the pointer down a list opens nothing. */
const OPEN_DELAY_MS = 150;
/** Long enough to cross the gap from the link onto the card. */
const CLOSE_DELAY_MS = 120;
/** Matches `duration-slow`; the card is removed once it has faded. */
const FADE_MS = 200;

const WIDTH = 288;
const GAP = 6;
const EDGE = 8;

interface Position {
  left: number;
  top?: number;
  bottom?: number;
}

/** Below the link, or above it where there is more room there. */
function positionFor(rect: DOMRect): Position {
  const left = Math.max(EDGE, Math.min(rect.left, window.innerWidth - WIDTH - EDGE));
  const below = window.innerHeight - rect.bottom;
  return below >= rect.top || below > 280
    ? { left, top: rect.bottom + GAP }
    : { left, bottom: window.innerHeight - rect.top + GAP };
}

/**
 * A link that shows a card of details while it is pointed at or focused.
 *
 * The card is a preview of the page the link opens, never the only place a
 * fact lives: a touch screen has no hover, and a tap goes straight there.
 *
 * It is drawn in a portal at a fixed position because the tables it is used
 * in scroll sideways, and a scrolling box clips anything hanging out of it.
 * The pointer may move onto the card, so its text can be selected; Escape
 * and scrolling both put it away.
 */
export function HoverCardLink({
  href,
  card,
  className = "text-ink hover:underline",
  children,
}: {
  href: string;
  /** The details. Plain content — nothing in it can be reached by Tab. */
  card: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  const linkRef = useRef<HTMLAnchorElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const [position, setPosition] = useState<Position | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => () => clearTimeout(timer.current), []);

  function show(delay: number): void {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (!linkRef.current) return;
      setPosition(positionFor(linkRef.current.getBoundingClientRect()));
      setLeaving(false);
    }, delay);
  }

  function hide(delay: number): void {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setLeaving(true);
      timer.current = setTimeout(() => setPosition(null), FADE_MS);
    }, delay);
  }

  const open = position !== null;
  useEffect(() => {
    if (!open) return;

    function dismiss(): void {
      clearTimeout(timer.current);
      setPosition(null);
    }
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") dismiss();
    }

    // Capture, because the scroll may belong to the table rather than the page.
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <>
      <Link
        ref={linkRef}
        href={href}
        className={className}
        aria-describedby={open ? id : undefined}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") show(OPEN_DELAY_MS);
        }}
        onPointerLeave={() => hide(CLOSE_DELAY_MS)}
        onFocus={(event) => {
          if (event.currentTarget.matches(":focus-visible")) show(0);
        }}
        onBlur={() => hide(0)}
      >
        {children}
      </Link>

      {position === null
        ? null
        : createPortal(
            <div
              id={id}
              role="tooltip"
              style={{ ...position, width: WIDTH }}
              onPointerEnter={() => show(0)}
              onPointerLeave={() => hide(CLOSE_DELAY_MS)}
              className={
                "fixed z-(--z-overlay) rounded-xl border border-border bg-surface p-lg shadow-popover " +
                "transition-[opacity,translate] duration-slow ease-out " +
                "starting:translate-y-1 starting:opacity-0 " +
                (leaving ? "translate-y-1 opacity-0" : "translate-y-0 opacity-100")
              }
            >
              {card}
            </div>,
            document.body,
          )}
    </>
  );
}
