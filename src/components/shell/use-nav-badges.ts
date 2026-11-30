"use client";

import { useEffect, useState } from "react";

import { apiData } from "@/lib/api-client";
import { branchFilter } from "@/lib/branch-context";
import type { DashboardSummary } from "@/features/dashboard/types";
import type { NavBadges } from "./sidebar";

/**
 * The counts beside Worklist and Reports in the rail — docs/DESIGN.md §14.
 *
 * ## Where they come from
 *
 * `GET /api/v1/dashboard`, which already computes exactly these figures,
 * already scopes them to the membership's branches, and already **omits**
 * any section the caller has no permission for. Deriving a badge from it
 * therefore inherits the rule that matters: a figure nobody may see is
 * absent, never zero (docs/PHASES.md §25).
 *
 * ## It asks the same question the dashboard asks
 *
 * Same `date`, same `branchId`. A rail reading 12 beside a dashboard
 * reading 4 would be read as a bug in one of them, and the cause — two
 * different queries — would not be visible to anyone. `date` is optional on
 * the endpoint, but "today" is a question only the browser can answer: the
 * server does not know the operator's timezone.
 *
 * ## Fetched per branch, not polled
 *
 * This was an open question in the plan (§O.7) and this is the answer it
 * assumed: once per shell mount, and again when the branch changes, because
 * that is a deliberate act with a visible consequence. No interval. A badge
 * is a hint about what is waiting, not a live monitor, and polling the
 * dashboard from every signed-in session would multiply its load for a
 * number read in passing.
 *
 * ## It fails silently
 *
 * A badge is decoration on a navigation entry. If the request fails there is
 * no badge, and nothing is said — the rail must not start showing errors for
 * a number nobody asked for. The screens behind it report their own
 * failures.
 */

/** Today, as `YYYY-MM-DD` in the operator's own timezone. */
function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${String(now.getFullYear())}-${month}-${day}`;
}

export function useNavBadges(enabled: boolean, branchId: string): NavBadges {
  const [badges, setBadges] = useState<NavBadges>({});

  useEffect(() => {
    if (!enabled) return;

    const controller = new AbortController();

    apiData<DashboardSummary>("/api/v1/dashboard", {
      query: { date: today(), branchId: branchFilter(branchId) },
      signal: controller.signal,
    })
      .then((summary) => {
        if (controller.signal.aborted) return;
        setBadges({
          // Optional chaining throughout: an absent section means "not
          // permitted", and `undefined` is what the sidebar renders as no
          // badge at all.
          worklist: summary.results?.awaitingVerification,
          reports: summary.reports?.awaitingRelease,
        });
      })
      .catch(() => {
        // Deliberately silent — see above.
      });

    return () => controller.abort();
  }, [enabled, branchId]);

  return badges;
}
