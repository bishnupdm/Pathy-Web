"use client";

import { useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * A filter whose value lives in the URL — docs/UI_IMPLEMENTATION_PLAN.md
 * Phase UI-15 acceptance 1, docs/UI_UX.md §5.3.
 *
 * The four operational lists each read a filter from the query string at
 * **mount** and then kept it in `useState` alone. Two consequences, both of
 * which this closes:
 *
 * - A reload lost the filter, so a queue was not a place you could come
 *   back to, and a link to one could not be shared.
 * - A link to the screen you were already on did nothing. `/reports` sitting
 *   on Awaiting release, asked for `?view=awaiting-generation`, re-rendered
 *   with a new query and ignored it, because the initialiser had already run.
 *   The queue strip is made of exactly such links.
 *
 * ## The URL leads, local state follows
 *
 * The value is derived from the URL on every render and reconciled into
 * state when the URL changes — the same during-render reconciliation
 * `usePaginatedList` uses for a changed filter, and for the same reason: an
 * effect would render once with the stale value first.
 *
 * Local state exists so the control answers the click immediately, and so
 * the screen still works where a URL write cannot be observed. It is never
 * the source of truth: a back button, a strip link or another filter
 * clearing this one all arrive as a URL change and win.
 *
 * ## `history.replaceState`, not `router.replace`
 *
 * Writing the filter is not a navigation. `replaceState` is Next's
 * supported way to put state on the URL without one
 * (`node_modules/next/dist/docs/01-app/01-getting-started/04-linking-and-navigating.md`,
 * "Native History API"): it integrates with `useSearchParams`, adds no
 * history entry per click, and cannot scroll the page or re-run the screen's
 * fetches by remounting it. The strip's own entries are real links, so
 * moving between queues *is* history; narrowing the one you are in is not.
 */
export function useUrlFilter<T extends string>(
  key: string,
  parse: (raw: string | null) => T,
  options: { clears?: readonly string[] } = {},
): [T, (next: T) => void] {
  const pathname = usePathname();
  const params = useSearchParams();

  const fromUrl = parse(params.get(key));

  const [value, setValue] = useState<T>(fromUrl);
  const [seen, setSeen] = useState<T>(fromUrl);

  if (seen !== fromUrl) {
    setSeen(fromUrl);
    setValue(fromUrl);
  }

  function set(next: T): void {
    setValue(next);

    const updated = new URLSearchParams(params.toString());

    // What the parser makes of *no* parameter is what absence means, so the
    // screen's own default is written by leaving the key off rather than by
    // spelling it out. `/samples` is `/samples`, not `?status=OUTSTANDING`,
    // and the two cannot drift apart because only the parser decides.
    if (next === parse(null)) updated.delete(key);
    else updated.set(key, next);
    // Keys this filter supersedes — a status choice on the reports screen
    // stands down the generation view, which answers a different question
    // from a different endpoint.
    for (const other of options.clears ?? []) updated.delete(other);
    // The page a row was on does not survive a changed filter; the list hook
    // resets to page one for the same reason.
    updated.delete("page");

    window.history.replaceState(null, "", `${pathname}?${updated.toString()}`);
  }

  return [value, set];
}
