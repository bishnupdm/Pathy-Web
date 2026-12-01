"use client";

import { useEffect, useState } from "react";

import { apiRequest } from "@/lib/api-client";
import { branchFilter } from "@/lib/branch-context";
import type { DashboardSummary } from "@/features/dashboard/types";
import type { NavBadges } from "./sidebar";

/**
 * The counts beside Laboratory and Reports in the rail — docs/DESIGN.md §14.
 *
 * ## Two sources for one figure, and why
 *
 * This used to read `GET /api/v1/dashboard` and nothing else. That endpoint
 * requires `dashboard:read`, which **the default Technician and Verifier
 * roles do not hold** — so the two people a waiting-work count exists for
 * never saw one, while an accountant did
 * (docs/UI_IMPLEMENTATION_PLAN.md §S.3 S-3).
 *
 * So the source is chosen by what the caller may read:
 *
 * - **With `dashboard:read`** — one request to `GET /dashboard`, exactly as
 *   before. It computes both figures together and already omits any section
 *   the caller may not see, so nothing about that path changes.
 * - **Without it** — the list endpoints the caller already reads, asked for
 *   `pageSize=1` and used only for `meta.total`. `GET /worklist` needs
 *   `result:read`; `GET /reports` needs `report:read`. Neither is requested
 *   without its permission.
 *
 * ## It is the same figure, not a third definition of it
 *
 * `test/verification.spec.ts` asserts that
 * `dashboard.results.awaitingVerification` equals the `meta.total` of
 * `GET /worklist?stage=AWAITING_VERIFICATION` — the server keeps two
 * deliberate copies of that predicate and that test is what holds them in
 * step. Reading the worklist's total is therefore reading one of the two
 * existing definitions, never computing a new one in the browser, which is
 * the rule §S.10 states for this phase.
 *
 * The reports pair are the same predicate too — `status IN ('GENERATED',
 * 'AMENDED')` over the caller's authorised branches, which is
 * `?status=AWAITING_RELEASE`.
 *
 * ## Absent is not zero
 *
 * A figure the caller cannot see stays `undefined`, which the rail renders
 * as no badge at all. It is never zeroed — the dashboard omits whole
 * sections for the same reason (docs/PHASES.md §25), and a `0` would claim
 * the queue is clear when it means "I cannot tell".
 *
 * ## Fetched per branch, not polled
 *
 * Once per shell mount, and again when the branch changes, because that is
 * a deliberate act with a visible consequence. No interval: a badge is a
 * hint about what is waiting, not a live monitor.
 *
 * ## It fails silently
 *
 * A badge is decoration on a navigation entry. If a request fails there is
 * no badge and nothing is said — the rail must not start showing errors for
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

/** What the rail needs to know about the caller, to pick a source. */
export interface BadgeGrants {
  dashboard: boolean;
  results: boolean;
  reports: boolean;
}

/**
 * The `total` of a list, without carrying its rows.
 *
 * `pageSize=1` rather than 0: `PaginationQueryDto` floors it at 1, and the
 * count comes from `meta`, not from the row that arrives with it.
 */
async function totalOf(
  resource: string,
  query: Record<string, string | number | undefined>,
  signal: AbortSignal,
): Promise<number | undefined> {
  const result = await apiRequest<unknown[]>(`/api/v1/${resource}`, {
    query: { ...query, page: 1, pageSize: 1 },
    signal,
  });

  return result.meta?.total;
}

export function useNavBadges(grants: BadgeGrants, branchId: string): NavBadges {
  const [badges, setBadges] = useState<NavBadges>({});

  const { dashboard, results, reports } = grants;

  useEffect(() => {
    const controller = new AbortController();
    const branch = branchFilter(branchId);

    // Deliberately not `Promise.all` across the two paths: with
    // `dashboard:read` this is one request, and the lists are only reached
    // when it is absent.
    const load = dashboard
      ? apiRequest<DashboardSummary>("/api/v1/dashboard", {
          query: { date: today(), branchId: branch },
          signal: controller.signal,
        }).then(({ data }) => ({
          // Optional chaining throughout: an absent section means "not
          // permitted", and `undefined` is what the rail renders as no
          // badge at all.
          worklist: data.results?.awaitingVerification,
          reports: data.reports?.awaitingRelease,
        }))
      : Promise.all([
          results
            ? totalOf(
                "worklist",
                { stage: "AWAITING_VERIFICATION", branchId: branch },
                controller.signal,
              )
            : Promise.resolve(undefined),
          reports
            ? totalOf(
                "reports",
                { status: "AWAITING_RELEASE", branchId: branch },
                controller.signal,
              )
            : Promise.resolve(undefined),
        ]).then(([worklist, awaitingRelease]) => ({
          worklist,
          reports: awaitingRelease,
        }));

    load
      .then((next) => {
        if (controller.signal.aborted) return;
        setBadges(next);
      })
      .catch(() => {
        // Deliberately silent — see above.
      });

    return () => controller.abort();
  }, [dashboard, results, reports, branchId]);

  return badges;
}
