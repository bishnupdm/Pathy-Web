"use client";

import { useListSummary } from "@/lib/use-list-summary";

/** `GET /invoices/summary`. Amounts are decimal strings, summed in SQL. */
export interface BillSummary {
  count: number;
  billed: string;
  received: string;
  due: string;
}

/** What the listed bills add up to. `undefined` until it is known. */
export function useBillSummary(
  filters: Record<string, string | undefined>,
  token: number,
): BillSummary | undefined {
  return useListSummary<BillSummary>("/api/v1/invoices/summary", filters, token);
}
