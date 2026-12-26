"use client";

import { useEffect, useState } from "react";

import { apiData } from "@/lib/api-client";
import { recallData } from "@/lib/last-answers";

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
  const [answer, setAnswer] = useState<{ key: string; summary: T }>();
  const key = JSON.stringify(filters);

  useEffect(() => {
    const controller = new AbortController();

    apiData<T>(path, {
      query: JSON.parse(key) as Record<string, string | undefined>,
      signal: controller.signal,
    })
      .then((summary) => {
        if (!controller.signal.aborted) setAnswer({ key, summary });
      })
      .catch(() => {
        if (!controller.signal.aborted) setAnswer(undefined);
      });

    return () => controller.abort();
  }, [path, key, token]);

  return answer?.key === key
    ? answer.summary
    : recallData<T>(path, JSON.parse(key) as Record<string, string | undefined>);
}
