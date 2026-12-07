import type { Sample, SampleStatus } from "./types";

/**
 * Specimen lineage, derived in the browser — docs/UI_IMPLEMENTATION_PLAN.md
 * §R.2 A-3, A-4 (UI-16).
 *
 * ## Why this is a derivation and not an endpoint
 *
 * `samples.replaces_sample_id` points **backwards**, and no endpoint filters
 * on it, so the chain can be walked from a replacement to the tube it
 * replaced but never the other way (§Q.5). It needs no endpoint: a
 * recollection is always created on the same order as the tube it replaces
 * — `SamplesService.reject` reads the rejected sample's own `orderId` to
 * build it — so `GET /orders/:id/samples` already returns every link in the
 * chain, and the forward direction is a lookup over that one response.
 *
 * **The risk this carries is written down in the phase, not just here.** The
 * derivation holds only while a recollection stays on the same order. If
 * that ever changes it becomes a server concern, and the rule UI-16 set is
 * that this file is then **deleted rather than widened** — a lineage that is
 * right most of the time is worse than one the screen admits it cannot draw.
 *
 * ## Nothing here guesses
 *
 * `specimenSituation` mirrors `pickSample` in
 * `labman-server/src/results/result-lifecycle.service.ts`, which is what
 * decides which specimen a result sheet is about. The copy is deliberate and
 * quoted below: the question "which tube is this test waiting on" has to get
 * the same answer in the browser as on the server, or the statement on the
 * order line would contradict the refusal on the entry screen.
 */

/** One specimen in a chain, with only what a statement about it needs. */
export interface LineageLink {
  id: string;
  barcode: string;
  status: SampleStatus;
  rejectionReason: string | null;
  /** True for the specimen the caller asked about. */
  current: boolean;
}

export interface Lineage {
  /** Every link, oldest first. Always contains the specimen asked about. */
  chain: LineageLink[];
  /** The specimen drawn to replace the one asked about, if there is one. */
  replacement: LineageLink | null;
  /** The specimen the one asked about was drawn to replace, if resolvable. */
  replaces: LineageLink | null;
}

function link(sample: Sample, current: boolean): LineageLink {
  return {
    id: sample.id,
    barcode: sample.barcode,
    status: sample.status,
    rejectionReason: sample.rejectionReason,
    current,
  };
}

/**
 * The recollection chain one specimen sits in, or null when it sits alone.
 *
 * Null rather than a one-link chain on purpose: a specimen that replaced
 * nothing and was replaced by nothing has no lineage to state, and a panel
 * saying so would be noise on every ordinary tube. The acceptance criterion
 * is that "a sample with no replacement shows no empty forward slot".
 *
 * Walks backwards through `replacesSampleId` and forwards through whichever
 * sample names this one, so two consecutive recollections read as one chain
 * of three rather than two unrelated links (UI-16 task 2).
 *
 * The `seen` sets are not defensive padding. `replaces_sample_id` has no
 * constraint stopping a cycle, and a malformed chain must render wrongly
 * rather than hang the tab it is rendering in.
 */
export function sampleLineage(samples: readonly Sample[], currentId: string): Lineage | null {
  const current = samples.find((sample) => sample.id === currentId);
  if (!current) return null;

  const byId = new Map(samples.map((sample) => [sample.id, sample]));
  const replacedBy = new Map<string, Sample>();
  for (const sample of samples) {
    if (sample.replacesSampleId !== null) replacedBy.set(sample.replacesSampleId, sample);
  }

  // **One** `seen` set across both walks, not one each. A two-link cycle
  // (a replaces b, b replaces a) otherwise satisfies both directions and
  // puts the same tube on both sides of the chain — which terminates, but
  // renders a specimen twice under a duplicate React key.
  const seen = new Set<string>([currentId]);

  const earlier: Sample[] = [];
  for (let at = current; at.replacesSampleId !== null;) {
    const previous = byId.get(at.replacesSampleId);
    if (!previous || seen.has(previous.id)) break;
    seen.add(previous.id);
    earlier.unshift(previous);
    at = previous;
  }

  const later: Sample[] = [];
  for (let at = current; ;) {
    const next = replacedBy.get(at.id);
    if (!next || seen.has(next.id)) break;
    seen.add(next.id);
    later.push(next);
    at = next;
  }

  if (earlier.length === 0 && later.length === 0) return null;

  const previous = earlier.at(-1);

  return {
    chain: [
      ...earlier.map((sample) => link(sample, false)),
      link(current, true),
      ...later.map((sample) => link(sample, false)),
    ],
    replacement: later[0] ? link(later[0], false) : null,
    replaces: previous ? link(previous, false) : null,
  };
}

/**
 * What is standing between an ordered test and a result, when a specimen is.
 *
 * `null` means "nothing to state" — either this test needs no tube, or the
 * tube it needs has not been rejected. It deliberately says nothing about a
 * specimen that is merely uncollected: that is the ordinary course of a
 * morning, it is already on the sample list with its own badge, and a
 * statement on every line until the phlebotomist arrives would train people
 * to ignore the one that matters.
 */
export type SpecimenSituation =
  /** Every tube for this test was rejected and none has been redrawn. */
  | { kind: "awaiting-recollection"; rejected: LineageLink }
  /** A tube was rejected and the replacement is in hand or on its way. */
  | { kind: "recollected"; rejected: LineageLink; replacement: LineageLink }
  | null;

/**
 * Which specimen a result sheet is about.
 *
 * A verbatim copy of `pickSample`:
 *
 *     samples.find((s) => s.status === "RECEIVED")
 *       ?? samples.find((s) => s.status !== "REJECTED")
 *       ?? samples[0]
 *       ?? null
 *
 * Copied rather than approximated because the two have to agree. If
 * `pickSample` ever changes, this moves with it.
 */
function pickSample(samples: readonly Sample[]): Sample | null {
  return (
    samples.find((sample) => sample.status === "RECEIVED") ??
    samples.find((sample) => sample.status !== "REJECTED") ??
    samples[0] ??
    null
  );
}

/** The specimens carrying one ordered test, through `sample_items`. */
export function samplesForOrderItem(samples: readonly Sample[], orderItemId: string): Sample[] {
  // Through `sample_items`, which is the explicit sample↔test link. Never by
  // joining on `tests.sample_type_id`, which is ambiguous the moment a
  // recollection exists — and a recollection is exactly what this is for
  // (AGENTS.md, Phase 10).
  return samples.filter((sample) =>
    (sample.items ?? []).some((item) => item.orderItemId === orderItemId),
  );
}

export function specimenSituation(
  samples: readonly Sample[],
  orderItemId: string,
): SpecimenSituation {
  const carrying = samplesForOrderItem(samples, orderItemId);
  if (carrying.length === 0) return null;

  // The **last** rejected tube is the one worth naming: with two
  // consecutive recollections the earlier rejections are history, and the
  // chain on `/samples/[sampleId]` is where history is read. Last is newest
  // because `SamplesService.listForOrder` orders by `created_at` ascending,
  // with the barcode breaking the tie between tubes planned in the same
  // statement.
  const rejected = carrying.filter((sample) => sample.status === "REJECTED");
  const latestRejected = rejected.at(-1);
  if (!latestRejected) return null;

  const live = pickSample(carrying);

  // `pickSample` returns a rejected tube only when every tube is rejected,
  // which is precisely the state in which no replacement has been drawn.
  if (live === null || live.status === "REJECTED") {
    return { kind: "awaiting-recollection", rejected: link(latestRejected, false) };
  }

  return {
    kind: "recollected",
    rejected: link(latestRejected, false),
    replacement: link(live, false),
  };
}
