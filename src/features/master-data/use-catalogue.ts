"use client";

import { useCallback, useEffect, useState } from "react";

import { ApiError, apiRequest } from "@/lib/api-client";
import { recall } from "@/lib/last-answers";
import type { ApiMeta } from "@/lib/api-client";

export interface CatalogueRecord {
  id: string;
  name: string;
  code?: string;
  description?: string | null;
  status: "ACTIVE" | "INACTIVE";
  [key: string]: unknown;
}

export type StatusFilter = "ACTIVE" | "INACTIVE" | "ALL";

const PAGE_SIZE = 25;

/**
 * List state for a master-data resource: page, search, status filter.
 *
 * Search is debounced so typing does not fire a request per keystroke.
 */
export function useCatalogue<T extends CatalogueRecord>(resource: string) {
  const [kept] = useState(() =>
    recall<T[]>(`/api/v1/${resource}`, { page: 1, pageSize: PAGE_SIZE, status: "ACTIVE" }),
  );
  const [rows, setRows] = useState<T[]>(kept?.data ?? []);
  const [meta, setMeta] = useState<ApiMeta>(
    kept?.meta ?? { page: 1, pageSize: PAGE_SIZE, total: 0 },
  );
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("ACTIVE");
  const [loading, setLoading] = useState(kept === undefined);
  const [error, setError] = useState<string | null>(null);
  /** Bumped to force a refetch after a mutation. */
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(timer);
  }, [search]);

  /**
   * Changing the query resets to page one.
   *
   * Done in the setters rather than an effect watching the value: deriving
   * state in an effect renders once with the stale page before correcting
   * itself, and briefly requests a page that may no longer exist.
   */
  const changeSearch = useCallback((value: string) => {
    setSearch(value);
    setPage(1);
  }, []);

  const changeStatus = useCallback((value: StatusFilter) => {
    setStatus(value);
    setPage(1);
  }, []);

  const reload = useCallback(() => setRefreshToken((token) => token + 1), []);

  /**
   * The request is issued directly in the effect and no state is touched
   * until it resolves.
   *
   * Setting a loading flag synchronously would cascade a render before the
   * fetch even started. It also reads better: existing rows stay on screen
   * while a debounced search refines, rather than the table blanking on every
   * keystroke. `loading` is therefore true only until the first response.
   *
   * The `AbortController` guards against a slow earlier request resolving
   * after a newer one and overwriting fresher rows — and, unlike a boolean
   * flag, it actually cancels the superseded request instead of merely
   * ignoring its answer, which is what stops React's development-mode
   * double-invoke of this effect from sending the request twice.
   */
  useEffect(() => {
    const controller = new AbortController();

    apiRequest<T[]>(`/api/v1/${resource}`, {
      query: { page, pageSize: PAGE_SIZE, search: debouncedSearch, status },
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
  }, [resource, page, debouncedSearch, status, refreshToken]);

  return {
    rows,
    meta,
    page,
    setPage,
    search,
    setSearch: changeSearch,
    status,
    setStatus: changeStatus,
    loading,
    error,
    reload,
  };
}
