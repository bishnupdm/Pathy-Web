"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Printer, TestTubes } from "lucide-react";

import { apiData } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/data-table";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { Statement } from "@/components/ui/statement";
import { Surface, SurfacePanel } from "@/components/ui/surface";
import { StatusBadge } from "@/components/status-badge";
import { useCatalogueOptions } from "@/features/master-data/use-catalogue-options";
import { planSpecimens, specimenKey } from "@/features/orders/specimen-plan";
import type { OrderableTest } from "@/features/orders/types";
import type { Order } from "@/features/orders/types";
import { SAMPLE_LABEL, SAMPLE_TONE, sampleTests } from "@/features/samples/types";
import type { Sample } from "@/features/samples/types";
import { tallySpecimens } from "./registration-status";
import type { OrderSamples } from "./use-order-samples";

import type { ReactNode } from "react";

/**
 * The specimens of a placed order — Phase UI-13.3, formerly step ④.
 *
 * **It writes nothing** (acceptance 5). Specimens are planned by the server
 * inside the transaction that wrote the order and are never created by hand
 * (docs/PHASES.md §16), so there is nothing here to submit and no field to
 * offer. It shows specimen type and container and stops there: collection
 * *instructions* do not exist in the schema, and a section that implied they
 * did would be inventing a field (B-6, D-4).
 *
 * ## Planned, then actual
 *
 * This is the **actual** half of the review's specimen section: the records
 * the laboratory now holds, with their barcodes and their statuses. The
 * planned half — what a selection *will* need, before any order exists — is
 * `SpecimenRequirements`, and the two are deliberately different components
 * rather than one that guesses. Before an order there is no barcode and no
 * collection status, and nothing here invents either.
 *
 * ## Two sources, because two roles open it
 *
 * - With `sample:read`, the **real tubes** — barcodes and all — read by
 *   `useOrderSamples` and handed in, because the completion summary needs
 *   the same answer and one answer means one request.
 * - Without it, `samples` is null and the plan is **derived** from the
 *   catalogue: one specimen per distinct `(sample_type_id, container_id)`,
 *   which is `SamplesService.planForOrder`'s own rule, reusing
 *   `planSpecimens` rather than a second copy of it.
 *
 * The default Receptionist role holds `masterdata:read` and **not**
 * `sample:read` (§S.5.1), which is why the derived path exists at all — and
 * the screen says which of the two it is showing, because a barcode and an
 * expectation are different things to tell a patient.
 *
 * ## It is laid out as the rest of the product lays tubes out
 *
 * It follows the shape `/orders/[orderId]`'s own Samples section established
 * for exactly this data: a titled panel whose action is the label sheet, the
 * barcode as the row's identifier with specimen type and container beneath
 * it, and the tube's **status** where every other screen in the product puts
 * it. Three things were missing before that, rather than merely untidy:
 *
 * - **Status.** `SAMPLE_TONE` and `SAMPLE_LABEL` exist and every other
 *   surface showing a tube uses them, so the section could not answer "has
 *   this been drawn yet" — the question somebody re-opening a registration
 *   is asking.
 * - **The count, in words, before the list.** "2 specimens, neither drawn
 *   yet" is what gets said to the patient. Counting `<li>` elements is not.
 * - **Lineage.** A tube that exists because an earlier one was rejected says
 *   so, as it does on `/samples` and on the order — never hidden to tidy a
 *   row.
 */
export function OrderSpecimens({
  order,
  samples,
}: {
  order: Order;
  /** The specimen records, or null for a caller who cannot read them. */
  samples: OrderSamples | null;
}) {
  return samples === null ? (
    <DerivedPlan order={order} />
  ) : (
    <PlannedSpecimens order={order} read={samples} />
  );
}

/** "1 specimen" / "3 specimens" — the figure a patient is told. */
function countLabel(count: number): string {
  return count === 1 ? "1 specimen" : `${String(count)} specimens`;
}

/**
 * Where the tubes stand, as the three figures somebody acts on.
 *
 * Total, waiting, drawn — in that order, because the middle one is the work.
 * A figure nobody is in is left out rather than shown as zero, except the
 * total, which is the sentence's subject.
 */
function Tally({ samples }: { samples: readonly Sample[] }) {
  const tally = tallySpecimens(samples);

  return (
    <div className="flex flex-wrap items-center gap-x-lg gap-y-xs">
      <span className="text-small font-semibold text-ink">{countLabel(tally.total)}</span>

      {/* Dot badges rather than pills: this is a tally beside a count, and a
          row of filled pills would compete with the real badge on each row
          (docs/DESIGN.md §6). */}
      {tally.awaiting > 0 ? (
        <StatusBadge tone={SAMPLE_TONE.PENDING} variant="dot">
          {`${String(tally.awaiting)} awaiting collection`}
        </StatusBadge>
      ) : null}

      {tally.drawn > 0 ? (
        <StatusBadge tone={SAMPLE_TONE.COLLECTED} variant="dot">
          {`${String(tally.drawn)} collected`}
        </StatusBadge>
      ) : null}

      {tally.rejected > 0 ? (
        <StatusBadge tone={SAMPLE_TONE.REJECTED} variant="dot">
          {`${String(tally.rejected)} rejected`}
        </StatusBadge>
      ) : null}
    </div>
  );
}

/**
 * The titled panel both sources render into, so the two roles see the same
 * screen rather than two different ones.
 *
 * `summary` sits in a band above the rows: it is the sentence somebody reads
 * out, and a count discovered by looking down a list is not one.
 */
function TubePanel({
  title,
  summary,
  action,
  children,
}: {
  title: string;
  summary: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <SurfacePanel titleId="specimens-heading" title={title} action={action}>
      <div className="border-b border-border bg-surface-subtle px-xl py-sm">{summary}</div>
      <ul className="flex flex-col">{children}</ul>
    </SurfacePanel>
  );
}

/**
 * The rows' shape while they are in flight.
 *
 * A skeleton rather than a bare "Reading the specimens…": docs/DESIGN.md §47
 * asks for one, and `SkeletonRegion` announces the wait to somebody who
 * cannot see it — which a `<p>` does not.
 */
function TubesLoading({ label }: { label: string }) {
  return (
    <SkeletonRegion
      label={label}
      className="overflow-hidden rounded-xl border border-border bg-surface"
    >
      <div className="border-b border-border bg-surface-subtle px-xl py-sm">
        <Skeleton className="h-3 w-[180px]" />
      </div>
      {Array.from({ length: 2 }, (_, index) => (
        <div
          key={index}
          className="flex items-center justify-between gap-md border-b border-border px-xl py-md last:border-b-0"
        >
          <div className="flex flex-col gap-xs">
            <Skeleton className="h-4 w-[120px]" />
            <Skeleton className="h-3 w-[200px]" />
          </div>
          <Skeleton className="h-5 w-[110px]" />
        </div>
      ))}
    </SkeletonRegion>
  );
}

/**
 * The moment this tube's current status happened, or null where it has not
 * happened to it yet.
 *
 * Matched to the status rather than "the most recent timestamp present": a
 * rejected tube that was collected first has both, and the one worth showing
 * beside the badge is the one the badge is about.
 */
function stamp(sample: Sample): string | null {
  if (sample.status === "REJECTED") return sample.rejectedAt;
  if (sample.status === "RECEIVED") return sample.receivedAt;
  if (sample.status === "COLLECTED") return sample.collectedAt;
  return null;
}

/** The tubes the server actually planned. */
function PlannedSpecimens({ order, read }: { order: Order; read: OrderSamples }) {
  const { samples, failed } = read;

  if (failed) {
    return (
      <Alert tone="error" title="The specimens could not be read">
        The order is placed and its specimens exist. Open the order to see them.
      </Alert>
    );
  }

  if (samples === null) return <TubesLoading label="Reading the specimens" />;

  if (samples.length === 0) {
    return (
      <Surface level="outline" className="px-xxl py-huge">
        {/* Said as the fact it is, rather than as a diagnosis. An order
            reaches zero tubes when every test on it is declared
            specimen-free — but an order placed before `requires_specimen`
            existed could also have been planned no tubes by the silent skip
            that column replaced, and this path cannot tell the two apart. It
            is reading the sample records, not the catalogue. Claiming "a
            configuration choice" asserted the one of the two it does not
            know. */}
        <EmptyState
          icon={<TestTubes aria-hidden="true" className="size-5" />}
          title="No specimen was planned for this order."
          description="Nothing is waiting to be drawn. If a test on it should have needed one, check its specimen configuration under Master data → Tests."
        />
      </Surface>
    );
  }

  return (
    <TubePanel
      title="Specimens"
      action={
        /* The section's own primary action, in the panel head rather than
           orphaned under the list: an order has just been placed and its
           tubes need labelling before the patient sits down. */
        <Link href={`/samples/labels?orderId=${order.id}`}>
          <Button
            type="button"
            size="sm"
            icon={<Printer aria-hidden="true" className="size-4" />}
            variant="secondary"
          >
            Print the labels
          </Button>
        </Link>
      }
      summary={
        <div className="flex flex-col gap-xs">
          <Tally samples={samples} />
          {/* The boundary of this section, stated where the tubes are rather
              than as a footnote: nothing here draws anything, and the screen
              that does is named. */}
          <span className="text-caption text-ink-muted">
            Specimens are collected from the Sample Collection screen.
          </span>
        </div>
      }
    >
      {samples.map((sample) => {
        const tests = sampleTests(sample);
        const moment = stamp(sample);

        return (
          <li
            key={sample.id}
            className="flex flex-wrap items-start justify-between gap-md border-b border-border px-xl py-md last:border-b-0"
          >
            <div className="flex min-w-0 flex-col gap-xs">
              {/* The barcode is the link, because it is what is written on
                  the tube — the same choice `/orders/[orderId]` makes. It is
                  the server's `samples.barcode`; nothing here mints one. */}
              <Link
                href={`/samples/${sample.id}`}
                className="font-mono text-body text-primary hover:underline"
              >
                {sample.barcode}
              </Link>

              {/* Type and container labelled rather than run together: at a
                  counter these are read out as two separate things, and a
                  container is what the phlebotomist reaches for. */}
              <span className="text-caption text-ink-secondary">
                {`Type: ${sample.sampleType?.name ?? "—"}`}
                {" · "}
                {`Container: ${sample.container?.name ?? "—"}`}
                {/* Lineage is never hidden to tidy a row: this tube exists
                    because an earlier one was rejected. */}
                {sample.replacesSampleId ? " · recollection" : ""}
              </span>

              {/* Which tests ride on this tube — the question a patient
                  actually asks, and what `GET /orders/:id/samples` carries
                  that the list endpoint does not. */}
              {tests.length > 0 ? (
                <span className="text-caption text-ink-secondary">{`Tests: ${tests.join(", ")}`}</span>
              ) : null}
            </div>

            <div className="flex shrink-0 flex-col items-end gap-xs">
              <StatusBadge tone={SAMPLE_TONE[sample.status]} size="sm">
                {SAMPLE_LABEL[sample.status]}
              </StatusBadge>
              {moment === null ? null : (
                <span className="text-caption text-ink-muted" data-numeric>
                  {formatDateTime(moment)}
                </span>
              )}
            </div>
          </li>
        );
      })}
    </TubePanel>
  );
}

/**
 * The plan, derived from the catalogue for a caller who cannot read the
 * specimen records.
 *
 * One `GET /tests/:id` per distinct test on the order — the fields are not
 * on `GET /orders/:id`'s lines, and the catalogue list endpoint cannot be
 * asked for a set of ids. A registration is a handful of tests, so this is
 * a handful of small requests.
 */
function DerivedPlan({ order }: { order: Order }) {
  const sampleTypes = useCatalogueOptions("sample-types");
  const containers = useCatalogueOptions("containers");

  const testIds = useMemo(
    () => [...new Set(order.items.flatMap((item) => (item.testId ? [item.testId] : [])))],
    [order.items],
  );

  const key = testIds.join(",");

  /**
   * Keyed by the tests it answers, so an order changing under the section
   * cannot leave the previous order's tubes on screen — and so an empty
   * order needs no write at all.
   */
  const [answer, setAnswer] = useState<{ key: string; tests: OrderableTest[] | null } | null>(null);

  useEffect(() => {
    if (key === "") return;

    const controller = new AbortController();

    Promise.all(
      key
        .split(",")
        .map((id) => apiData<OrderableTest>(`/api/v1/tests/${id}`, { signal: controller.signal })),
    )
      .then((loaded) => {
        if (!controller.signal.aborted) setAnswer({ key, tests: loaded });
      })
      .catch(() => {
        if (!controller.signal.aborted) setAnswer({ key, tests: null });
      });

    return () => controller.abort();
  }, [key]);

  const current = answer?.key === key ? answer : null;
  /** `null` while the catalogue reads are in flight. */
  const tests = key === "" ? [] : (current?.tests ?? null);
  const failed = current !== null && current.tests === null;

  const label = useMemo(() => {
    const byId = new Map(
      [...sampleTypes, ...containers].map((option) => [option.value, option.label]),
    );
    return (id: string | null) => (id === null ? null : (byId.get(id) ?? null));
  }, [sampleTypes, containers]);

  if (failed) {
    return (
      <Alert tone="error" title="The specimen plan could not be worked out">
        The order is placed and the laboratory will draw what it needs. Nothing is lost.
      </Alert>
    );
  }

  if (tests === null) return <TubesLoading label="Working out the specimens" />;

  const plan = planSpecimens(tests);

  return (
    <div className="flex flex-col gap-lg">
      {/* Said plainly: this is what the order asks for, not the record of
          what was drawn. A barcode is not shown because this role cannot
          read one. */}
      <Alert tone="info" title="What this order needs, from the test catalogue">
        Your role cannot open the specimen records, so these are the tubes the order asks for rather
        than the ones the laboratory has registered.
      </Alert>

      {/* A test that needs a tube and names no type cannot be ordered — the
          server refuses it. In the **business-status** palette and not the
          feedback one, through the component that owns that palette: the
          catalogue is in a state that cannot be ordered against, which is a
          fact about configuration rather than a fault in what the
          receptionist just did (docs/DESIGN.md §6). */}
      {plan.unconfigured.length > 0 ? (
        <Statement
          tone="rejected"
          title={
            plan.unconfigured.length === 1
              ? "1 test cannot be ordered yet"
              : `${String(plan.unconfigured.length)} tests cannot be ordered yet`
          }
        >
          No specimen type is configured for {plan.unconfigured.join(", ")}. Somebody with
          master-data access has to set one under Master data → Tests, or mark the test as needing
          no specimen.
        </Statement>
      ) : null}

      {plan.specimens.length === 0 && plan.unconfigured.length === 0 ? (
        <Surface level="outline" className="px-xxl py-huge">
          <EmptyState
            icon={<TestTubes aria-hidden="true" className="size-5" />}
            title="This order needs no specimen."
            description="Every test on it is configured as needing none."
          />
        </Surface>
      ) : plan.specimens.length === 0 ? null : (
        <TubePanel
          title="Specimens this order needs"
          summary={
            <div className="flex flex-wrap items-center gap-x-lg gap-y-xs">
              <span className="text-small font-semibold text-ink">
                {countLabel(plan.specimens.length)}
              </span>
              {/* No status beside the count, deliberately: this path reads
                  the catalogue, so it knows what the order asks for and
                  nothing about what has happened to any tube. */}
              <span className="text-caption text-ink-muted">
                Tests sharing a specimen type share one tube.
              </span>
            </div>
          }
        >
          {plan.specimens.map((specimen) => (
            <li
              key={specimenKey(specimen)}
              className="flex flex-wrap items-start justify-between gap-md border-b border-border px-xl py-md last:border-b-0"
            >
              <div className="flex min-w-0 flex-col gap-xs">
                <span className="text-body text-ink">
                  {label(specimen.sampleTypeId) ?? "Specimen type not listed"}
                </span>
                <span className="text-caption text-ink-muted">
                  {label(specimen.containerId) ?? "no container named"}
                </span>
                {/* Which tests share this tube, named rather than counted. */}
                <span className="text-caption text-ink-secondary">
                  {specimen.tests.length === 1
                    ? `Tests: ${String(specimen.tests[0])}`
                    : `Tests (${String(specimen.tests.length)}, sharing this tube): ${specimen.tests.join(", ")}`}
                </span>
              </div>
            </li>
          ))}
        </TubePanel>
      )}

      {plan.noSpecimen.length > 0 ? (
        <p className="text-caption text-ink-muted">
          No specimen needed: {plan.noSpecimen.join(", ")}
        </p>
      ) : null}
    </div>
  );
}
