"use client";

import { useCallback, useEffect, useState } from "react";

import { ApiError } from "@/lib/api-client";
import { useApi } from "@/lib/use-api";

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
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("ACTIVE");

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

  // Existing rows stay up while a search refines, rather than the table
  // blanking on every keystroke. `loading` is only the first answer.
  const { data, meta, error, loading, reload } = useApi<T[]>(`/api/v1/${resource}`, {
    query: { page, pageSize: PAGE_SIZE, search: debouncedSearch, status },
    keep: true,
  });

  return {
    rows: error === null ? (data ?? []) : [],
    meta: meta ?? { page: 1, pageSize: PAGE_SIZE, total: 0 },
    page,
    setPage,
    search,
    setSearch: changeSearch,
    status,
    setStatus: changeStatus,
    loading,
    error:
      error === null ? null : error instanceof ApiError ? error.message : "Could not load records.",
    reload,
  };
}
