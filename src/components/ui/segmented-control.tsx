"use client";

import { useId } from "react";

/**
 * A small set of mutually exclusive choices, all visible at once —
 * docs/DESIGN.md §39.
 *
 * For the two or three statuses a screen actually opens on: OPEN /
 * COMPLETED / ALL on visits, OUTSTANDING / RECEIVED on samples. A `<select>`
 * hides the options behind a click; this does not, and the common case
 * becomes one gesture instead of two.
 *
 * Use a `SelectField` instead once there are more than about four options,
 * or when the list is data rather than a fixed set — departments, branches.
 *
 * It is a radio group, not a row of buttons: that is what gives arrow-key
 * movement, a single tab stop, and the right announcement.
 */
export interface Segment<T extends string> {
  value: T;
  label: string;
  /** Optional count — "Failed 3". Rendered after the label, never instead. */
  count?: number;
}

export function SegmentedControl<T extends string>({
  label,
  value,
  segments,
  onChange,
  className = "",
}: {
  /** The group's accessible name — "Status", "Turnaround". */
  label: string;
  value: T;
  segments: readonly Segment<T>[];
  onChange: (value: T) => void;
  className?: string;
}) {
  const name = useId();

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={
        "inline-flex h-(--control-height-desktop) items-center gap-xs rounded-md " +
        `border border-border bg-surface-subtle p-xs ${className}`
      }
    >
      {segments.map((segment) => {
        const id = `${name}-${segment.value}`;
        const selected = segment.value === value;

        return (
          <label
            key={segment.value}
            htmlFor={id}
            className={
              "flex cursor-pointer items-center gap-xs rounded-sm px-md py-xs text-small whitespace-nowrap transition-colors duration-fast " +
              // The radio itself is visually hidden, so its focus ring is
              // invisible too — the ring has to be drawn on the chip the
              // user can actually see (docs/DESIGN.md §57).
              "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary " +
              // The selected segment is a raised white chip on the inset
              // band, so selection reads without relying on colour alone.
              (selected
                ? "bg-surface font-semibold text-ink shadow-subtle"
                : "text-ink-secondary hover:text-ink")
            }
          >
            <input
              id={id}
              type="radio"
              name={name}
              value={segment.value}
              checked={selected}
              onChange={() => onChange(segment.value)}
              // Visually hidden rather than `display: none`, which would
              // take it out of the tab order and the radio group entirely.
              className="sr-only-label"
            />
            {segment.label}
            {segment.count === undefined ? null : (
              <span className={selected ? "text-ink-secondary" : "text-ink-muted"} data-numeric>
                {segment.count}
              </span>
            )}
          </label>
        );
      })}
    </div>
  );
}
