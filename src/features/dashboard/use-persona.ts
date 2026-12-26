"use client";

/**
 * Which part of the day this person's dashboard should open on —
 * docs/UI_IMPLEMENTATION_PLAN.md §E.2, docs/UI_UX.md §9.4.
 *
 * ## It is derived from permissions, never from a role name
 *
 * The session payload carries a role name now (`activeTenant.roles`), but
 * matching on it would still be wrong: only one role is seeded ("Laboratory
 * Administrator"); every other is created per laboratory with an arbitrary
 * name, so matching on one would break for every tenant that names its
 * roles differently — which is all of them. Permissions are the one thing
 * every tenant's roles agree on.
 *
 * ## It orders. It never gates.
 *
 * This is the single rule that matters here, and the phase's own risk note
 * says so: persona logic that accidentally hides a section would be a
 * regression of the worst kind, because the person would never know what
 * they were not being shown.
 *
 * So `rank` returns a sort key and nothing else. Every section the server
 * sent is rendered; a section this persona has no opinion about simply
 * keeps its declared position. What is visible remains exactly what the
 * server chose to send, which is itself already permission-filtered — a
 * figure the caller may not see is **absent from the payload**, never zero
 * (docs/PHASES.md §25).
 */
export type Persona =
  "reception" | "collection" | "technician" | "pathologist" | "billing" | "manager" | "general";

/** The figures a persona can prioritise. */
export type MetricKey =
  | "ordersToday"
  | "billedToday"
  | "receivedToday"
  | "awaitingCollection"
  | "awaitingReception"
  | "awaitingResults"
  | "awaitingVerification"
  | "awaitingRelease"
  | "outstanding";

/** The "needs attention" queues. */
export type PanelKey = "specimens" | "urgentOrders" | "verification" | "release" | "invoices";

type Can = (permission: string) => boolean;

/**
 * The first description that fits, most specific first.
 *
 * A manager is checked before a pathologist because somebody who both
 * verifies results and administers the laboratory wants the whole picture,
 * not the bench's half of it.
 */
export function derivePersona(can: Can): Persona {
  if (can("dashboard:read") && can("user:manage")) return "manager";
  if (can("result:verify")) return "pathologist";
  if (can("result:enter")) return "technician";
  if (can("sample:collect")) return "collection";
  if (can("payment:create") || can("billing:create")) return "billing";
  if (can("patient:create") && can("visit:create")) return "reception";
  return "general";
}

/**
 * Metric priority per persona.
 *
 * A partial list is deliberate: it names only what this persona leads with.
 * Anything unnamed sorts after, in its declared order, so the list is a
 * preference rather than a whitelist — and adding a seventh figure later
 * cannot accidentally hide it from five personas.
 */
const METRIC_PRIORITY: Record<Persona, readonly MetricKey[]> = {
  reception: ["ordersToday", "outstanding", "awaitingCollection"],
  collection: ["awaitingCollection", "awaitingReception"],
  technician: ["awaitingResults", "awaitingVerification", "awaitingReception"],
  pathologist: ["awaitingVerification", "awaitingRelease", "awaitingResults"],
  billing: ["outstanding", "ordersToday"],
  // A manager wants the day in its natural order, start to finish.
  manager: [],
  general: [],
};

const PANEL_PRIORITY: Record<Persona, readonly PanelKey[]> = {
  reception: ["urgentOrders", "invoices"],
  collection: ["specimens"],
  technician: ["verification", "specimens"],
  pathologist: ["verification", "release"],
  billing: ["invoices"],
  manager: [],
  general: [],
};

/**
 * A sort key: lower comes first.
 *
 * `Infinity` for anything the persona does not name, so a stable sort
 * leaves those in their declared order behind the prioritised ones.
 * `Array.prototype.sort` is specified as stable, which is what makes this
 * an ordering rather than a shuffle.
 */
function rankIn<T>(priority: readonly T[], key: T): number {
  const index = priority.indexOf(key);
  return index === -1 ? Number.POSITIVE_INFINITY : index;
}

export function metricRank(persona: Persona, key: MetricKey): number {
  return rankIn(METRIC_PRIORITY[persona], key);
}

export function panelRank(persona: Persona, key: PanelKey): number {
  return rankIn(PANEL_PRIORITY[persona], key);
}

/**
 * Sorts a list of keyed items by this persona's preference, stably.
 *
 * The key type is read off the item with `T["key"]` rather than taken as a
 * second parameter, so a caller passing metrics cannot accidentally be
 * handed a panel ranker.
 */
export function orderBy<T extends { key: string }>(
  items: readonly T[],
  rank: (key: T["key"]) => number,
): T[] {
  return [...items].sort((a, b) => rank(a.key) - rank(b.key));
}
