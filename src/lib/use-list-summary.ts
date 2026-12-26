"use client";

import { useEffect, useRef } from "react";

import { useApi } from "@/lib/use-api";

/**
 * The figures a list endpoint gives for everything its filters match.
 *
 * The answer is kept with the question it answers, and is `undefined` until
 * the two match. A figure left standing from the previous filter would be a
 * wrong one rather than an old one. A failure leaves it `undefined` too: the
 * list reports its own error, and a zero would be a claim.
 *
 * @param token bumped by the caller to read again after changing a row
 */
export function useListSummary<T>(
  path: string,
  filters: Record<string, string | undefined>,
  token: number,
): T | undefined {
  const { data, error, reload } = useApi<T>(path, { query: filters });

  const seen = useRef(token);
  useEffect(() => {
    if (seen.current === token) return;
    seen.current = token;
    reload();
  }, [token, reload]);

  return error === null ? data : undefined;
}
