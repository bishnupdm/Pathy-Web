"use client";

import { useEffect, useState } from "react";

import { apiData } from "@/lib/api-client";

/** `GET /invoices/summary`. Amounts are decimal strings, summed in SQL. */
export interface BillSummary {
  count: number;
  billed: string;
  received: string;
  due: string;
}

/**
 * What the listed bills add up to.
 *
 * The answer is kept with the question it answers, and is `undefined` until
 * the two match. A total left standing from the previous filter would be a
 * wrong figure rather than an old one. A failure leaves it `undefined` too:
 * the list reports its own error, and a zero would be a claim.
 *
 * @param token bumped by the caller to add up again after taking a payment
 */
export function useBillSummary(
  filters: Record<string, string | undefined>,
  token: number,
): BillSummary | undefined {
  const [answer, setAnswer] = useState<{ key: string; summary: BillSummary }>();
  const key = JSON.stringify(filters);

  useEffect(() => {
    const controller = new AbortController();

    apiData<BillSummary>("/api/v1/invoices/summary", {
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
  }, [key, token]);

  return answer?.key === key ? answer.summary : undefined;
}
