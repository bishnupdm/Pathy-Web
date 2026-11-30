"use client";

import { useId } from "react";
import { X } from "lucide-react";
import type { ReactNode } from "react";

/**
 * The row above every list — docs/DESIGN.md §39.
 *
 * Seven screens each declare a private `function Filter({ label, children })`
 * and lay their controls out in a wrapping flex row, so no two filter rows
 * are quite alike and the densest of them (visits, with five controls, a
 * search box and a clear button) has no structure at all.
 *
 * Search occupies the first slot and grows; filters follow at a fixed width;
 * active filters render as removable chips beneath.
 *
 * ## Filtering is the server's
 *
 * This is presentation only. Narrowing a page in the browser would leave the
 * row count describing a different set from the rows, which is why every
 * list screen passes its filter values through to the API instead
 * (docs/UI_UX.md §5.1). A changed filter also resets to page one — the
 * list hook does that, not this component.
 */
export function FilterBar({
  search,
  children,
  chips,
  className = "",
}: {
  /** The `SearchInput`, or a form wrapping one where Enter must submit. */
  search?: ReactNode;
  /** `FilterField`s. Keep three or fewer inline; the rest belong in a popover. */
  children?: ReactNode;
  /** Active filters, as removable chips. */
  chips?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-md ${className}`}>
      <div className="flex flex-wrap items-end gap-md">
        {search ? <div className="min-w-[240px] flex-1">{search}</div> : null}
        {children}
      </div>

      {chips ? <div className="flex flex-wrap items-center gap-sm">{chips}</div> : null}
    </div>
  );
}

/**
 * One labelled filter control.
 *
 * The label is always present and visible (docs/DESIGN.md §20) — a bare
 * `<select>` reading "All stages" does not say what it filters.
 *
 * It renders a `<label>` wrapping its control, so the caller's `<select>`
 * needs no id of its own. A control that cannot be wrapped — a composite
 * such as `DateRange` — carries its own labelling and goes in the bar
 * directly rather than through this.
 */
export function FilterField({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  const hintId = useId();

  return (
    <label className="flex flex-col gap-xs">
      <span className="text-label text-ink-muted">{label}</span>
      {children}
      {hint ? (
        <span id={hintId} className="text-caption text-ink-muted">
          {hint}
        </span>
      ) : null}
    </label>
  );
}

/**
 * The shared class for a bare filter control, so a `<select>` in the bar
 * matches the `SearchInput` beside it.
 *
 * Exported as a string rather than wrapped in a component because a native
 * `<select>` is the right control here — a custom listbox is a dependency
 * and an accessibility liability this product does not need — and the
 * caller owns its options.
 */
export const FILTER_CONTROL =
  "h-(--control-height-desktop) rounded-md border border-border-strong bg-surface px-md " +
  "text-body text-ink transition-colors duration-fast hover:border-ink-muted " +
  "disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-ink-disabled";

/**
 * An active filter, shown beneath the bar so that a narrowed list always
 * says *why* it is narrowed.
 *
 * This matters most where a link preset the filter: a dashboard tile that
 * lands on `/samples?status=RECEIVED` must not look like the whole list
 * (docs/UI_UX.md §5.3).
 */
export function FilterChip({
  label,
  value,
  onRemove,
}: {
  label: string;
  value: string;
  onRemove: () => void;
}) {
  return (
    <span className="inline-flex items-center gap-xs rounded-pill bg-primary-soft py-xs pr-xs pl-md text-caption text-primary">
      <span>
        <span className="font-medium">{label}:</span> {value}
      </span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove the ${label.toLowerCase()} filter`}
        className="rounded-pill p-[2px] transition-colors duration-fast hover:bg-primary/12"
      >
        <X aria-hidden="true" className="size-3" />
      </button>
    </span>
  );
}
