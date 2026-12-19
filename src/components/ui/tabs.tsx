"use client";

import { useRef } from "react";
import type { ReactNode } from "react";
import Link from "next/link";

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
 * `TabLinks` (below) keeps the tab in the URL, so a reload and a shared link
 * land on the same panel. `Tabs` with `onChange` is for a purely visual split
 * that nobody would bookmark. Prefer the former.
 *
 * Scrolls horizontally below the tablet breakpoint rather than wrapping —
 * a wrapped tab row changes height and pushes the content down.
 */
export interface Tab<T extends string> {
  value: T;
  label: string;
  /** A count beside the label — "Samples 3". Omit rather than show zero. */
  count?: number;
  /**
   * Present but not yet openable — added for the registration workspace's
   * step rail (Phase UI-13), where step ③ exists from the start and cannot
   * be reached until a visit does.
   *
   * It is deliberately rendered rather than hidden: the shape of a task
   * should be visible before the task is done. Arrow keys skip it, so the
   * roving tabindex never lands on something that cannot be selected, and
   * `aria-disabled` says so rather than `disabled`, which would take it out
   * of the tab list entirely.
   */
  disabled?: boolean;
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

    /**
     * Wraps at both ends, and steps over anything disabled.
     *
     * `step` is the direction, so a sweep from either end cannot settle on
     * a tab that refuses selection. A row with nothing selectable but the
     * current tab leaves it where it is.
     */
    const select = (position: number, step: number) => {
      for (let attempt = 0; attempt < tabs.length; attempt += 1) {
        const wrapped = (((position + attempt * step) % tabs.length) + tabs.length) % tabs.length;
        const next = tabs[wrapped];
        if (next && next.disabled !== true) {
          onChange(next.value);
          return;
        }
      }
    };

    if (event.key === "ArrowRight") {
      event.preventDefault();
      select(index + 1, 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      select(index - 1, -1);
    } else if (event.key === "Home") {
      event.preventDefault();
      select(0, 1);
    } else if (event.key === "End") {
      event.preventDefault();
      select(tabs.length - 1, -1);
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
        const unavailable = tab.disabled === true && !selected;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-disabled={unavailable ? true : undefined}
            // Roving tabindex: one tab stop for the whole list, arrows move
            // within it. That is the ARIA pattern, and it keeps a six-tab
            // row from costing six presses to get past.
            tabIndex={selected ? 0 : -1}
            onClick={unavailable ? undefined : () => onChange(tab.value)}
            className={
              "flex items-center gap-xs border-b-2 px-md py-sm text-body whitespace-nowrap transition-colors duration-fast " +
              (selected
                ? "border-primary font-semibold text-primary"
                : unavailable
                  ? "cursor-not-allowed border-transparent text-ink-disabled"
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

/**
 * A tab row whose tabs are **places** — one `<Link>` each, selected by the
 * URL rather than by state.
 *
 * Promised by this file's own docstring since UI-13 and implemented when the
 * four operational queues became one screen (`/operations`): a tab that
 * replaced a route has to keep what a route gave you — bookmarkable,
 * shareable, middle-clickable, and restored on reload. `Tabs` above is still
 * the right component for a split nobody would bookmark.
 *
 * ## Manual activation, because selecting is navigating
 *
 * Arrows move **focus**; Enter follows the link. That is the ARIA tabs
 * pattern's manual-activation variant, and it is the correct one here — with
 * automatic activation, arrowing across four tabs would fire four
 * navigations and four rounds of requests.
 */
export interface TabLinkItem<T extends string> {
  value: T;
  label: string;
  href: string;
  /** A count beside the label. Omit rather than show zero, or where unknown. */
  count?: number;
}

export function TabLinks<T extends string>({
  label,
  value,
  tabs,
  className = "",
}: {
  label: string;
  value: T;
  tabs: readonly TabLinkItem<T>[];
  className?: string;
}) {
  const refs = useRef(new Map<T, HTMLAnchorElement>());

  function onKeyDown(event: React.KeyboardEvent) {
    const index = tabs.findIndex((tab) => tab.value === value);
    if (index < 0) return;

    const focus = (position: number) => {
      const wrapped = ((position % tabs.length) + tabs.length) % tabs.length;
      const next = tabs[wrapped];
      if (next) refs.current.get(next.value)?.focus();
    };

    if (event.key === "ArrowRight") {
      event.preventDefault();
      focus(index + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      focus(index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focus(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focus(tabs.length - 1);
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
          <Link
            key={tab.value}
            href={tab.href}
            role="tab"
            aria-selected={selected}
            aria-current={selected ? "page" : undefined}
            tabIndex={selected ? 0 : -1}
            ref={(node) => {
              if (node) refs.current.set(tab.value, node);
              else refs.current.delete(tab.value);
            }}
            className={
              "flex items-center gap-xs border-b-2 px-md py-sm text-body whitespace-nowrap transition-colors duration-fast " +
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary " +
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
          </Link>
        );
      })}
    </div>
  );
}
