"use client";

import { useApi } from "@/lib/use-api";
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
 * ## Not polled
 *
 * Once per shell mount, when the branch changes, and after something is
 * saved here. No interval: a badge is a hint about what is waiting, not a
 * live monitor.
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

export function useNavBadges(grants: BadgeGrants, branchId: string): NavBadges {
  const { dashboard, results, reports } = grants;
  const branch = branchFilter(branchId);

  // With `dashboard:read` this is one request, the same one the dashboard
  // makes. The lists are asked only without it.
  const summary = useApi<DashboardSummary>(dashboard ? "/api/v1/dashboard" : null, {
    query: { date: today(), branchId: branch },
    keep: true,
  }).data;
  const worklist = useApi<unknown[]>(!dashboard && results ? "/api/v1/worklist" : null, {
    query: { stage: "AWAITING_VERIFICATION", branchId: branch, page: 1, pageSize: 1 },
    keep: true,
  }).meta;
  const awaitingRelease = useApi<unknown[]>(!dashboard && reports ? "/api/v1/reports" : null, {
    query: { status: "AWAITING_RELEASE", branchId: branch, page: 1, pageSize: 1 },
    keep: true,
  }).meta;

  // Optional chaining throughout: an absent section means "not permitted",
  // and `undefined` is what the rail renders as no badge at all.
  return dashboard
    ? {
        worklist: summary?.results?.awaitingVerification,
        reports: summary?.reports?.awaitingRelease,
      }
    : { worklist: worklist?.total, reports: awaitingRelease?.total };
}
