"use client";

import { TestTubes } from "lucide-react";

import { Surface } from "@/components/ui/surface";
import type { NamedPackage, SpecimenPlanState } from "./use-specimen-plan";
import type { OrderableTest } from "./types";

/**
 * One tube this order will need, and what it carries.
 *
 * Exported because the grouping is the part worth testing: it has to agree
 * with `SamplesService.planForOrder`, and a screen test asserting rendered
 * text would not say whether it does.
 */
export interface PlannedSpecimen {
  sampleTypeId: string;
  /** The container every test on this tube is drawn into; null when none names one. */
  containerId: string | null;
  /** Test names, in the order they were chosen. */
  tests: string[];
}

/**
 * A stable identity for one planned tube.
 *
 * The sample type alone is no longer unique — one type can need two tubes
 * when its tests name different containers — so a list keyed on it would
 * collapse two rows into one.
 */
export function specimenKey(specimen: PlannedSpecimen): string {
  return `${specimen.sampleTypeId}:${specimen.containerId ?? ""}`;
}

export interface SpecimenPlan {
  specimens: PlannedSpecimen[];
  /**
   * Tests the laboratory has **said** need no tube —
   * `requires_specimen = false`. A configuration choice, not an error.
   */
  noSpecimen: string[];
  /**
   * Tests that need a tube and name no specimen type.
   *
   * These used to be counted in `noSpecimen`, which is the defect this
   * split exists to fix: the preview told a receptionist no specimen was
   * needed for a test that in fact could not be reported at all, because
   * nothing would ever be drawn for it. They are not orderable — the server
   * refuses the order and names them — so the screen has to say so before
   * the order is attempted.
   */
  unconfigured: string[];
}

/**
 * Which of the three states a test is in.
 *
 * An absent `requiresSpecimen` reads as `true`, matching the column's own
 * default: a server that predates the column has tests that need specimens,
 * and treating the absence as `false` would restore exactly the silent
 * "no specimen needed" this replaced.
 */
export function specimenRequirement(
  test: OrderableTest,
): "planned" | "none-needed" | "unconfigured" {
  if (test.requiresSpecimen === false) return "none-needed";
  return test.sampleTypeId === null ? "unconfigured" : "planned";
}

/**
 * Which specimens an order will plan, computed the way the server will.
 *
 * `groupForCollection` in the server's
 * `master-data/specimen-configuration.ts` is the authority and this mirrors
 * it exactly:
 *
 * - **One specimen per distinct `(sample_type_id, container_id)`.** Not per
 *   sample type: two tests agreeing on "whole blood" and naming different
 *   tubes cannot share a draw, and merging them — which is what this and the
 *   planner both used to do — produced one tube in which one of the two
 *   tests could not be run.
 * - **A null container is "unspecified", not a different tube.** It joins
 *   the named container of its sample type when that type asks for exactly
 *   one, and forms its own group when the type asks for two or more, where
 *   there is no longer an obvious tube to put it in.
 * - A test configured as needing no specimen — `requires_specimen = false`
 *   — is skipped.
 *
 * A test that needs a specimen and names no type is **neither grouped nor
 * skipped**: it goes to `unconfigured`, because `OrdersService.resolveLines`
 * refuses an order containing one. That used to be the same silent skip on
 * both sides, and it was wrong on both: the server planned no tube and the
 * preview called it "no specimen needed".
 *
 * Mirroring a server rule in the browser is normally the thing not to do.
 * It is justified here by what the preview is *for*: the answer is needed
 * before the order exists, so there is nothing to ask the server about yet,
 * and the preview makes no claim the server then has to honour — placing the
 * order is still what decides which tubes exist (docs/PHASES.md §16). If
 * `planForOrder` ever groups differently, this has to move with it, which
 * is why the rule is quoted here rather than paraphrased.
 */
export function planSpecimens(tests: readonly OrderableTest[]): SpecimenPlan {
  const noSpecimen: string[] = [];
  const unconfigured: string[] = [];
  /** The tests that will be drawn, in the order they were chosen. */
  const collectable: { name: string; sampleTypeId: string; containerId: string | null }[] = [];

  for (const test of tests) {
    const requirement = specimenRequirement(test);

    if (requirement === "none-needed") {
      noSpecimen.push(test.name);
      continue;
    }

    if (requirement === "unconfigured") {
      // Not grouped, not counted, not called "no specimen needed". The
      // server will refuse the order naming this test, and the preview's
      // job is to say so first.
      unconfigured.push(test.name);
      continue;
    }

    collectable.push({
      name: test.name,
      // `specimenRequirement` has established this is non-null.
      sampleTypeId: test.sampleTypeId as string,
      containerId: test.containerId,
    });
  }

  /**
   * A member carries where it was chosen, so both the tubes and the tests
   * within each can be put back into selection order at the end.
   *
   * The position, not the name: two tests in a catalogue may share a name,
   * and resolving an order by looking a name back up would put both of them
   * wherever the first one sits.
   */
  interface Member {
    name: string;
    at: number;
  }

  // Pass one: by sample type, keeping the distinct named containers each
  // one asks for separate from the tests that name none.
  const byType = new Map<string, { named: Map<string, Member[]>; unspecified: Member[] }>();

  collectable.forEach((test, at) => {
    let bucket = byType.get(test.sampleTypeId);
    if (bucket === undefined) {
      bucket = { named: new Map(), unspecified: [] };
      byType.set(test.sampleTypeId, bucket);
    }

    const member = { name: test.name, at };

    if (test.containerId === null) {
      bucket.unspecified.push(member);
      return;
    }

    const named = bucket.named.get(test.containerId);
    if (named === undefined) bucket.named.set(test.containerId, [member]);
    else named.push(member);
  });

  // Pass two: resolve the unspecified ones, per the rule above.
  const grouped: { sampleTypeId: string; containerId: string | null; members: Member[] }[] = [];

  for (const [sampleTypeId, bucket] of byType) {
    const named = [...bucket.named];

    if (named.length === 1 && bucket.unspecified.length > 0) {
      const [containerId, members] = named[0] as [string, Member[]];
      grouped.push({ sampleTypeId, containerId, members: [...members, ...bucket.unspecified] });
      continue;
    }

    for (const [containerId, members] of named) {
      grouped.push({ sampleTypeId, containerId, members });
    }

    if (bucket.unspecified.length > 0) {
      grouped.push({ sampleTypeId, containerId: null, members: bucket.unspecified });
    }
  }

  // Selection order, so the tubes — and the tests listed on each — read in
  // the order somebody built the order rather than in whichever order the
  // two passes happened to produce.
  const first = (members: readonly Member[]) => Math.min(...members.map((member) => member.at));

  const specimens = grouped
    .sort((a, b) => first(a.members) - first(b.members))
    .map((group) => ({
      sampleTypeId: group.sampleTypeId,
      containerId: group.containerId,
      tests: [...group.members].sort((a, b) => a.at - b.at).map((member) => member.name),
    }));

  return { specimens, noSpecimen, unconfigured };
}

/**
 * The specimen preview on the order builder —
 * docs/UI_IMPLEMENTATION_PLAN.md §R.2 A-9, §S.3 S-4, Phase UI-15.
 *
 * The builder used to show a name, a code and a price, so which tubes an
 * order would need was knowable only after it was placed — by which time
 * the patient has often left the counter. Everything this needs is already
 * on the catalogue rows the builder fetched.
 *
 * ## It renders a plan; it no longer owns one
 *
 * `useSpecimenPlan` computes it, because the screen placing the order needs
 * the same answer in order to refuse an order the server would reject — and
 * a panel that reported its plan upwards through a callback had to guard that
 * callback against a render loop. This is now the compact band the builder
 * shows beside its selection, and nothing more. The registration workspace
 * renders the same plan in its own fuller panel.
 *
 * A package whose expansion has not arrived yet is **stated as unknown**
 * rather than silently omitted. A plan that said "1 specimen" while a panel
 * of six was still loading would be read as the answer.
 */
export function SpecimenPlanPanel({
  plan,
  pending,
  unreadable,
  label,
}: {
  plan: SpecimenPlanState["plan"];
  pending: readonly NamedPackage[];
  unreadable: readonly NamedPackage[];
  label: SpecimenPlanState["label"];
}) {
  return (
    <Surface level="band" padding="sm" as="section" aria-labelledby="specimen-plan-heading">
      <h3
        id="specimen-plan-heading"
        className="flex items-center gap-xs text-label text-ink-secondary"
      >
        <TestTubes aria-hidden="true" className="size-4" />
        {plan.specimens.length === 1
          ? "1 specimen will be planned"
          : `${String(plan.specimens.length)} specimens will be planned`}
      </h3>

      <ul className="mt-sm flex flex-col gap-xs">
        {plan.specimens.map((specimen) => (
          <li key={specimenKey(specimen)} className="text-small text-ink">
            <span className="font-medium">
              {label(specimen.sampleTypeId) ?? "Specimen type not listed"}
            </span>
            {" · "}
            <span className="text-ink-secondary">
              {label(specimen.containerId) ?? "no container named"}
            </span>
            {/* Which tests share this tube — the question a receptionist is
                actually asked, and the reason the names are listed rather
                than counted. */}
            <span className="block text-caption text-ink-muted">
              {specimen.tests.length === 1
                ? specimen.tests[0]
                : `Shared by ${String(specimen.tests.length)}: ${specimen.tests.join(", ")}`}
            </span>
          </li>
        ))}
      </ul>

      {/* The refusal, before the order is attempted. In the business-status
          palette and not the feedback one: the catalogue is in a state that
          cannot be ordered against, which is a fact about configuration
          rather than a fault in what the receptionist just did. */}
      {plan.unconfigured.length > 0 ? (
        <div
          role="status"
          className="mt-sm rounded-md bg-status-rejected-bg px-md py-sm text-small text-ink"
        >
          <p className="font-semibold text-status-rejected-fg">
            <span aria-hidden="true">! </span>
            {plan.unconfigured.length === 1
              ? "1 test cannot be ordered yet"
              : `${String(plan.unconfigured.length)} tests cannot be ordered yet`}
          </p>
          <p className="mt-xs">
            No specimen type is configured for {plan.unconfigured.join(", ")}. Set one under Master
            data → Tests, or mark the test as needing no specimen. Placing this order will be
            refused until then.
          </p>
        </div>
      ) : null}

      {plan.noSpecimen.length > 0 ? (
        <p className="mt-sm text-caption text-ink-muted">
          No specimen needed: {plan.noSpecimen.join(", ")}
        </p>
      ) : null}

      {pending.length > 0 ? (
        <p className="mt-sm text-caption text-ink-muted">
          Still reading the tests in {pending.map((chosen) => chosen.name).join(", ")}…
        </p>
      ) : null}

      {unreadable.length > 0 ? (
        <p className="mt-sm text-caption font-semibold text-warning">
          Could not read the tests in {unreadable.map((chosen) => chosen.name).join(", ")}, so their
          specimens are not counted here.
        </p>
      ) : null}

      {/* The server plans the tubes when the order is written, and a tube
          already waiting for this patient can take another test — so this is
          what the order asks for, not a promise about how many labels will
          print (docs/PHASES.md §16). */}
      <p className="mt-sm text-caption text-ink-muted">
        Planned when the order is placed. Tests sharing a specimen type share one tube.
      </p>
    </Surface>
  );
}
