"use client";

import { useCallback, useEffect } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { apiRequest } from "./api-client";
import type { ApiMeta, ApiResult } from "./api-client";
import { connection, useConnection } from "./connection";
import { queryClient } from "./query-client";

export type ApiQuery = Record<string, string | number | undefined>;

export interface ApiAnswer<T> {
  /** Kept through a failed refresh: read `error` first where that matters. */
  data: T | undefined;
  meta: ApiMeta | undefined;
  error: unknown;
  /** Nothing to show yet, and an answer is on its way. */
  loading: boolean;
  /** `data` answers the previous question, not this one. Only with `keep`. */
  previous: boolean;
  reload: () => void;
  /** Puts what a save answered with on screen, ahead of the next read. */
  replace: (change: (data: T) => T) => void;
}

/** One question has one key, however its empty parts are spelled. */
const keyOf = (path: string | null, query: ApiQuery = {}) => [
  path,
  Object.fromEntries(
    Object.entries(query)
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([name, value]) => [name, String(value)]),
  ),
];

/** Failures that were no answer, rather than a refusal. */
const unanswered = new WeakSet<object>();

async function ask<T>(
  path: string,
  query: ApiQuery | undefined,
  signal: AbortSignal,
): Promise<ApiResult<T>> {
  try {
    return await apiRequest<T>(path, { query, signal });
  } catch (caught) {
    if (typeof caught === "object" && caught !== null && connection() !== "online") {
      unanswered.add(caught);
    }
    throw caught;
  }
}

/**
 * One read from the API, for a screen that shows it.
 *
 * - `path` null asks nothing: that is how a permission keeps a request unsent.
 * - The last answer is shown at once and asked again.
 * - Two parts of a page asking the same thing send one request.
 * - After any save, everything on screen is asked again (`answersChanged`).
 * - What the server never answered is asked again when it is back. A refusal is
 *   not: it would be refused again.
 *
 * Not for an entry sheet. A new answer arriving under what somebody is typing is
 * the conflict `StaleSheet` exists for.
 */
export function useApi<T>(
  path: string | null,
  {
    query,
    keep = false,
    freshFor = 0,
  }: {
    query?: ApiQuery;
    /** Leave the previous answer up while a changed `path` or `query` loads. */
    keep?: boolean;
    /** Milliseconds an answer is used without asking again. For set-up lists. */
    freshFor?: number;
  } = {},
): ApiAnswer<T> {
  const key = keyOf(path, query);
  const { data, error, isLoading, isPlaceholderData, refetch } = useQuery<ApiResult<T>>(
    {
      queryKey: key,
      queryFn: ({ signal }) => ask<T>(path ?? "", query, signal),
      enabled: path !== null,
      staleTime: freshFor,
      placeholderData: keep ? keepPreviousData : undefined,
    },
    queryClient,
  );

  const off = path === null;
  const reload = useCallback(() => {
    // Joins a request already on its way rather than sending a second.
    if (!off) void refetch({ cancelRefetch: false });
  }, [off, refetch]);

  const link = useConnection();
  useEffect(() => {
    if (link === "online" && typeof error === "object" && error !== null && unanswered.has(error)) {
      reload();
    }
  }, [link, error, reload]);

  return {
    data: off ? undefined : data?.data,
    meta: off ? undefined : data?.meta,
    error: off ? null : error,
    loading: isLoading,
    previous: isPlaceholderData,
    reload,
    replace: (change) => {
      queryClient.setQueryData<ApiResult<T>>(key, (current) =>
        current ? { ...current, data: change(current.data) } : current,
      );
    },
  };
}
