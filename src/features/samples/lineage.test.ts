import { describe, expect, it } from "vitest";

import { sampleLineage, samplesForOrderItem, specimenSituation } from "./lineage";
import type { Sample } from "./types";

/**
 * Specimen lineage — the derivation UI-16 rests on (§R.2 A-3, A-4).
 *
 * Pure logic, so no DOM: these are the rules, and the components that render
 * them are tested in `samples.test.tsx` and `results.test.tsx`.
 *
 * The properties that matter:
 *
 * 1. A tube that replaced nothing and was replaced by nothing has no chain —
 *    "no empty forward slot", which the acceptance criterion names.
 * 2. Two consecutive recollections read as one chain of three.
 * 3. The chain is in draw order whatever order the response arrived in.
 * 4. A malformed chain cannot hang the tab.
 * 5. "Which tube is this test waiting on" gets the same answer here as
 *    `pickSample` gives on the server.
 */

let next = 0;

function sample(over: Partial<Sample> = {}): Sample {
  next += 1;
  const id = over.id ?? `s-${String(next)}`;
  return {
    id,
    barcode: over.barcode ?? `SMP-${id}`,
    branchId: "b-1",
    orderId: "o-1",
    sampleTypeId: "st-1",
    containerId: "c-1",
    status: "PENDING",
    collectedAt: null,
    receivedAt: null,
    rejectedAt: null,
    rejectionReason: null,
    replacesSampleId: null,
    version: 1,
    createdAt: "2026-12-01T09:00:00.000Z",
    ...over,
  };
}

/** A tube carrying one ordered test, through `sample_items`. */
function carrying(orderItemId: string, over: Partial<Sample> = {}): Sample {
  const base = sample(over);
  return {
    ...base,
    items: [
      {
        id: `si-${base.id}`,
        orderItemId,
        orderItem: { id: orderItemId, status: "PENDING", test: null },
      },
    ],
  };
}

describe("sampleLineage", () => {
  it("says nothing about a tube that stands alone", () => {
    const only = sample();
    // The acceptance criterion: no empty forward slot on an ordinary tube.
    expect(sampleLineage([only], only.id)).toBeNull();
  });

  it("finds the replacement the server cannot be asked for", () => {
    const rejected = sample({ id: "s-a", status: "REJECTED", rejectionReason: "Haemolysed" });
    const redrawn = sample({ id: "s-b", replacesSampleId: "s-a" });

    const lineage = sampleLineage([rejected, redrawn], "s-a");

    // Forward: derived by matching `replacesSampleId`, which no endpoint
    // filters on.
    expect(lineage?.replacement?.id).toBe("s-b");
    expect(lineage?.replaces).toBeNull();
    expect(lineage?.chain.map((step) => step.id)).toEqual(["s-a", "s-b"]);
  });

  it("reads two consecutive recollections as one chain of three", () => {
    const first = sample({ id: "s-a", status: "REJECTED", rejectionReason: "Haemolysed" });
    const second = sample({ id: "s-b", status: "REJECTED", replacesSampleId: "s-a" });
    const third = sample({ id: "s-c", replacesSampleId: "s-b" });

    // Asked about the middle tube, which is the case a backward-only link
    // could not express at all: it replaced one and was itself replaced.
    const middle = sampleLineage([first, second, third], "s-b");
    expect(middle?.chain.map((step) => step.id)).toEqual(["s-a", "s-b", "s-c"]);
    expect(middle?.replaces?.id).toBe("s-a");
    expect(middle?.replacement?.id).toBe("s-c");
    expect(middle?.chain.filter((step) => step.current).map((step) => step.id)).toEqual(["s-b"]);

    // And from either end the chain is the same three tubes in draw order.
    expect(sampleLineage([first, second, third], "s-a")?.chain.map((s) => s.id)).toEqual([
      "s-a",
      "s-b",
      "s-c",
    ]);
    expect(sampleLineage([first, second, third], "s-c")?.chain.map((s) => s.id)).toEqual([
      "s-a",
      "s-b",
      "s-c",
    ]);
  });

  it("puts the chain in draw order however the response was ordered", () => {
    const first = sample({ id: "s-a", status: "REJECTED" });
    const second = sample({ id: "s-b", status: "REJECTED", replacesSampleId: "s-a" });
    const third = sample({ id: "s-c", replacesSampleId: "s-b" });

    expect(sampleLineage([third, first, second], "s-c")?.chain.map((s) => s.id)).toEqual([
      "s-a",
      "s-b",
      "s-c",
    ]);
  });

  it("ignores an unrelated tube on the same order", () => {
    const rejected = sample({ id: "s-a", status: "REJECTED" });
    const redrawn = sample({ id: "s-b", replacesSampleId: "s-a" });
    // A different specimen type on the same order — not part of this chain.
    const other = sample({ id: "s-z" });

    expect(sampleLineage([rejected, redrawn, other], "s-a")?.chain.map((s) => s.id)).toEqual([
      "s-a",
      "s-b",
    ]);
  });

  it("does not hang on a chain that points at itself", () => {
    // `replaces_sample_id` has no constraint stopping this. A malformed
    // chain has to render wrongly rather than lock the tab.
    const loop = sample({ id: "s-a", replacesSampleId: "s-a" });
    expect(sampleLineage([loop], "s-a")).toBeNull();

    const one = sample({ id: "s-a", replacesSampleId: "s-b" });
    const two = sample({ id: "s-b", replacesSampleId: "s-a" });
    const lineage = sampleLineage([one, two], "s-a");

    // Terminating is not enough: a two-link cycle satisfies the backward
    // and the forward walk with the *same* tube, so a `seen` set per
    // direction would render it on both sides of the chain under a
    // duplicate React key. No specimen may appear twice.
    const ids = lineage?.chain.map((step) => step.id) ?? [];
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(["s-b", "s-a"]);
  });

  it("drops a backward link the order's specimens do not contain", () => {
    // Should not happen — a recollection is created on the same order — but
    // an unresolvable id must not produce a link to a barcode nobody has.
    const orphan = sample({ id: "s-b", replacesSampleId: "s-missing" });
    expect(sampleLineage([orphan], "s-b")).toBeNull();
  });

  it("says nothing about a tube that is not in the list at all", () => {
    expect(sampleLineage([sample({ id: "s-a" })], "s-nope")).toBeNull();
  });
});

describe("samplesForOrderItem", () => {
  it("links through sample_items, never through the specimen type", () => {
    const mine = carrying("oi-1", { id: "s-a" });
    // Same specimen type, different test: joining on `tests.sample_type_id`
    // would claim this one too (AGENTS.md, Phase 10).
    const theirs = carrying("oi-2", { id: "s-b" });

    expect(samplesForOrderItem([mine, theirs], "oi-1").map((s) => s.id)).toEqual(["s-a"]);
  });

  it("finds every tube a test has ridden on", () => {
    const rejected = carrying("oi-1", { id: "s-a", status: "REJECTED" });
    const redrawn = carrying("oi-1", { id: "s-b", replacesSampleId: "s-a" });

    expect(samplesForOrderItem([rejected, redrawn], "oi-1")).toHaveLength(2);
  });
});

describe("specimenSituation", () => {
  it("says nothing about a test whose specimen is merely uncollected", () => {
    // The ordinary course of a morning. A statement on every line until the
    // phlebotomist arrives would train people to ignore the one that counts.
    expect(specimenSituation([carrying("oi-1")], "oi-1")).toBeNull();
  });

  it("says nothing about a test with no specimen at all", () => {
    expect(specimenSituation([], "oi-1")).toBeNull();
    expect(specimenSituation([carrying("oi-2")], "oi-1")).toBeNull();
  });

  it("says nothing once the replacement has been received", () => {
    // The sheet is open for entry at this point, so there is nothing to
    // state: `pickSample` picks the received tube and the server does not
    // block.
    const rejected = carrying("oi-1", { id: "s-a", status: "REJECTED" });
    const received = carrying("oi-1", { id: "s-b", status: "RECEIVED", replacesSampleId: "s-a" });

    expect(specimenSituation([rejected, received], "oi-1")?.kind).toBe("recollected");
  });

  it("asks for a recollection when every tube was rejected", () => {
    const situation = specimenSituation(
      [carrying("oi-1", { id: "s-a", status: "REJECTED", rejectionReason: "Clotted" })],
      "oi-1",
    );

    expect(situation?.kind).toBe("awaiting-recollection");
    expect(situation?.kind === "awaiting-recollection" && situation.rejected.barcode).toBe(
      "SMP-s-a",
    );
  });

  it("names the newest rejection after two failed draws", () => {
    const first = carrying("oi-1", { id: "s-a", status: "REJECTED", rejectionReason: "Clotted" });
    const second = carrying("oi-1", {
      id: "s-b",
      status: "REJECTED",
      replacesSampleId: "s-a",
      rejectionReason: "Haemolysed",
    });

    const situation = specimenSituation([first, second], "oi-1");
    expect(situation?.kind).toBe("awaiting-recollection");
    // The newest, not the first: the earlier rejections are history, and the
    // chain on the sample screen is where history is read.
    expect(situation?.kind === "awaiting-recollection" && situation.rejected.id).toBe("s-b");
  });

  it("says the replacement is on its way when one has been drawn", () => {
    const rejected = carrying("oi-1", { id: "s-a", status: "REJECTED" });
    const redrawn = carrying("oi-1", {
      id: "s-b",
      status: "COLLECTED",
      replacesSampleId: "s-a",
    });

    const situation = specimenSituation([rejected, redrawn], "oi-1");
    expect(situation?.kind).toBe("recollected");
    expect(situation?.kind === "recollected" && situation.replacement.id).toBe("s-b");
  });

  it("agrees with pickSample on which tube the sheet is about", () => {
    // `pickSample`: RECEIVED, else any non-rejected, else the first. A
    // received tube wins over a collected one even when the collected one
    // was drawn later, and that is the tube the statement must name.
    const rejected = carrying("oi-1", { id: "s-a", status: "REJECTED" });
    const received = carrying("oi-1", { id: "s-b", status: "RECEIVED", replacesSampleId: "s-a" });
    const stray = carrying("oi-1", { id: "s-c", status: "COLLECTED" });

    const situation = specimenSituation([rejected, received, stray], "oi-1");
    expect(situation?.kind === "recollected" && situation.replacement.id).toBe("s-b");
  });
});
