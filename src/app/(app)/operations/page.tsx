"use client";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";

import { useAuth } from "@/lib/auth-context";
import { useBranch } from "@/lib/branch-context";
import { useNavBadges } from "@/components/shell/use-nav-badges";
import { Alert } from "@/components/ui/alert";
import { TabLinks } from "@/components/ui/tabs";
import type { TabLinkItem } from "@/components/ui/tabs";
import { WorklistSurface } from "@/features/worklists/worklist-surface";
import { resolveTab, tabHref, visibleTabs } from "@/features/operations/tabs";
import type { OperationsTabId } from "@/features/operations/tabs";
import { CollectionScreen } from "@/features/samples/collection-screen";
import { LaboratoryScreen } from "@/features/results/laboratory-screen";
import { ReportsScreen } from "@/features/reports/reports-screen";
import { DeliveriesScreen } from "@/features/reports/deliveries-screen";

/**
 * Queues — the four queues of the working day on one screen.
 *
 * Headed by the **tab**, not by the rail's word. `docs/UI_IMPLEMENTATION_PLAN`
 * §S.4.1's rule is that a screen is headed as the rail names it, because
 * arriving at "Samples" from an entry marked "Collection" reads as the wrong
 * screen. The tab row is what satisfies that here: the rail says `Queues`,
 * and the selected tab says `Collection` directly above a heading that says
 * `Collection`. A second "Queues" heading above the row would just be the
 * group name printed three times.
 *
 * ## What this is, and what it is not
 *
 * `/samples`, `/worklist`, `/reports` and `/deliveries` were four rail
 * entries. They are now four tabs here, and those four routes redirect in.
 * This reverses `docs/UI_IMPLEMENTATION_PLAN.md` §S.4.1, which declined the
 * merge, **by explicit instruction**; §S.4.5 records the reversal and what it
 * cost, so the documents do not contradict the code.
 *
 * **No entity is merged.** Each tab renders the screen that already existed,
 * calling the endpoint it already called, reading the filters it already read
 * off the URL and reporting its own `meta.total`. A specimen is not a result
 * and a result is not a report (`docs/UI_UX.md` §3) — what was removed is the
 * navigation between them, which is the distinction §G.2 draws.
 *
 * ## The tab is a place
 *
 * `TabLinks`, not `Tabs`: each tab is a real URL, so every link the dashboard,
 * the command palette and the queue strip used to point at a route still
 * works, still bookmarks, still opens in a new tab and still survives a
 * reload. Filters ride in the same query string their screen always read —
 * `?tab=collection&status=PENDING` is the old `/samples?status=PENDING`.
 *
 * ## A closed tab is absent, never disabled
 *
 * The one real cost of the merge: four entries carried four gates and one
 * entry cannot. The gates moved to `features/operations/tabs.ts`, and a
 * caller is shown only the tabs they hold — a collector sees one tab, not a
 * row of three refusals. `resolveTab` falls back to their first open tab
 * rather than refusing, because a stale bookmark should land on work.
 *
 * A caller with none of the four gets the refusal below, which is reachable:
 * the rail entry is gated on "any tab", so only a direct URL arrives here
 * with nothing to show.
 *
 * ## The counts moved from the rail to the tabs
 *
 * One entry cannot carry two unrelated figures, and adding them would report
 * a number describing neither — the rule `docs/UI_UX.md` §5.3 already states
 * for queue pills. So the rail entry carries no badge and the two figures sit
 * on the tabs they belong to, from `useNavBadges` — the same hook, the same
 * two definitions the server already keeps in step, never a third count
 * computed here.
 */
export default function OperationsPage() {
  const { can } = useAuth();
  const { branchId } = useBranch();
  const requested = useSearchParams().get("tab");

  const tab = resolveTab(requested, can);

  // Same source and the same scoping as the rail used: the dashboard where
  // this caller may read it, the two list totals where they may not — which
  // is the case for the default Technician and Verifier, the two roles the
  // counts exist for (§S.3 S-3). Nothing is requested without its permission,
  // and a figure this caller cannot see stays absent rather than zero.
  const badges = useNavBadges(
    useMemo(
      () => ({
        dashboard: can("dashboard:read"),
        results: can("result:read"),
        reports: can("report:read"),
      }),
      [can],
    ),
    branchId,
  );

  if (tab === null) {
    return (
      <Alert tone="info" title="No access to operations">
        You do not have permission to view the collection queue, the laboratory worklist, reports or
        deliveries. An administrator can grant it.
      </Alert>
    );
  }

  const tabs: readonly TabLinkItem<OperationsTabId>[] = visibleTabs(can).map((entry) => ({
    value: entry.id,
    label: entry.label,
    href: tabHref(entry.id),
    // Omitted rather than zeroed, exactly as the rail's badge was: `0` would
    // claim the queue is clear when it means "I cannot tell".
    count: entry.badge === undefined ? undefined : badges[entry.badge],
  }));

  return (
    <div className="flex flex-col gap-xl">
      {/* One tab row, and only where there is a choice to make: a caller with
          a single open tab is shown the screen, not a one-tab tablist. */}
      {tabs.length > 1 ? (
        <TabLinks<OperationsTabId> label="Operational queues" value={tab.id} tabs={tabs} />
      ) : null}

      {/* The queue strip, once, below the tabs rather than on each screen.
          This is the fix for what made the four screens confusing in the
          first place: nine identical pills sat directly above each screen's
          own filter row and read as part of it, while actually navigating
          elsewhere. It now carries only the open tab's queues, so a pill is a
          filter on the list below it and nothing else — moving between
          queues is the tab row's job. */}
      <WorklistSurface tab={tab.id} />

      {tab.id === "collection" ? <CollectionScreen /> : null}
      {tab.id === "laboratory" ? <LaboratoryScreen /> : null}
      {tab.id === "reports" ? <ReportsScreen /> : null}
      {tab.id === "deliveries" ? <DeliveriesScreen /> : null}
    </div>
  );
}
