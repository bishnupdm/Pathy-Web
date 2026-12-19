import { FileCheck2, ListChecks, Send, TestTubes, type LucideIcon } from "lucide-react";

/**
 * The four operational queues, as tabs on one screen — `/operations`.
 *
 * ## This reverses a recorded decision, on instruction
 *
 * `docs/UI_IMPLEMENTATION_PLAN.md` §S.4.1 declined exactly this merge
 * ("Results & Reports … **Declined as a merge.** Kept as two entries"), and
 * §G.2 states the rule it followed: *do not merge the entities, remove the
 * navigation between them*. Both were overruled by explicit instruction, and
 * §S.4.5 now records the reversal rather than leaving the documents
 * contradicting the code.
 *
 * **Nothing in the domain is merged.** Each tab still calls its own endpoint,
 * reads its own filters off the URL and reports its own `meta.total`. A
 * specimen is still not a result and a result is still not a report
 * (`docs/UI_UX.md` §3). What was removed is four rail entries and the
 * navigation between them — not four screens' worth of behaviour.
 *
 * ## A tab owns its gate, because the rail no longer can
 *
 * This is the part a merge actually costs. Four entries carried four
 * different gates; one entry cannot. So the gate moves here, one per tab,
 * and three things now derive from this list rather than from `nav-items.ts`:
 *
 * - the rail's single `Operations` entry, visible when **any** tab is
 *   (`navVisibleWhen`);
 * - every queue pill, through `isViewVisible` in
 *   `features/worklists/definitions.ts`;
 * - the landing route, through `landing.ts`.
 *
 * Deriving all three from one list is what stops the merge from re-opening
 * the leak UI-18 closed: `result:read` alone also describes a referring
 * doctor, so `laboratory` keeps its `anyOf` and a doctor reaching
 * `/operations` through `report:read` is not handed the bench's queue
 * (§S.3 S-6).
 *
 * Rendering only, as ever: each screen re-checks its own permission and the
 * server re-checks every request (`docs/UI_UX.md` §9.1).
 */
export type OperationsTabId = "collection" | "laboratory" | "reports" | "deliveries";

export interface OperationsTab {
  id: OperationsTabId;
  /** The words the rail used to carry. Unchanged, so muscle memory survives. */
  label: string;
  /** Required. A caller without this code is never offered the tab. */
  permission: string;
  /** An additional "and one of these", for the two gates a code cannot describe. */
  anyOf?: readonly string[];
  icon: LucideIcon;
  /** Which figure, if any, belongs beside this tab's label. */
  badge?: "worklist" | "reports";
  /** The route this tab replaced, so a bookmark can be redirected to it. */
  retired: string;
}

/**
 * In the order the work happens: specimen, bench, report, delivery. A person
 * reading the tab row should be reading their day — the same ordering
 * argument `QUEUE_VIEWS` is written under.
 */
export const OPERATIONS_TABS: readonly OperationsTab[] = [
  {
    id: "collection",
    label: "Collection",
    permission: "sample:read",
    icon: TestTubes,
    retired: "/samples",
  },
  {
    id: "laboratory",
    label: "Laboratory",
    permission: "result:read",
    // Unchanged from the retired rail entry, and load-bearing: `result:read`
    // is held by everyone who may *look* at a result, a referring doctor
    // included, and a doctor has no reason to be given the bench's queue.
    anyOf: ["result:enter", "result:verify", "dashboard:read"],
    icon: ListChecks,
    badge: "worklist",
    retired: "/worklist",
  },
  {
    id: "reports",
    label: "Reports",
    permission: "report:read",
    icon: FileCheck2,
    badge: "reports",
    retired: "/reports",
  },
  {
    id: "deliveries",
    label: "Deliveries",
    permission: "report:deliver",
    // "And also", not "or" — exactly as the retired entry had it. The server
    // separates the two acts: `GET /deliveries` is `report:read` and
    // `POST /deliveries/:id/retry` is `report:deliver`. The tab needs both —
    // the read to list anything, the grant to do something about it — and
    // `report:deliver` alone bought an entry that opened on a refusal
    // (PRA-034).
    anyOf: ["report:read"],
    icon: Send,
    retired: "/deliveries",
  },
];

export const TAB_BY_ID = new Map<string, OperationsTab>(
  OPERATIONS_TABS.map((tab) => [tab.id, tab] as const),
);

/** Whether this caller is offered this tab. The one place the rule lives. */
export function isTabVisible(tab: OperationsTab, can: (permission: string) => boolean): boolean {
  if (!can(tab.permission)) return false;
  if (tab.anyOf === undefined) return true;
  return tab.anyOf.some((code) => can(code));
}

export function visibleTabs(can: (permission: string) => boolean): OperationsTab[] {
  return OPERATIONS_TABS.filter((tab) => isTabVisible(tab, can));
}

/**
 * The rail entry's gate: any tab at all.
 *
 * A caller holding only `sample:read` sees `Operations` and lands on
 * Collection with no other tab rendered — which is the merge's one real
 * cost, and the reason a tab a caller cannot open is **absent rather than
 * disabled**, exactly as `/settings` does it (§F.9 acceptance).
 */
export function navVisibleWhen(can: (permission: string) => boolean): boolean {
  return OPERATIONS_TABS.some((tab) => isTabVisible(tab, can));
}

/** The URL that is this tab, with any filters it should land already holding. */
export function tabHref(id: OperationsTabId, query: Readonly<Record<string, string>> = {}): string {
  const params = new URLSearchParams({ tab: id, ...query });
  return `/operations?${params.toString()}`;
}

/**
 * Which tab a URL is asking for, narrowed to one this caller may open.
 *
 * An unrecognised or closed tab falls back to the caller's first visible one
 * rather than refusing: a query string is user input like any other, and a
 * stale bookmark should land on work rather than on an error. `null` means
 * this caller may open none of them, which the screen answers with a refusal.
 */
export function resolveTab(
  requested: string | null,
  can: (permission: string) => boolean,
): OperationsTab | null {
  const open = visibleTabs(can);
  if (open.length === 0) return null;

  const asked = requested === null ? undefined : TAB_BY_ID.get(requested);
  if (asked !== undefined && isTabVisible(asked, can)) return asked;

  return open[0] ?? null;
}
