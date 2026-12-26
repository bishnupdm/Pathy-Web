"use client";

import { useId } from "react";
import { Search, X } from "lucide-react";

import type { ComponentPropsWithRef } from "react";

/**
 * Search — docs/DESIGN.md §39: discoverable, never behind a menu.
 *
 * `type="search"` so the browser offers its own clear affordance, and the
 * label is present for screen readers even though it is visually hidden —
 * the magnifying-glass convention is visual only.
 *
 * ## The id is generated
 *
 * It used to be the literal string `search-input`, which meant two of these
 * on one page produced duplicate ids and a label pointing at whichever the
 * browser found first. Nothing renders two today; the filter bar makes that
 * a matter of time (docs/UI_IMPLEMENTATION_PLAN.md §J.2 #5).
 *
 * ## It is deliberately not a form
 *
 * The sample worklist wraps this in its own `<form>` so that a barcode
 * scanner's trailing Enter submits and jumps to the specimen. A form
 * element in here would nest inside that one, which is invalid and would
 * break the scan. Callers that want submit behaviour wrap it, as that screen
 * does.
 *
 * ## It accepts a ref
 *
 * Props are `ComponentPropsWithRef<"input">`, so `ref` reaches the input
 * like any other prop — React 19 passes it to a function component without
 * `forwardRef`. The reception desk needs it: the whole interaction is scan,
 * look, accept, scan, and focus has to come back to this box after every
 * accept (docs/UI_IMPLEMENTATION_PLAN.md §S.6.3).
 */
export function SearchInput({
  label = "Search",
  onClear,
  className = "",
  ...props
}: {
  label?: string;
  /**
   * Shows a clear button while the box has a value. Optional: the native
   * `type="search"` affordance exists in some browsers and not others, and
   * a dense operational screen should not depend on which.
   */
  onClear?: () => void;
} & ComponentPropsWithRef<"input">) {
  const id = useId();
  const hasValue = typeof props.value === "string" && props.value.length > 0;

  return (
    <div className={`relative w-full max-w-80 ${className}`}>
      <label className="sr-only-label" htmlFor={id}>
        {label}
      </label>

      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-md size-4 -translate-y-1/2 text-ink-muted"
      />

      <input
        {...props}
        id={id}
        type="search"
        className={
          "h-(--control-height-desktop) w-full rounded-md border border-border-strong bg-surface " +
          "pl-9 text-body text-ink transition-colors duration-fast " +
          "placeholder:text-ink-disabled hover:border-ink-muted aria-invalid:border-error " +
          // Room for the clear button, and the browser's own control is
          // suppressed so the two cannot both appear.
          (onClear ? "pr-9 " : "pr-md ") +
          "[&::-webkit-search-cancel-button]:appearance-none"
        }
      />

      {onClear && hasValue ? (
        <button
          type="button"
          onClick={onClear}
          aria-label={`Clear ${label.toLowerCase()}`}
          className="absolute top-1/2 right-xs -translate-y-1/2 rounded-sm p-xs text-ink-muted transition-colors duration-fast hover:bg-surface-subtle hover:text-ink"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      ) : null}
    </div>
  );
}
