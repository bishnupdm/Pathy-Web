"use client";

import { useCallback, useEffect, useState } from "react";

import type { Choice } from "./use-order-selection";

export interface CatalogueCursor {
  /** The option the keyboard is on, or null when there is nothing to add. */
  activeId: string | null;
  /** The rows movement may land on: everything not already in the order. */
  addable: readonly Choice[];
  /** Add a row and move the cursor past it — a click or `Enter`. */
  pick: (choice: Choice) => void;
  /**
   * `↓` `↑` `Enter`, where they belong to the list.
   *
   * Returns true when the key was handled, so a caller can keep its own
   * bindings — `Esc` clearing the search box — without a second `if` chain
   * that could disagree about precedence.
   */
  onKeyDown: (event: React.KeyboardEvent) => boolean;
}

/**
 * The keyboard over a catalogue listbox — docs/UI_IMPLEMENTATION_PLAN.md
 * §G.5.
 *
 * A receptionist ordering a six-test panel should not touch the mouse once,
 * and two screens now assemble orders, so the three things that make that
 * claim true rather than decorative live here once:
 *
 * - **The cursor is a row id, not an index.** An index into a list that is
 *   refetched on every keystroke points at a different row each time it
 *   arrives. An id either still exists in the list or does not, and
 *   `activeId` decides that in one expression — no clamping, no reset
 *   effect, and no render in which the highlight is on a row that is not
 *   there.
 * - **The active row is scrolled into view.** The list is bounded so the
 *   selection stays beside it rather than below it, which means the
 *   highlight can be below the fold, which means moving it has to bring it
 *   back.
 * - **Movement skips what is already added**, so `Enter` always adds
 *   something. An added row stays visible and says so, but the cursor never
 *   rests on one — pressing `Enter` on it did nothing, silently, which reads
 *   as a broken key rather than as a duplicate being prevented.
 *
 * `Home` and `End` are deliberately *not* bound: they belong to the caret in
 * a text box, and docs/DESIGN.md §58 forbids a shortcut that interferes with
 * normal text input.
 */
export function useCatalogueCursor({
  /** Every row the caller renders, in the order it renders them. */
  flattened,
  chosenIds,
  optionDomId,
  onAdd,
}: {
  flattened: readonly Choice[];
  chosenIds: ReadonlySet<string>;
  optionDomId: (id: string) => string;
  onAdd: (choice: Choice) => void;
}): CatalogueCursor {
  /** What the user last moved to; `activeId` decides whether it still exists. */
  const [wanted, setWanted] = useState<string | null>(null);

  const addable = flattened.filter((choice) => !chosenIds.has(choice.item.id));

  const activeId =
    wanted !== null && addable.some((choice) => choice.item.id === wanted)
      ? wanted
      : (addable[0]?.item.id ?? null);

  useEffect(() => {
    if (activeId === null) return;
    const node = document.getElementById(optionDomId(activeId));
    // jsdom has no layout engine and does not implement `scrollIntoView`.
    if (node && typeof node.scrollIntoView === "function") {
      node.scrollIntoView({ block: "nearest" });
    }
  }, [activeId, optionDomId]);

  const pick = useCallback(
    (choice: Choice) => {
      if (chosenIds.has(choice.item.id)) return;

      // The highlight moves to the next row that can still be added, so a
      // run of `Enter` presses walks down the list. Letting `activeId` fall
      // back would snap it to the top the moment the highlighted row was
      // added.
      const at = addable.findIndex((candidate) => candidate.item.id === choice.item.id);
      const next = at === -1 ? null : (addable[at + 1] ?? addable[at - 1] ?? null);
      setWanted(next?.item.id ?? null);

      onAdd(choice);
    },
    [addable, chosenIds, onAdd],
  );

  function move(delta: 1 | -1): void {
    if (addable.length === 0) return;
    const at = addable.findIndex((choice) => choice.item.id === activeId);
    const next = (at + delta + addable.length) % addable.length;
    setWanted(addable[next]?.item.id ?? null);
  }

  function onKeyDown(event: React.KeyboardEvent): boolean {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      move(1);
      return true;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      move(-1);
      return true;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      const target = addable.find((choice) => choice.item.id === activeId);
      if (target) pick(target);
      return true;
    }

    return false;
  }

  return { activeId, addable, pick, onKeyDown };
}
