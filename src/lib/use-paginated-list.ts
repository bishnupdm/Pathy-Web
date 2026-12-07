"use client";

import { useCallback, useEffect, useState } from "react";

import { ApiError, apiRequest } from "@/lib/api-client";
import type { ApiMeta } from "@/lib/api-client";

const PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 250;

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

/**
 * Page, search and filter state for an offset-paginated endpoint.
 *
 * The master-data screens have their own version of this carrying a
 * retirement filter; the operational screens need arbitrary filters instead —
 * a branch, a status, a date range — so this takes them as an object.
 *
 * `filters` is compared by its serialised form rather than by reference, so a
 * caller may pass an object literal without re-fetching on every render.
 */
export function usePaginatedList<T>(resource: string, filters: ListFilters = {}): PaginatedList<T> {
  const [rows, setRows] = useState<T[]>([]);
  const [meta, setMeta] = useState<ApiMeta>({ page: 1, pageSize: PAGE_SIZE, total: 0 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** Bumped to force a refetch after a mutation. */
  const [refreshToken, setRefreshToken] = useState(0);

  const filterKey = JSON.stringify(filters);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  /**
   * Changing the query resets to page one.
   *
   * Done in the setter rather than an effect watching the value: deriving
   * that in an effect renders once with the stale page before correcting
   * itself, and briefly requests a page that may no longer exist.
   */
  const changeSearch = useCallback((value: string) => {
    setSearch(value);
    setPage(1);
  }, []);

  /**
   * A changed filter also resets to page one.
   *
   * Adjusted during render rather than in an effect: an effect would render
   * once with the stale page, request a page that may not exist under the
   * new filter, and only then correct itself.
   */
  const [appliedFilters, setAppliedFilters] = useState(filterKey);
  if (appliedFilters !== filterKey) {
    setAppliedFilters(filterKey);
    setPage(1);
  }

  const reload = useCallback(() => setRefreshToken((token) => token + 1), []);

  /**
   * The request is issued directly in the effect and no state is touched
   * until it resolves.
   *
   * Setting a loading flag synchronously would cascade a render before the
   * fetch even started, and would blank the table on every keystroke of a
   * debounced search. `loading` is therefore true only until the first
   * response. The `AbortController` guards against a slow earlier request
   * resolving after a newer one and overwriting fresher rows — and, unlike a
   * boolean flag, it actually cancels the superseded request instead of
   * merely ignoring its answer, which is what stops React's development-mode
   * double-invoke of this effect from sending the request twice.
   */
  useEffect(() => {
    const controller = new AbortController();

    apiRequest<T[]>(`/api/v1/${resource}`, {
      query: {
        page,
        pageSize: PAGE_SIZE,
        search: debouncedSearch,
        ...(JSON.parse(filterKey) as ListFilters),
      },
      signal: controller.signal,
    })
      .then((result) => {
        if (controller.signal.aborted) return;
        setRows(result.data);
        setMeta(result.meta ?? {});
        setError(null);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof ApiError ? caught.message : "Could not load records.");
        setRows([]);
        setLoading(false);
      });

    return () => controller.abort();
  }, [resource, page, debouncedSearch, filterKey, refreshToken]);

  return {
    rows,
    meta,
    page,
    setPage,
    search,
    setSearch: changeSearch,
    loading,
    error,
    reload,
  };
}
