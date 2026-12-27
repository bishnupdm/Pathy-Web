"use client";

import { useEffect, useState } from "react";
import type { CSSProperties, FocusEvent, PointerEvent, ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";

/**
 * An icon in a small, faint square at the end of a row, with its name in a
 * tip. `IconLink` goes somewhere; `IconAction` does something.
 *
 *     <IconLink href="/billing/…" label="View bill" icon={<Eye … />} />
 *     <IconAction onClick={…} label="Print bill" icon={<Printer … />} />
 *
 * The tip is drawn here instead of using `title`, which the browser delays
 * by about a second and never shows to a keyboard. It is `aria-hidden`
 * because the control already carries the label as its name.
 */
const SQUARE =
  "inline-flex size-[28px] shrink-0 items-center justify-center rounded-sm " +
  "border transition-colors duration-fast disabled:cursor-wait disabled:opacity-50 ";

const TONES = {
  plain: "border-border text-ink-muted hover:border-border-strong hover:text-primary",
  /** The one action in a row worth noticing. It fills when pointed at. */
  primary:
    "border-transparent bg-primary-soft text-primary " +
    "hover:bg-primary hover:bg-button-gradient hover:text-surface",
};

const GAP = 6;
/** Wider than half of any tip, so one centred here cannot leave the window. */
const ROOM = 80;

/** Above the icon, or under it at the top of the window. */
function placeFor(rect: DOMRect): CSSProperties {
  const middle = rect.left + rect.width / 2;
  const across: CSSProperties =
    window.innerWidth - middle < ROOM
      ? { right: window.innerWidth - rect.right }
      : { left: Math.max(ROOM, middle), transform: "translateX(-50%)" };
  return rect.top < 40
    ? { ...across, top: rect.bottom + GAP }
    : { ...across, bottom: window.innerHeight - rect.top + GAP };
}

/**
 * The tip, in a portal at a fixed position: inside a table it slid under the
 * sticky header on the first row and made the table scroll at the last column.
 */
function useTip(label: string) {
  const [place, setPlace] = useState<CSSProperties | null>(null);
  const hide = () => setPlace(null);

  const open = place !== null;
  useEffect(() => {
    if (!open) return;
    const dismiss = () => setPlace(null);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
    };
    // Capture, because the scroll may belong to the table.
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return {
    handlers: {
      onPointerEnter: (event: PointerEvent<HTMLElement>) => {
        // A tap is the action itself, not a question about it.
        if (event.pointerType === "mouse") {
          setPlace(placeFor(event.currentTarget.getBoundingClientRect()));
        }
      },
      onPointerLeave: hide,
      onFocus: (event: FocusEvent<HTMLElement>) => {
        if (event.currentTarget.matches(":focus-visible")) {
          setPlace(placeFor(event.currentTarget.getBoundingClientRect()));
        }
      },
      onBlur: hide,
    },
    hide,
    tip:
      place === null
        ? null
        : createPortal(
            <span
              aria-hidden="true"
              style={place}
              className="pointer-events-none fixed z-(--z-overlay) rounded-md bg-ink px-sm py-xs text-caption whitespace-nowrap text-surface shadow-popover"
            >
              {label}
            </span>,
            document.body,
          ),
  };
}

export function IconLink({
  label,
  icon,
  href,
  warning,
}: {
  label: string;
  icon: ReactNode;
  href: string;
  /** What is wrong behind this link: a yellow `!` on its corner, and the tip. */
  warning?: string;
}) {
  const { handlers, hide, tip } = useTip(warning ?? label);
  return (
    <>
      <Link
        href={href}
        aria-label={warning === undefined ? label : `${label}. ${warning}`}
        className={`relative ${SQUARE}${TONES.plain}`}
        {...handlers}
        onClick={hide}
      >
        {icon}
        {warning === undefined ? null : (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 -right-1.5 inline-flex size-4 items-center justify-center rounded-sm bg-warning-fill text-caption leading-none font-bold text-ink"
          >
            !
          </span>
        )}
      </Link>
      {tip}
    </>
  );
}

export function IconAction({
  label,
  icon,
  onClick,
  disabled = false,
  tone = "plain",
}: {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: keyof typeof TONES;
}) {
  const { handlers, hide, tip } = useTip(label);
  return (
    <>
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        className={SQUARE + TONES[tone]}
        {...handlers}
        onClick={() => {
          // A button that disables itself never hears the pointer leave.
          hide();
          onClick();
        }}
      >
        {icon}
      </button>
      {tip}
    </>
  );
}

/** The next step for a row, in words: for where an icon would need learning. */
export const ROW_ACTION =
  "inline-flex h-[28px] shrink-0 items-center rounded-sm bg-primary-soft px-md text-small " +
  "font-medium whitespace-nowrap text-primary transition-colors duration-fast " +
  "hover:bg-primary hover:bg-button-gradient hover:text-surface disabled:cursor-wait disabled:opacity-50";
