"use client";

import type { ReactNode } from "react";

/**
 * Tabs within a detail screen — docs/DESIGN.md §14 (two levels of
 * navigation, never three).
 *
 * The third level belongs on the page, not in the rail: a patient's visits,
 * orders and reports; an order's lines, samples and billing. Today those are
 * stacked full-width sections, so an order detail is 541 lines of vertical
 * scroll.
 *
 * ## Links, not state, where the tab is a place
 *
 * `TabLink` keeps the tab in the URL, so a reload and a shared link land on
 * the same panel. `Tabs` with `onChange` is for a purely visual split that
 * nobody would bookmark. Prefer the former.
 *
 * Scrolls horizontally below the tablet breakpoint rather than wrapping —
 * a wrapped tab row changes height and pushes the content down.
 */
export interface Tab<T extends string> {
  value: T;
  label: string;
  /** A count beside the label — "Samples 3". Omit rather than show zero. */
  count?: number;
}

export function Tabs<T extends string>({
  label,
  value,
  tabs,
  onChange,
  className = "",
}: {
  /** The tab list's accessible name — "Patient sections". */
  label: string;
  value: T;
  tabs: readonly Tab<T>[];
  onChange: (value: T) => void;
  className?: string;
}) {
  function onKeyDown(event: React.KeyboardEvent) {
    const index = tabs.findIndex((tab) => tab.value === value);
    if (index < 0) return;

    /** Wraps at both ends. */
    const select = (position: number) => {
      const wrapped = ((position % tabs.length) + tabs.length) % tabs.length;
      const next = tabs[wrapped];
      if (next) onChange(next.value);
    };

    if (event.key === "ArrowRight") {
      event.preventDefault();
      select(index + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      select(index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      select(0);
    } else if (event.key === "End") {
      event.preventDefault();
      select(tabs.length - 1);
    }
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={`flex gap-xs overflow-x-auto border-b border-border ${className}`}
    >
      {tabs.map((tab) => {
        const selected = tab.value === value;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={selected}
            // Roving tabindex: one tab stop for the whole list, arrows move
            // within it. That is the ARIA pattern, and it keeps a six-tab
            // row from costing six presses to get past.
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.value)}
            className={
              "flex items-center gap-xs border-b-2 px-md py-sm text-body whitespace-nowrap transition-colors duration-fast " +
              (selected
                ? "border-primary font-semibold text-primary"
                : "border-transparent text-ink-secondary hover:border-border-strong hover:text-ink")
            }
          >
            {tab.label}
            {tab.count === undefined ? null : (
              <span className="text-caption text-ink-muted" data-numeric>
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The panel a tab reveals.
 *
 * `tabIndex={0}` because a panel whose content is not itself focusable must
 * still be reachable from the tab — otherwise the keyboard skips straight
 * past the thing the tab just selected.
 */
export function TabPanel({
  id,
  labelledBy,
  children,
}: {
  id?: string;
  labelledBy?: string;
  children: ReactNode;
}) {
  return (
    <div id={id} role="tabpanel" aria-labelledby={labelledBy} tabIndex={0} className="outline-none">
      {children}
    </div>
  );
}
