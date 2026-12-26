"use client";

import { useEffect, useState } from "react";

/** Where a keystroke belongs to whoever is typing, not to the list. */
const TYPING_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/**
 * `j` / `k` / `Enter` over the rows of a list — docs/UI_UX.md §12.
 *
 * The worklist is the laboratory's primary daily screen: a technician works
 * down it all morning, and reaching for the mouse for each line is the
 * difference between a tool and a form. §12 defines these three keys for
 * *any* list, so the guards below live here rather than in the one screen
 * that uses them today — the next adopter must not have to rediscover them.
 *
 * ## The cursor is a row id, not an index
 *
 * Paging, filtering and the search debounce all replace the row array
 * underneath this hook. An index would then point at a different piece of
 * work than the one highlighted a moment ago, which on this screen means
 * opening the wrong patient's test. An id that has gone simply stops being
 * found, and movement restarts from the top.
 *
 * ## It never takes a key away from anything else
 *
 * - Nothing fires while the target is an input, a textarea, a select or a
 *   contenteditable: a search box — or the ⌘K palette's field — swallows
 *   `j` as a letter, which is what somebody typing meant by it.
 * - Nothing fires with a modifier held, so browser and assistive-technology
 *   bindings are untouched.
 * - `Enter` on a focused link or button is that control's, not the list's.
 *   The cells still contain real links and the tab order is unchanged; this
 *   is an addition for the hand already on the keyboard, not a replacement
 *   for tabbing (`DataTable`'s `rowHref` contract).
 * - `Enter` with no cursor yet does nothing at all.
 */
export function useRowCursor<T>({
  rows,
  rowKey,
  onOpen,
}: {
  rows: readonly T[];
  rowKey: (row: T) => string;
  /** Usually a `router.push` to the row's own screen. */
  onOpen: (row: T) => void;
}): {
  /** The cursored row's key, or null before the first `j`. */
  cursor: string | null;
  isCursor: (row: T) => boolean;
} {
  const [cursor, setCursor] = useState<string | null>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "j" && event.key !== "k" && event.key !== "Enter") return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (rows.length === 0) return;

      const target = event.target;
      if (target instanceof HTMLElement) {
        if (target.isContentEditable || TYPING_TAGS.has(target.tagName)) return;
        if (event.key === "Enter" && target.closest("a,button")) return;
        // Letters typed at a dropdown look for an option.
        if (target.closest('[role="combobox"]')) return;
      }

      const keys = rows.map(rowKey);
      const at = cursor === null ? -1 : keys.indexOf(cursor);

      if (event.key === "Enter") {
        if (at === -1) return;
        const row = rows[at];
        if (!row) return;
        event.preventDefault();
        onOpen(row);
        return;
      }

      event.preventDefault();
      const next = event.key === "j" ? Math.min(at + 1, rows.length - 1) : Math.max(at - 1, 0);
      setCursor(keys[next] ?? null);
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [rows, rowKey, onOpen, cursor]);

  return {
    cursor,
    isCursor: (row: T) => cursor !== null && rowKey(row) === cursor,
  };
}
