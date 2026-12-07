"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Printer, TestTubes } from "lucide-react";

import { apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/data-table";
import { Surface } from "@/components/ui/surface";
import { useCatalogueOptions } from "@/features/master-data/use-catalogue-options";
import { planSpecimens, specimenKey } from "@/features/orders/specimen-plan";
import type { OrderableTest } from "@/features/orders/types";
import type { Order } from "@/features/orders/types";
import { sampleTests } from "@/features/samples/types";
import type { Sample } from "@/features/samples/types";

/**
 * Step ④ — which specimens this order needs.
 *
 * **It writes nothing** (acceptance 5). Specimens are planned by the server
 * inside the transaction that wrote the order and are never created by hand
 * (docs/PHASES.md §16), so there is nothing here to submit and no field to
 * offer. It shows specimen type and container and stops there: collection
 * *instructions* do not exist in the schema, and a step that implied they
 * did would be inventing a field (B-6, D-4).
 *
 * ## Two sources, because two roles open it
 *
 * - With `sample:read`, the **real tubes** — barcodes and all — from
 *   `GET /orders/:id/samples`, which is also where a label sheet comes from.
 * - Without it, the plan **derived** from the catalogue: one specimen per
 *   distinct `tests.sample_type_id`, which is `SamplesService.planForOrder`'s
 *   own rule, reusing UI-15's `planSpecimens` rather than a second copy of
 *   it.
 *
 * The default Receptionist role holds `masterdata:read` and **not**
 * `sample:read` (§S.5.1), which is why the derived path exists at all — and
 * the screen says which of the two it is showing, because a barcode and an
 * expectation are different things to tell a patient.
 */
export function SpecimenStep({ order }: { order: Order }) {
  const { can } = useAuth();
  const canReadSamples = can("sample:read");

  return canReadSamples ? <PlannedSpecimens order={order} /> : <DerivedPlan order={order} />;
}

/** The tubes the server actually planned. */
function PlannedSpecimens({ order }: { order: Order }) {
  const [samples, setSamples] = useState<Sample[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    apiData<Sample[]>(`/api/v1/orders/${order.id}/samples`, { signal: controller.signal })
      .then((loaded) => {
        if (!controller.signal.aborted) setSamples(loaded);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });

    return () => controller.abort();
  }, [order.id]);

  if (failed) {
    return (
      <Alert tone="error" title="The specimens could not be read">
        The order is placed and its specimens exist. Open the order to see them.
      </Alert>
    );
  }

  if (samples === null) {
    return <p className="text-body text-ink-secondary">Reading the specimens…</p>;
  }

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
    <div className="flex flex-col gap-lg">
      <Surface level="outline" as="ul" className="flex flex-col">
        {samples.map((sample) => (
          <li key={sample.id} className="border-b border-border px-lg py-md last:border-b-0">
            <div className="flex flex-wrap items-baseline justify-between gap-md">
              <Link
                href={`/samples/${sample.id}`}
                className="font-mono text-small text-primary hover:underline"
              >
                {sample.barcode}
              </Link>
              <span className="text-body text-ink">
                {sample.sampleType?.name ?? "Specimen"}
                {sample.container ? ` · ${sample.container.name}` : ""}
              </span>
            </div>
            <p className="mt-xs text-caption text-ink-muted">
              {sampleTests(sample).join(", ") || "Tests load on the collection screen"}
            </p>
          </li>
        ))}
      </Surface>

      <div className="flex flex-wrap items-center gap-md">
        <Link href={`/samples/labels?orderId=${order.id}`}>
          <Button
            type="button"
            icon={<Printer aria-hidden="true" className="size-4" />}
            variant="secondary"
          >
            Print the labels
          </Button>
        </Link>
        <p className="text-caption text-ink-muted">
          The tubes are drawn on the collection screen, not here.
        </p>
      </div>
    </div>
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
   * Keyed by the tests it answers, so an order changing under the step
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

  if (tests === null) {
    return <p className="text-body text-ink-secondary">Working out the specimens…</p>;
  }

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

      {/* Said before the order is placed, because the server refuses it:
          a test that needs a tube and names no type cannot be ordered. */}
      {plan.unconfigured.length > 0 ? (
        <div
          role="status"
          className="rounded-md bg-status-rejected-bg px-md py-sm text-small text-ink"
        >
          <p className="font-semibold text-status-rejected-fg">
            <span aria-hidden="true">! </span>
            {plan.unconfigured.length === 1
              ? "1 test cannot be ordered yet"
              : `${String(plan.unconfigured.length)} tests cannot be ordered yet`}
          </p>
          <p className="mt-xs">
            No specimen type is configured for {plan.unconfigured.join(", ")}. Somebody with
            master-data access has to set one under Master data → Tests, or mark the test as needing
            no specimen.
          </p>
        </div>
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
        <Surface level="outline" as="ul" className="flex flex-col">
          {plan.specimens.map((specimen) => (
            <li
              key={specimenKey(specimen)}
              className="border-b border-border px-lg py-md last:border-b-0"
            >
              <p className="text-body text-ink">
                {label(specimen.sampleTypeId) ?? "Specimen type not listed"}
                <span className="text-ink-secondary">
                  {" · "}
                  {label(specimen.containerId) ?? "no container named"}
                </span>
              </p>
              {/* Which tests share this tube, named rather than counted. */}
              <p className="mt-xs text-caption text-ink-muted">
                {specimen.tests.length === 1
                  ? specimen.tests[0]
                  : `Shared by ${String(specimen.tests.length)}: ${specimen.tests.join(", ")}`}
              </p>
            </li>
          ))}
        </Surface>
      )}

      {plan.noSpecimen.length > 0 ? (
        <p className="text-caption text-ink-muted">
          No specimen needed: {plan.noSpecimen.join(", ")}
        </p>
      ) : null}
    </div>
  );
}
