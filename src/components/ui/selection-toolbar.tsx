import type { ReactNode } from "react";

import { Button } from "./button";
import { Surface } from "./surface";

/**
 * What is selected, and what can be done with it — docs/DESIGN.md §41.
 *
 * ## The hard part is the selection that is off-screen
 *
 * A collection room labels a tray at a time, and a tray is assembled from
 * more than one screenful — so selection deliberately **survives paging and
 * filtering**. The cost of that is a selected row the operator cannot see,
 * which is precisely why §41 wants the count always visible while anything
 * is selected, with its own Clear.
 *
 * This component makes the off-page part explicit rather than leaving the
 * reader to infer it from a number that does not match the ticks in front
 * of them.
 *
 * It renders nothing at all when nothing is selected: a permanent empty
 * toolbar is a row of chrome that never earns its height.
 */
export function SelectionToolbar({
  count,
  /** How many of `count` are rows currently on screen. */
  visibleCount,
  noun,
  pluralNoun,
  onClear,
  children,
}: {
  count: number;
  visibleCount: number;
  /** "sample", "report" — used in the count and the Clear label. */
  noun: string;
  pluralNoun?: string;
  onClear: () => void;
  /** The actions. Each must name the count in its accessible label. */
  children: ReactNode;
}) {
  if (count === 0) return null;

  const plural = pluralNoun ?? `${noun}s`;
  const label = count === 1 ? noun : plural;
  const elsewhere = count - visibleCount;

  return (
    <Surface
      level="band"
      // `role="status"` so the count is announced as it changes: a reader
      // who cannot see the ticks has no other way to know what an action
      // is about to apply to.
      role="status"
      className="flex flex-wrap items-center justify-between gap-md px-lg py-md"
    >
      <p className="text-small text-ink">
        <span className="font-semibold" data-numeric>
          {count}
        </span>{" "}
        {label} selected
        {elsewhere > 0 ? (
          <span className="text-ink-secondary">
            {" · "}
            <span data-numeric>{elsewhere}</span> on other pages
          </span>
        ) : null}
      </p>

      <div className="flex flex-wrap items-center gap-sm">
        <Button
          type="button"
          variant="ghost"
          onClick={onClear}
          aria-label={`Clear the selection of ${String(count)} ${label}`}
        >
          Clear
        </Button>
        {children}
      </div>
    </Surface>
  );
}
