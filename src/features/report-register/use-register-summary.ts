"use client";

import { useEffect, useRef } from "react";

import { useApi } from "@/lib/use-api";
import type { RegisterSummary } from "./types";

/**
 * The stage counts behind the tab row and the statistics panel —
 * `GET /api/v1/report-register/summary`.
 *
 * ## One request for seven figures
 *
 * The server answers all of them from one `count(*) FILTER (...)` query.
 * The alternative — asking the list endpoint once per stage and reading
 * `meta.total` — is five round trips to label a tab row, every one of them
 * fetching a page of rows nobody reads. That is the argument
 * `DashboardService` is written under, and `WorklistSurface` carries no
 * counts at all rather than pay it.
 *
 * ## It takes the same filters as the list, except the stage
 *
 * The stage is the thing being counted. A tab row whose counts moved when
 * you chose a tab would be describing the selection rather than the day,
 * and the "0" beside a stage you are standing in would be a contradiction
 * in terms. Everything else — the window, the branch, the search — narrows
 * both, so the tabs always sum to the list's own total.
 *
 * ## A failure is silent and leaves the counts absent
 *
 * `undefined`, never zero. The tab row renders no count rather than
 * claiming a stage is empty, which is the same rule the rail's badges
 * follow: a `0` would say the queue is clear when it means "I cannot
 * tell". The list below reports its own failure, loudly, and nothing here
 * needs to say it twice.
 */
export function useRegisterSummary(query: {
  from: string;
  to: string;
  branchId?: string;
  search?: string;
  priority?: string;
  doctorId?: string;
  delivery?: string;
  /** Bumped by the caller to re-count after an action changed a row. */
  token?: number;
}): RegisterSummary | undefined {
  const { token, ...filters } = query;
  const { data, reload } = useApi<RegisterSummary>("/api/v1/report-register/summary", {
    query: filters,
    keep: true,
  });

  const seen = useRef(token);
  useEffect(() => {
    if (seen.current === token) return;
    seen.current = token;
    reload();
  }, [token, reload]);

  return data;
}
