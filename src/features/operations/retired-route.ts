import { TAB_BY_ID, type OperationsTabId } from "./tabs";

/**
 * Where a retired queue route now lands — `/samples`, `/worklist`,
 * `/reports` and `/deliveries`, which became tabs of `/operations` (§S.4.5).
 *
 * **The query string is carried over whole.** Every one of those routes was
 * linked to with its filters on the URL — `?status=RECEIVED`,
 * `?stage=AWAITING_VERIFICATION`, `?orderId=…` — by the dashboard's tiles, the
 * command palette, printed labels and whatever anybody bookmarked. A redirect
 * that dropped them would land a technician on a different set from the figure
 * they clicked, which is the exact bug `docs/UI_UX.md` §5.3 exists to prevent.
 * The tab's screen reads those parameters from the URL exactly as it always
 * did, so they keep working untouched.
 *
 * `tab` itself is overwritten rather than appended: a stale link carrying one
 * must not send `/reports` to the collection queue.
 */
export function retiredRouteHref(
  tab: OperationsTabId,
  params: Record<string, string | string[] | undefined>,
): string {
  const query = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (key === "tab" || value === undefined) continue;
    // A repeated parameter arrives as an array. Preserved rather than
    // flattened: dropping one would silently narrow somebody's bookmark.
    for (const one of Array.isArray(value) ? value : [value]) query.append(key, one);
  }

  query.set("tab", tab);
  return `/operations?${query.toString()}`;
}

/** The retired path each tab answers for, for the redirect pages and tests. */
export const RETIRED_ROUTES: ReadonlyMap<string, OperationsTabId> = new Map(
  [...TAB_BY_ID.values()].map((tab) => [tab.retired, tab.id] as const),
);
