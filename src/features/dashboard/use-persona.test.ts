import { describe, expect, it } from "vitest";

import { derivePersona, metricRank, orderBy, panelRank } from "./use-persona";
import type { MetricKey, PanelKey, Persona } from "./use-persona";

/**
 * The persona must **order and never gate**.
 *
 * That is the phase's own stated risk: logic that accidentally dropped a
 * section would hide work from the person responsible for it, and they
 * would have no way to know. These tests pin the property directly —
 * every input survives every ordering, for every persona.
 */

const canFrom = (permissions: readonly string[]) => (permission: string) =>
  permissions.includes(permission);

const ALL_PERSONAS: readonly Persona[] = [
  "reception",
  "collection",
  "technician",
  "pathologist",
  "billing",
  "manager",
  "general",
];

const ALL_METRICS: readonly MetricKey[] = [
  "ordersToday",
  "awaitingCollection",
  "awaitingReception",
  "awaitingResults",
  "awaitingVerification",
  "awaitingRelease",
  "outstanding",
];

const ALL_PANELS: readonly PanelKey[] = [
  "specimens",
  "urgentOrders",
  "verification",
  "release",
  "invoices",
];

describe("derivePersona", () => {
  it("reads a receptionist from registration rights with no bench access", () => {
    expect(derivePersona(canFrom(["patient:create", "visit:create", "order:create"]))).toBe(
      "reception",
    );
  });

  it("reads a collector from sample:collect without result entry", () => {
    expect(derivePersona(canFrom(["sample:collect", "sample:read"]))).toBe("collection");
  });

  it("reads a technician from result:enter without verification", () => {
    expect(derivePersona(canFrom(["result:enter", "result:read"]))).toBe("technician");
  });

  it("reads a pathologist from result:verify", () => {
    expect(derivePersona(canFrom(["result:enter", "result:verify"]))).toBe("pathologist");
  });

  it("reads billing from payment or invoice rights", () => {
    expect(derivePersona(canFrom(["payment:create"]))).toBe("billing");
    expect(derivePersona(canFrom(["billing:create"]))).toBe("billing");
  });

  it("prefers manager when somebody both verifies and administers", () => {
    // A head of laboratory wants the whole day, not the bench's half.
    expect(derivePersona(canFrom(["dashboard:read", "user:manage", "result:verify"]))).toBe(
      "manager",
    );
  });

  it("falls back rather than guessing for an unfamiliar permission set", () => {
    expect(derivePersona(canFrom(["report:read"]))).toBe("general");
    expect(derivePersona(canFrom([]))).toBe("general");
  });
});

describe("ordering", () => {
  it("keeps every metric for every persona", () => {
    const items = ALL_METRICS.map((key) => ({ key }));

    for (const persona of ALL_PERSONAS) {
      const ordered = orderBy(items, (key) => metricRank(persona, key));
      expect(ordered).toHaveLength(ALL_METRICS.length);
      expect(new Set(ordered.map((item) => item.key))).toEqual(new Set(ALL_METRICS));
    }
  });

  it("keeps every panel for every persona", () => {
    const items = ALL_PANELS.map((key) => ({ key }));

    for (const persona of ALL_PERSONAS) {
      const ordered = orderBy(items, (key) => panelRank(persona, key));
      expect(ordered).toHaveLength(ALL_PANELS.length);
      expect(new Set(ordered.map((item) => item.key))).toEqual(new Set(ALL_PANELS));
    }
  });

  it("keeps a partial set intact — a caller may be sent only some sections", () => {
    // What a technician without billing access actually receives.
    const items = [{ key: "awaitingResults" as const }, { key: "ordersToday" as const }];
    const ordered = orderBy(items, (key) => metricRank("technician", key));

    expect(ordered.map((item) => item.key)).toEqual(["awaitingResults", "ordersToday"]);
  });

  it("leads a pathologist with verification and release", () => {
    const items = ALL_METRICS.map((key) => ({ key }));
    const ordered = orderBy(items, (key) => metricRank("pathologist", key));

    expect(ordered.slice(0, 2).map((item) => item.key)).toEqual([
      "awaitingVerification",
      "awaitingRelease",
    ]);
  });

  it("leads a collector with the collection queue", () => {
    const items = ALL_METRICS.map((key) => ({ key }));
    const ordered = orderBy(items, (key) => metricRank("collection", key));

    expect(ordered.slice(0, 2).map((item) => item.key)).toEqual([
      "awaitingCollection",
      "awaitingReception",
    ]);
  });

  it("leads billing with the money", () => {
    const items = ALL_METRICS.map((key) => ({ key }));
    expect(orderBy(items, (key) => metricRank("billing", key))[0]?.key).toBe("outstanding");
  });

  it("leaves a manager the declared order, start of day to end", () => {
    const items = ALL_METRICS.map((key) => ({ key }));
    const ordered = orderBy(items, (key) => metricRank("manager", key));

    expect(ordered.map((item) => item.key)).toEqual(ALL_METRICS);
  });

  it("is stable for everything a persona does not name", () => {
    const items = ALL_METRICS.map((key) => ({ key }));
    const ordered = orderBy(items, (key) => metricRank("billing", key));

    // "outstanding" and "ordersToday" are promoted; the rest keep their
    // declared order behind them rather than being shuffled.
    expect(ordered.map((item) => item.key)).toEqual([
      "outstanding",
      "ordersToday",
      "awaitingCollection",
      "awaitingReception",
      "awaitingResults",
      "awaitingVerification",
      "awaitingRelease",
    ]);
  });
});
