import { Select } from "./select";
import type { SelectProps } from "./select";

/** The order a list is read in. Set beside the list, not among its filters. */
export function SortSelect(props: Omit<SelectProps, "className" | "aria-label">) {
  return (
    <label className="flex items-center gap-xs text-small text-ink-muted">
      Sort
      <Select
        {...props}
        aria-label="Sort order"
        className="h-[32px] rounded-md border border-border bg-surface px-sm text-small text-ink hover:border-border-strong"
      />
    </label>
  );
}
