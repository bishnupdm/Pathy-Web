"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError, apiRequest } from "@/lib/api-client";
import type { ApiMeta } from "@/lib/api-client";
import { connection, useConnection } from "@/lib/connection";
import { recall } from "@/lib/last-answers";
import { useUrlFilter } from "@/lib/use-url-filter";

const PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 250;
/** Rows for the last filter may stand this long under a new one. */
const OLD_ROWS_MS = 800;

/** Query parameters beyond `page` and `search`, supplied by the caller. */
export type ListFilters = Record<string, string | number | undefined>;

export interface PaginatedList<T> {
  rows: T[];
  meta: ApiMeta;
  page: number;
  setPage: (page: number) => void;
  search: string;
  setSearch: (search: string) => void;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

export interface PaginatedListOptions {
  /**
   * Put `page` and `search` on the URL, so the view is reproducible from it
   * and Back restores it (PRA-015).
   *
   * Opt-in, because only about half the callers are screens. A catalogue
   * inside a drawer, the registration workspace's patient search and the
   * reports screen's embedded generation queue are controls *within* a
   * page; writing their paging to that page's URL would be meaningless to
   * share and would stack history entries nobody asked for.
   */
  urlState?: boolean;
}

/**
 * The page number, as the URL spells it.
 *
 * Page one is the default and is written by absence — `/orders`, never
 * `/orders?page=1`. Anything that is not a whole number at or above one is
 * **the default**, so `?page=0`, `?page=-3`, `?page=abc` and `?page=1.5`
 * land on page one rather than on an empty list or a crash.
 */
function pageParam(raw: string | null): string {
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 ? String(value) : "1";
}

/** The search term. Absent means empty, and empty is written as absent. */
function searchParam(raw: string | null): string {
  return raw ?? "";
}

/**
 * Page, search and filter state for an offset-paginated endpoint.
 *
 * The master-data screens have their own version of this carrying a
 * retirement filter; the operational screens need arbitrary filters instead —
 * a branch, a status, a date range — so this takes them as an object.
 *
 * `filters` is compared by its serialised form rather than by reference, so a
 * caller may pass an object literal without re-fetching on every render.
 *
 * ## Search is typed locally and committed to the URL
 *
 * Two values, deliberately. `typed` answers the keystroke; the committed
 * term is what the request and the URL carry, and it lags by
 * `SEARCH_DEBOUNCE_MS`. So a burst of typing produces **one** request and
 * **one** history entry, and a pause followed by more typing produces
 * another of each — which is the behaviour a reader expects of Back.
 *
 * The commit reads the live query string when it fires rather than the one
 * captured when it was scheduled, so a filter chosen mid-burst is merged
 * into rather than overwritten by the late write (`use-url-filter.ts`).
 *
 * A **navigation** mid-burst is the other half of that, and ends the other
 * way: Back or Forward discards the pending term rather than merging it,
 * because the reader has left the view they were narrowing (PRA-015). The
 * two are indistinguishable from the query string alone, which is why one
 * listens for `popstate` — see `standDown` below.
 */
export function usePaginatedList<T>(
  resource: string,
  filters: ListFilters = {},
  options: PaginatedListOptions = {},
): PaginatedList<T> {
  const { urlState = false } = options;

  const [rows, setRows] = useState<T[]>([]);
  const [meta, setMeta] = useState<ApiMeta>({ page: 1, pageSize: PAGE_SIZE, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** Bumped by `reload` to refetch without changing any of the state above. */
  const [refreshToken, setRefreshToken] = useState(0);

  // Page and the committed search live in the URL when this list is a
  // screen, and in ordinary local state when it is not. `useUrlFilter`
  // answers both the same way, so nothing below has to know which.
  const [pageText, setPageText] = useUrlFilter("page", pageParam, { enabled: urlState });
  const [committed, setCommitted] = useUrlFilter("search", searchParam, { enabled: urlState });

  const page = Number(pageText);

  /** What is in the box. The URL carries `committed`, which lags it. */
  const [typed, setTyped] = useState(committed);

  /**
   * A URL change — Back, Forward, a queue pill — resets the box.
   *
   * Reconciled during render for the reason `useUrlFilter` gives: an effect
   * would paint the superseded term once before correcting it.
   */
  const [seenCommitted, setSeenCommitted] = useState(committed);
  if (seenCommitted !== committed) {
    setSeenCommitted(committed);
    setTyped(committed);
  }

  /**
   * The commit, kept current without being a dependency.
   *
   * `useUrlFilter`'s setter is a new function every render. As a dependency
   * it would restart the debounce on every unrelated re-render — a search
   * next to a polling figure would never settle.
   */
  const commit = useRef(setCommitted);
  useEffect(() => {
    commit.current = setCommitted;
  });

  /** Browser navigations, counted. A commit scheduled before one is stale. */
  const navigations = useRef(0);

  /**
   * Back or Forward stands the pending search down (PRA-015).
   *
   * The debounce below is cancelled by its own cleanup, which runs when
   * `typed` or `committed` changes — and a navigation may change **neither**.
   * Stepping back over a filter or a page number leaves `search` exactly as
   * it was, so the timer outlived the gesture and committed afterwards: a
   * term the reader had already left, pushed on top of the destination Back
   * had just chosen. A URL nobody asked for, an extra history entry, and a
   * request for the wrong view.
   *
   * A navigation cannot be recognised by comparing query strings, because a
   * filter chosen mid-burst — which must still be *merged into*, above —
   * changes one in exactly the same shape. `popstate` is the only thing that
   * tells the two apart, and Next's router leaves the event to propagate
   * (`next/dist/client/components/app-router.js` adds its own listener and
   * stops nothing), so this hears it as well.
   *
   * Two things happen, and the first does not depend on React's timing: the
   * counter invalidates whatever is already scheduled, whether or not a
   * re-render follows — a commit must not survive on the chance that a
   * transition has not landed yet. The box then takes the destination's own
   * term, which is the rule this hook already states for a URL change. A box
   * still holding a term that neither the URL nor the request carries would
   * be the same lie told quietly.
   *
   * Off when the list is not a screen: a catalogue inside a drawer searches
   * local state, and the page behind it navigating is not its business.
   */
  useEffect(() => {
    if (!urlState) return;

    function standDown(): void {
      navigations.current += 1;
      setTyped(searchParam(new URLSearchParams(window.location.search).get("search")));
    }

    window.addEventListener("popstate", standDown);
    return () => window.removeEventListener("popstate", standDown);
  }, [urlState]);

  useEffect(() => {
    // Equal already: hydration, or the commit that has just landed. Writing
    // here is what would make loading a page a history entry.
    if (typed === committed) return;

    const scheduled = navigations.current;
    const timer = setTimeout(() => {
      // Back or Forward since this was scheduled. The gesture superseded the
      // term, and the URL leads.
      if (navigations.current !== scheduled) return;
      commit.current(typed);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [typed, committed]);

  const filterKey = JSON.stringify(filters);

  const setPage = useCallback(
    (next: number) => {
      setPageText(String(next));
    },
    [setPageText],
  );

  /**
   * A changed filter sends the reader back to page one.
   *
   * Adjusted during render rather than from an effect, which would fetch
   * the old page once first. When the filters are themselves on the URL
   * their own write has already dropped `page`, so this is a no-op — and
   * `useUrlFilter` refuses to write a URL it is already on, so the no-op
   * costs no history entry.
   */
  const [appliedFilters, setAppliedFilters] = useState(filterKey);
  if (appliedFilters !== filterKey) {
    setAppliedFilters(filterKey);
    if (page !== 1) setPageText("1");
  }

  const reload = useCallback(() => setRefreshToken((token) => token + 1), []);

  /**
   * A list the server never answered loads itself once the server is back.
   *
   * Only that failure: a refusal would be refused again.
   */
  const [unanswered, setUnanswered] = useState(false);
  const link = useConnection();
  const [seenLink, setSeenLink] = useState(link);
  if (seenLink !== link) {
    setSeenLink(link);
    if (link === "online" && unanswered) setRefreshToken((token) => token + 1);
  }

  /**
   * What was shown for this same view a moment ago, until the new answer.
   *
   * Adjusted during render, like the two above, so Back never blanks first.
   */
  const path = `/api/v1/${resource}`;
  const query = JSON.stringify({
    page,
    pageSize: PAGE_SIZE,
    search: committed,
    ...(JSON.parse(filterKey) as ListFilters),
  });
  const view = path + query;
  const [shownView, setShownView] = useState<string | null>(null);
  if (shownView !== view) {
    setShownView(view);
    const kept = recall<T[]>(path, JSON.parse(query) as ListFilters);
    if (kept) {
      setRows(kept.data);
      setMeta(kept.meta ?? {});
      setError(null);
      setLoading(false);
    }
  }
  /** The view the rows answer. */
  const answered = useRef<string | null>(null);

  // One request per settled state. `committed` rather than `typed`, so a
  // burst of typing is one request rather than one per keystroke.
  useEffect(() => {
    const controller = new AbortController();
    const wanted = JSON.parse(query) as ListFilters;

    // On a slow connection the old rows would pass for the new filter's.
    const late = setTimeout(() => {
      if (answered.current !== path + query && !recall(path, wanted)) setLoading(true);
    }, OLD_ROWS_MS);

    apiRequest<T[]>(path, { query: wanted, signal: controller.signal })
      .then((result) => {
        clearTimeout(late);
        if (controller.signal.aborted) return;
        answered.current = path + query;
        setRows(result.data);
        setMeta(result.meta ?? {});
        setError(null);
        setUnanswered(false);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        clearTimeout(late);
        if (controller.signal.aborted) return;
        setError(caught instanceof ApiError ? caught.message : "Could not load records.");
        setUnanswered(connection() !== "online");
        setRows([]);
        setLoading(false);
      });

    return () => {
      clearTimeout(late);
      controller.abort();
    };
  }, [path, query, refreshToken]);

  return {
    rows,
    meta,
    page,
    setPage,
    search: typed,
    setSearch: setTyped,
    loading,
    error,
    reload,
  };
}
