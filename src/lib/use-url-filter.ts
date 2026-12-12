"use client";

import { useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * List state that lives in the URL — docs/UI_IMPLEMENTATION_PLAN.md Phase
 * UI-15 acceptance 1, docs/UI_UX.md §5.3, PRA-015.
 *
 * The four operational lists each read a filter from the query string at
 * **mount** and then kept it in `useState` alone. Two consequences:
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
 * Values are derived from the URL on every render and reconciled into state
 * when the URL changes — the same during-render reconciliation
 * `usePaginatedList` uses, and for the same reason: an effect would render
 * once with the stale value first.
 *
 * Local state exists so a control answers the click immediately, and so the
 * screen still works where a URL write cannot be observed. It is never the
 * source of truth: a back button, a strip link or another filter clearing
 * this one all arrive as a URL change and win.
 *
 * ## `pushState`, not `replaceState` (PRA-015)
 *
 * This wrote with `replaceState` on the argument that narrowing the queue
 * you are already in is not a navigation. Defensible in the abstract and
 * wrong in practice: it meant **Back could not undo a filter**, and Back
 * out of a detail screen returned to an unfiltered, unsearched page one —
 * on screens whose whole purpose is working through a narrowed queue.
 *
 * So a deliberate change pushes. Next supports both and integrates both
 * with `useSearchParams`; its own worked example for `pushState` is a list
 * sort (`node_modules/next/dist/docs/01-app/01-getting-started/
 * 04-linking-and-navigating.md`, "Native History API"). `replace` stays for
 * a correction the user did not ask for and must not press Back through.
 *
 * ## One gesture, one entry
 *
 * `useUrlFilters` takes **several keys at once** because a date range is one
 * control emitting one `{ from, to }`. Writing those as two calls would
 * stack two history entries for one click, and — since each hook holds its
 * own view of the query string — the second would resurrect what the first
 * had just removed. Owning the keys together makes the write atomic.
 *
 * ## It never writes a URL it is already on
 *
 * Every write is compared with the current query string first. That keeps
 * hydration silent, stops a re-selected filter stacking identical entries,
 * and makes a redundant page reset a no-op rather than a history entry.
 */

/** How one key reads itself out of the query string. */
export type UrlParser<T extends string = string> = (raw: string | null) => T;

export interface UrlFilterOptions {
  /** Keys these values supersede, dropped from the URL when they are written. */
  clears?: readonly string[];
  /**
   * `push` so Back can undo it — the default, and what a deliberate choice
   * deserves. `replace` for a correction the user did not make.
   */
  history?: "push" | "replace";
  /**
   * Off for a list that is not a screen — a catalogue inside a drawer, the
   * registration workspace's patient search. Those are controls within a
   * page, not the page's own state, and must not touch its URL. The values
   * then behave as ordinary local state.
   */
  enabled?: boolean;
}

/** Keys that are list state in their own right, so writing them must not clear them. */
const SELF = new Set(["page"]);

export type UrlValues<P extends Record<string, UrlParser>> = {
  [K in keyof P]: ReturnType<P[K]>;
};

export function useUrlFilters<P extends Record<string, UrlParser>>(
  parsers: P,
  options: UrlFilterOptions = {},
): [UrlValues<P>, (changes: Partial<UrlValues<P>>) => void] {
  type K = Extract<keyof P, string>;
  const { clears, history = "push", enabled = true } = options;

  const pathname = usePathname();
  const params = useSearchParams();

  const keys = Object.keys(parsers) as K[];

  const fromUrl = {} as UrlValues<P>;
  for (const key of keys) {
    const parse = parsers[key];
    if (parse !== undefined) fromUrl[key] = parse(enabled ? params.get(key) : null) as never;
  }

  // Compared as one string so a single reconciliation covers every key.
  const signature = keys.map((key) => `${key}=${fromUrl[key]}`).join("&");

  const [values, setValues] = useState<UrlValues<P>>(fromUrl);
  const [seen, setSeen] = useState(signature);

  // A URL change — a link, a queue pill, Back, Forward — wins over whatever
  // is in hand. Reconciled during render so the stale value is never shown.
  if (enabled && seen !== signature) {
    setSeen(signature);
    setValues(fromUrl);
  }

  function write(changes: Partial<UrlValues<P>>): void {
    setValues((current) => ({ ...current, ...changes }));
    if (!enabled) return;

    // Read at call time, not at render time. A debounced search commits
    // ~250ms after the keystroke that asked for it and a filter may have
    // been chosen in between; the live query string already carries that
    // filter, so the late write merges into it rather than overwriting it.
    const live = new URLSearchParams(window.location.search);
    const updated = new URLSearchParams(live.toString());

    let touchesOnlySelf = true;
    for (const [key, raw] of Object.entries(changes)) {
      const next = String(raw);
      // What the parser makes of *no* parameter is what absence means, so a
      // screen's default is written by leaving the key off rather than by
      // spelling it out. `/samples` is `/samples`, not `?status=OUTSTANDING`,
      // and the two cannot drift apart because only the parser decides.
      const parse = parsers[key];
      if (parse !== undefined && next === parse(null)) updated.delete(key);
      else updated.set(key, next);

      if (!SELF.has(key)) touchesOnlySelf = false;
    }

    // Keys these values supersede — a status choice on the reports screen
    // stands down the generation view, which answers a different question
    // from a different endpoint.
    for (const other of clears ?? []) updated.delete(other);

    // The page a row was on does not survive a changed filter or search.
    // Writing `page` itself is exempt, or paging would always reset itself.
    if (!touchesOnlySelf) updated.delete("page");

    const query = updated.toString();
    // Already here. Writing anyway would stack an identical entry for a
    // re-selected filter, and would make hydration a navigation.
    if (query === live.toString()) return;

    const url = query === "" ? pathname : `${pathname}?${query}`;
    if (history === "push") window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  }

  return [values, write];
}

/** One key, for the many screens that only need one. */
export function useUrlFilter<T extends string>(
  key: string,
  parse: UrlParser<T>,
  options: UrlFilterOptions = {},
): [T, (next: T) => void] {
  const [values, write] = useUrlFilters({ [key]: parse }, options);

  return [values[key] ?? parse(null), (next: T) => write({ [key]: next })];
}
