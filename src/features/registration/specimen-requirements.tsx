"use client";

import { TestTubes } from "lucide-react";

import { EmptyState } from "@/components/ui/data-table";
import { Statement } from "@/components/ui/statement";
import { Surface, SurfacePanel } from "@/components/ui/surface";
import { specimenKey } from "@/features/orders/specimen-plan";
import type { NamedPackage, SpecimenPlanState } from "@/features/orders/use-specimen-plan";

/** "1 tube" / "3 tubes" — the figure a patient is told. */
function tubeCount(count: number): string {
  return count === 1 ? "1 tube" : `${String(count)} tubes`;
}

/**
 * What the chosen tests will need drawn, live —
 * docs/UI_IMPLEMENTATION_PLAN.md §R.2 A-9, Phase UI-13.2.
 *
 * The third column of the selection stage, recomputed on every add and
 * remove. It is the last moment a receptionist can tell a patient how many
 * tubes they are about to have taken, and the last moment anybody can notice
 * that a test cannot be ordered at all.
 *
 * ## It decides nothing
 *
 * `planSpecimens` groups, and it mirrors `groupForCollection` on the server
 * character for character — **one specimen per distinct
 * `(sample_type_id, container_id)`**, a null container joining the named
 * container of its sample type where that type asks for exactly one. Nothing
 * here guesses, and nothing here writes: specimens are planned by the server
 * inside the transaction that writes the order, and this panel has no way to
 * create one (docs/PHASES.md §16).
 *
 * Two tests agreeing on "serum" and naming different tubes are therefore
 * **two draws**, not one. That is the case this panel exists to make visible
 * before the order is placed.
 *
 * ## Three states, and none of them is silence
 *
 * - **Planned** — a tube, its container, and the tests riding on it.
 * - **Needs none** — `requires_specimen = false`, a configuration choice,
 *   named rather than omitted.
 * - **Not configured** — needs a specimen and names no type. The server
 *   refuses an order containing one (`OrdersService.resolveLines`), so the
 *   panel says so first and the stage's primary action is held shut. A test
 *   whose specimen requirement is unknown is never quietly dropped from the
 *   count.
 */
export function SpecimenRequirements({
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
  const nothingKnown =
    plan.specimens.length === 0 &&
    plan.noSpecimen.length === 0 &&
    plan.unconfigured.length === 0 &&
    pending.length === 0 &&
    unreadable.length === 0;

  if (nothingKnown) {
    return (
      <Surface level="outline" className="px-xl py-xxl">
        <EmptyState
          icon={<TestTubes aria-hidden="true" className="size-5" />}
          title="No specimen yet."
          description="Tubes appear here as tests are added, grouped the way the laboratory will draw them."
        />
      </Surface>
    );
  }

  return (
    <div className="flex flex-col gap-md">
      {/* The refusal, before the order is attempted. In the business-status
          palette and not the feedback one: the catalogue is in a state that
          cannot be ordered against, which is a fact about configuration
          rather than a fault in what the receptionist just did
          (docs/DESIGN.md §6). */}
      {plan.unconfigured.length > 0 ? (
        <Statement
          tone="rejected"
          title={
            plan.unconfigured.length === 1
              ? "1 test cannot be ordered yet"
              : `${String(plan.unconfigured.length)} tests cannot be ordered yet`
          }
        >
          No specimen type is configured for {plan.unconfigured.join(", ")}. Set one under Master
          data → Tests, or mark the test as needing no specimen. Placing this order will be refused
          until then.
        </Statement>
      ) : null}

      {plan.specimens.length === 0 ? null : (
        <SurfacePanel
          titleId="specimen-requirements-heading"
          title="Specimens"
          action={
            <span className="text-caption text-ink-muted" data-numeric>
              {tubeCount(plan.specimens.length)}
            </span>
          }
        >
          <div className="border-b border-border bg-surface-subtle px-lg py-sm">
            <p className="text-caption text-ink-muted">
              Tests sharing a specimen type <strong className="font-semibold">and</strong> container
              share one tube. Planned when the order is placed.
            </p>
          </div>

          <ul className="flex flex-col">
            {plan.specimens.map((specimen, index) => (
              <li
                key={specimenKey(specimen)}
                className="flex flex-col gap-xs border-b border-border px-lg py-md last:border-b-0"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-md">
                  <span className="text-body text-ink">
                    {label(specimen.sampleTypeId) ?? "Specimen type not listed"}
                  </span>
                  {/* One group is one draw — that is what the grouping means
                      — so a per-row count would read "1 tube" for ever. The
                      row is numbered instead, which is how a tray of tubes
                      is actually counted off, and the figure that varies is
                      the panel's own. */}
                  <span className="text-caption text-ink-muted" data-numeric>
                    {`Tube ${String(index + 1)}`}
                  </span>
                </div>

                <span className="text-caption text-ink-secondary">
                  {label(specimen.containerId) ?? "no container named"}
                </span>

                {/* Which tests share this tube, named rather than counted —
                    the question a receptionist is actually asked. */}
                <span className="text-caption text-ink-muted">
                  {specimen.tests.length === 1
                    ? specimen.tests[0]
                    : `Shared by ${String(specimen.tests.length)}: ${specimen.tests.join(", ")}`}
                </span>
              </li>
            ))}
          </ul>
        </SurfacePanel>
      )}

      {plan.noSpecimen.length > 0 ? (
        <p className="text-caption text-ink-muted">
          No specimen needed: {plan.noSpecimen.join(", ")}
        </p>
      ) : null}

      {/* A package whose tests have not arrived is stated as unknown rather
          than silently omitted: a plan saying "1 tube" while a panel of six
          is still loading would be read as the answer. */}
      {pending.length > 0 ? (
        <p className="text-caption text-ink-muted">
          Still reading the tests in {pending.map((chosen) => chosen.name).join(", ")}…
        </p>
      ) : null}

      {unreadable.length > 0 ? (
        <p className="text-caption font-semibold text-warning">
          Could not read the tests in {unreadable.map((chosen) => chosen.name).join(", ")}, so their
          specimens are not counted here.
        </p>
      ) : null}
    </div>
  );
}
