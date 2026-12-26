"use client";

import { useId } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import type { ComponentPropsWithRef, ReactNode } from "react";

/**
 * Filters as one white card of labelled boxes, each with its label set into
 * its top edge. On trial on `/bills`; `FilterBar` is what every other list
 * uses.
 *
 *     <FilterCard onClear={narrowed ? clear : undefined}>
 *       <FilterSearch label="Search bills" value={…} onChange={…} />
 *       <FilterSelect label="Status" icon={<ListChecks … />} …>…</FilterSelect>
 *     </FilterCard>
 *
 * Every box always states its value, so there are no chips repeating them
 * underneath: a box that is narrowing the list is outlined in the brand
 * colour, and one button puts them all back.
 */
export function FilterCard({
  children,
  onClear,
}: {
  children: ReactNode;
  /** Pass it only while something is narrowed; the button follows. */
  onClear?: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-md gap-y-lg rounded-xl border border-border bg-surface px-lg pt-lg pb-md">
      {children}
      {onClear ? (
        <button
          type="button"
          onClick={onClear}
          className="inline-flex h-[44px] items-center gap-xs rounded-md px-sm text-small text-ink-secondary transition-colors duration-fast hover:bg-surface-subtle hover:text-ink"
        >
          <X aria-hidden="true" className="size-4" />
          Clear
        </button>
      ) : null}
    </div>
  );
}

/** The box, and the label sitting in its border. */
function Box({
  id,
  label,
  active,
  className,
  children,
}: {
  id: string;
  label: string;
  active: boolean;
  className: string;
  children: ReactNode;
}) {
  return (
    <div
      className={
        `field-group relative h-[44px] rounded-lg border transition-colors duration-fast ${className} ` +
        (active ? "border-primary" : "border-border hover:border-border-strong")
      }
    >
      <label
        htmlFor={id}
        className="absolute -top-[9px] left-sm z-1 bg-surface px-xs text-caption text-ink-muted"
      >
        {label}
      </label>
      {children}
    </div>
  );
}

const CONTROL =
  "h-full w-full rounded-lg bg-transparent text-body text-ink placeholder:text-ink-muted ";

export function FilterSearch({
  label,
  onClear,
  ...props
}: { label: string; onClear: () => void; value: string } & ComponentPropsWithRef<"input">) {
  const id = useId();

  return (
    <Box id={id} label={label} active={props.value !== ""} className="min-w-[200px] flex-[1.4]">
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-md size-4 -translate-y-1/2 text-ink-muted"
      />
      <input
        {...props}
        id={id}
        type="search"
        className={`${CONTROL} ${props.value === "" ? "pr-xs" : "pr-9"} pl-9 [&::-webkit-search-cancel-button]:appearance-none`}
      />
      {props.value === "" ? null : (
        <button
          type="button"
          onClick={onClear}
          aria-label={`Clear ${label.toLowerCase()}`}
          className="absolute top-1/2 right-sm -translate-y-1/2 rounded-sm p-xs text-ink-muted hover:text-ink"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      )}
    </Box>
  );
}

/**
 * A native `<select>` that fills its box, so all of it is the target and a
 * phone still opens its own picker.
 */
export function FilterSelect({
  label,
  icon,
  active,
  children,
  ...props
}: {
  label: string;
  /** A 14px icon, drawn in a tinted disc. Decorative. */
  icon: ReactNode;
  /** Whether it is narrowing the list. */
  active: boolean;
  children: ReactNode;
} & ComponentPropsWithRef<"select">) {
  const id = useId();

  return (
    <Box id={id} label={label} active={active} className="min-w-[166px] flex-1">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-sm flex size-[26px] -translate-y-1/2 items-center justify-center rounded-pill bg-primary-soft text-primary"
      >
        {icon}
      </span>
      <select
        {...props}
        id={id}
        className={`${CONTROL} cursor-pointer appearance-none truncate pr-8 pl-[42px]`}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-md size-4 -translate-y-1/2 text-ink-muted"
      />
    </Box>
  );
}

/** One end of a custom window — `YYYY-MM-DD`, or empty for unbounded. */
export function FilterDate({
  label,
  value,
  ...props
}: { label: string; value: string } & ComponentPropsWithRef<"input">) {
  const id = useId();

  return (
    <Box id={id} label={label} active={value !== ""} className="min-w-[140px] flex-1">
      <input {...props} id={id} type="date" value={value} className={`${CONTROL} px-sm`} />
    </Box>
  );
}
