"use client";

import { useId } from "react";

/**
 * A from/to pair with a clear — docs/DESIGN.md §39.
 *
 * Four screens build this by hand today as a From field, a To field and an
 * "Any date" button, each with its own markup and its own label wording.
 *
 * ## The default is the caller's, and it matters
 *
 * A date default is an opinion about what the screen is for, and the two
 * opinions in this product are deliberately opposite: visits, orders and
 * samples open on today, because "what is happening now" is the question;
 * billing opens with **no** date filter, because an unpaid invoice from last
 * month is exactly the one that must not be hidden. This component takes
 * whatever it is given and never supplies a default of its own.
 */
export function DateRange({
  label = "Date",
  from,
  to,
  onChange,
  clearLabel = "Any date",
}: {
  label?: string;
  /** `YYYY-MM-DD`, or empty for unbounded. */
  from: string;
  to: string;
  onChange: (range: { from: string; to: string }) => void;
  clearLabel?: string;
}) {
  const fromId = useId();
  const toId = useId();
  const bounded = from !== "" || to !== "";

  const control =
    "h-(--control-height-desktop) rounded-md border border-border-strong bg-surface px-md " +
    "text-body text-ink transition-colors duration-fast hover:border-ink-muted";

  return (
    <fieldset className="flex flex-col gap-xs">
      <legend className="text-label text-ink-muted">{label}</legend>

      <div className="flex flex-wrap items-center gap-sm">
        <label htmlFor={fromId} className="sr-only-label">
          {label} from
        </label>
        <input
          id={fromId}
          type="date"
          value={from}
          max={to === "" ? undefined : to}
          onChange={(event) => onChange({ from: event.target.value, to })}
          className={control}
        />

        <span aria-hidden="true" className="text-small text-ink-muted">
          –
        </span>

        <label htmlFor={toId} className="sr-only-label">
          {label} to
        </label>
        <input
          id={toId}
          type="date"
          value={to}
          min={from === "" ? undefined : from}
          onChange={(event) => onChange({ from, to: event.target.value })}
          className={control}
        />

        {bounded ? (
          <button
            type="button"
            onClick={() => onChange({ from: "", to: "" })}
            className="rounded-sm px-sm py-xs text-small text-ink-secondary transition-colors duration-fast hover:bg-surface-subtle hover:text-ink"
          >
            {clearLabel}
          </button>
        ) : null}
      </div>
    </fieldset>
  );
}
