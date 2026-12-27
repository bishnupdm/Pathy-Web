"use client";

import { derivePersona } from "@/features/dashboard/use-persona";
import type { Persona } from "@/features/dashboard/use-persona";

import { isTabVisible, TAB_BY_ID, tabHref } from "@/features/operations/tabs";

import { isHidden, isVisible, NAV_GROUPS } from "./nav-items";
import type { NavItem } from "./nav-items";

/**
 * Where a signed-in user starts — docs/UI_UX.md §4.2.
 *
 * Everybody used to be sent to `/patients`: `/login` went there outright,
 * and `/dashboard` sent anybody without `dashboard:read` on to it. For the
 * default Receptionist that is the right screen by accident; for the
 * default Technician, Verifier and Sample Collector it is a screen whose
 * only purpose to them is a patient lookup, and for any role without
 * `patient:read` it is a refusal — the first thing seen each morning.
 *
 * ## It is derived from permissions, never from a role name
 *
 * The same constraint `derivePersona` was written under: every role but the
 * seeded administrator is created per laboratory with an arbitrary name, so
 * matching on one breaks for every tenant that names its roles differently —
 * which is all of them, even though the session payload now carries a role
 * name (`activeTenant.roles`). So the persona is reused here rather than
 * re-derived — one mapping from permissions to "what this person does all
 * day", not two.
 *
 * ## A destination is only ever a navigation entry this caller can see
 *
 * Every candidate is resolved through `isVisible` against the one nav list
 * the rail and the mobile drawer already read, so a landing route cannot
 * drift from what is in the rail, and nobody is sent to a screen that
 * answers them with "no access" — which is the whole bug. `NavItem.anyOf`
 * is honoured by the same call, so a referring doctor is not landed on the
 * laboratory's internal queue.
 *
 * This is still visibility rather than authority: the destination screen
 * checks its own permission and the server re-checks every request
 * (docs/UI_UX.md §9.1).
 */

/**
 * The screen each persona would choose, most specific first.
 *
 * A partial list on purpose, exactly as `METRIC_PRIORITY` is: it names only
 * what this persona leads with, and anything unnamed falls through to the
 * declared navigation order. A persona with no opinion — `manager`,
 * `general` — states none, because the rail's own order already starts with
 * the dashboard.
 *
 * `/dashboard` is not listed anywhere because it is tried first for
 * everybody who may read it: it is the screen built to answer "what needs
 * attention right now", and it already reorders itself per persona.
 */
const PREFERRED: Record<Persona, readonly string[]> = {
  // The patient list first: it is where a walk-in is searched for before
  // anything is written, and the register-order-bill path starts from the
  // record it finds or creates.
  reception: ["/patients", "/visits", "/orders"],
  // A tab of `/operations` since the merge (§S.4.5), named by its URL so a
  // collector still lands on the collection queue rather than on whichever
  // tab happens to come first in the row.
  collection: [tabHref("collection"), "/reception"],
  // The bench, then the desk it receives at — the `laboratory` tab is hidden
  // from a caller without `result:read`, and a technician holding only
  // `result:enter` should still land on work rather than on a patient list.
  technician: [tabHref("laboratory"), "/reception", tabHref("collection")],
  pathologist: [tabHref("laboratory"), tabHref("reports")],
  billing: ["/billing"],
  manager: [],
  general: [],
};

/**
 * This persona's preferences, with the one tie-break landing needs.
 *
 * `derivePersona` answers **billing** for the default Receptionist role,
 * because it holds `payment:create` and that test comes before the
 * registration one. For the dashboard's question — which figure to lead
 * with — leading a front desk with the day's money is defensible. For this
 * question it is not: a receptionist's first screen is the patient the day
 * starts with, not the ledger.
 *
 * So the tie-break is here, where the landing decision lives, and
 * `derivePersona` is left exactly as it is. Changing the order there would
 * reorder every receptionist's dashboard as a side effect of fixing a
 * redirect, and the persona is documented to order rather than to decide
 * anything.
 *
 * It is a tie-break, not a second mapping: one condition, on the one
 * persona whose audience spans a counter and a back office.
 */
function preferred(persona: Persona, can: (permission: string) => boolean): readonly string[] {
  if (persona === "billing" && can("patient:create")) return PREFERRED.reception;
  return PREFERRED[persona];
}

/** Every navigation entry, in declared order: operations, then settings. */
const ALL_ITEMS: readonly NavItem[] = NAV_GROUPS.flatMap((group) => [...group.items]);

const GUIDE = "/getting-started";

const ITEM_BY_HREF = new Map(ALL_ITEMS.map((item) => [item.href, item]));

/**
 * The first screen this caller can actually open, or `null` for nobody.
 *
 * Five steps, each a fallback for the one before:
 *
 * 1. `/dashboard`, when they may read it.
 * 2. The persona's preferred workspace.
 * 3. `/patients`, when they may read it.
 * 4. The declared navigation order — operations first, administration last.
 * 5. `null`, meaning this session has no screen at all. A caller gets this
 *    by holding none of the read permissions in the rail, which is possible
 *    (a membership with an empty role) and must not be answered with a
 *    redirect to somewhere that redirects back.
 *
 * `null` is the reason this returns a destination rather than performing
 * the navigation: the caller has to say what to render when there is none.
 */
export function landingPath(can: (permission: string) => boolean): string | null {
  const candidates = [
    "/dashboard",
    ...preferred(derivePersona(can), can),
    // Named, because `Cases` sits above it in the rail: where an entry is
    // placed there should not move anybody's first screen.
    "/patients",
    ...ALL_ITEMS.map((item) => item.href).filter((href) => href !== GUIDE),
    // First in the menu and last here: it is a guide, not where a day starts.
    GUIDE,
  ];

  for (const href of candidates) {
    if (reachable(href, can)) return href;
  }

  return null;
}

/**
 * Whether this caller can actually open a candidate destination.
 *
 * Two kinds now, because three of the personas lead with a **tab** of
 * `/operations` rather than a route of its own (§S.4.5):
 *
 * - a tab URL is resolved against that tab's own gate, so a technician is
 *   still landed on the bench and a collector on the collection queue —
 *   landing on `/operations` bare would hand whoever holds several tabs
 *   whichever one comes first in the row, which is not what any of them does
 *   all day;
 * - anything else is a rail entry, resolved exactly as before.
 *
 * Unknown destinations answer `false`. A landing route that cannot be
 * resolved must not be navigated to — that is the bug this module exists for.
 */
function reachable(href: string, can: (permission: string) => boolean): boolean {
  const [path = "", query = ""] = href.split("?");

  // A tab query (`/operations?tab=collection`) resolves against the tab's
  // own gate below, bypassing `isVisible` entirely — so a page pulled from
  // the rail via `HIDDEN_HREFS` (see HIDDEN_PAGES.md) needs its own check
  // here, or a persona preferring a tab of it would still be auto-landed on
  // a page nobody can navigate to from the rail.
  if (isHidden(path)) return false;

  if (path === "/operations") {
    const asked = new URLSearchParams(query).get("tab");
    const tab = asked === null ? undefined : TAB_BY_ID.get(asked);
    // A bare `/operations` is reachable when any tab is, which is exactly
    // what its rail entry already asks.
    if (tab === undefined) {
      const entry = ITEM_BY_HREF.get("/operations");
      return entry !== undefined && isVisible(entry, can);
    }
    return isTabVisible(tab, can);
  }

  const item = ITEM_BY_HREF.get(href);
  return item !== undefined && isVisible(item, can);
}
