"use client";

import { use, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { ApiError, apiData, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { resultHref } from "@/features/results/types";
import { ReportPreviewButton } from "@/features/report-identity/report-preview-button";
import { OrderReportButton } from "@/features/reports/order-report-button";
import { formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DescriptionList, Fact } from "@/components/ui/description-list";
import { MoneySummary } from "@/components/ui/money-summary";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { StatusBadge } from "@/components/status-badge";
import { patientName } from "@/features/patients/types";
import {
  ORDER_LABEL,
  ORDER_TONE,
  PRIORITY_LABEL,
  isPackageCharge,
  itemLabel,
  orderItemStatusLabel,
} from "@/features/orders/types";
import type { Order, OrderItem } from "@/features/orders/types";
import { INVOICE_LABEL, INVOICE_TONE } from "@/features/billing/types";
import type { Invoice } from "@/features/billing/types";
import { SAMPLE_LABEL, SAMPLE_TONE } from "@/features/samples/types";
import { specimenSituation } from "@/features/samples/lineage";
import { SpecimenNote } from "@/features/samples/specimen-note";
import type { SpecimenSituation } from "@/features/samples/lineage";
import type { Sample } from "@/features/samples/types";

/**
 * One order, with what was charged for it.
 *
 * The lines are shown as the order was placed: each package as a block, with
 * its charge at the head and the tests it paid for beneath at zero. That
 * shape is the price snapshot made visible — the tests listed are the ones
 * the package contained *on the day*, and they stay that way however the
 * package is edited afterwards (docs/PHASES.md §14).
 *
 * Money is only ever displayed here, never recomputed: the figures come from
 * the server, which totals them in NUMERIC (docs/DATABASE.md §2).
 *
 * Billing is the next step from here, so the header carries whichever of the
 * two states the order is in: a link to the invoice it has, or the action
 * that raises one. Once raised, the order is frozen — its money is the
 * invoice's subtotal, and the server refuses changes to it until that
 * invoice is cancelled (docs/PHASES.md §15).
 */
export default function OrderDetailPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = use(params);
  const { can } = useAuth();

  const router = useRouter();
  const [order, setOrder] = useState<Order | null>(null);
  /** The order's live invoice, if it has one. */
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  /** The specimens this order needs, planned when it was placed. */
  const [samples, setSamples] = useState<Sample[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  /** Bumped to refetch after a mutation. */
  const [refreshToken, setRefreshToken] = useState(0);

  const reload = useCallback(() => setRefreshToken((token) => token + 1), []);

  const canBill = can("billing:read");
  const canSeeSamples = can("sample:read");

  /**
   * The order's specimens.
   *
   * Fetched separately from the order because the permission is the
   * sample's, not the order's, and `@RequirePermissions` is AND-ed — asking
   * for both on one route would hide an order from anyone who may read
   * orders but not samples. A failure here is swallowed for the same
   * reason: it must not put an error banner over the order itself.
   */
  useEffect(() => {
    if (!canSeeSamples) return;

    const controller = new AbortController();

    apiData<Sample[]>(`/api/v1/orders/${orderId}/samples`, { signal: controller.signal })
      .then((loaded) => {
        if (!controller.signal.aborted) setSamples(loaded);
      })
      .catch(() => {
        if (!controller.signal.aborted) setSamples([]);
      });

    return () => controller.abort();
  }, [orderId, refreshToken, canSeeSamples]);

  useEffect(() => {
    const controller = new AbortController();

    apiData<Order>(`/api/v1/orders/${orderId}`, { signal: controller.signal })
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setOrder(loaded);
        setError(null);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          caught instanceof ApiError && caught.status === 404
            ? "That order does not exist in this laboratory."
            : "Could not load this order.",
        );
        setLoading(false);
      });

    return () => controller.abort();
  }, [orderId, refreshToken]);

  /**
   * Whether this order has already been billed.
   *
   * `status: "ALL"` minus the cancelled ones: a withdrawn invoice does not
   * hold the order, and the server will happily issue another — so showing
   * one here would offer a dead link instead of the action that is actually
   * available.
   *
   * Failure is silent. Billing is a separate grant and a separate concern;
   * an error banner over an order because its invoice could not be looked up
   * would be noise.
   */
  useEffect(() => {
    if (!canBill) return;
    const controller = new AbortController();

    apiRequest<Invoice[]>("/api/v1/invoices", {
      query: { orderId, status: "ALL", pageSize: 5 },
      signal: controller.signal,
    })
      .then((result) => {
        if (controller.signal.aborted) return;
        setInvoice(result.data.find((row) => row.status !== "CANCELLED") ?? null);
      })
      .catch(() => {
        if (!controller.signal.aborted) setInvoice(null);
      });

    return () => controller.abort();
  }, [orderId, canBill, refreshToken]);

  if (loading) return <DetailSkeleton label="Loading the order" />;

  if (error || !order) {
    return (
      <div className="flex flex-col gap-lg">
        <Alert tone="error" title="Order not available">
          {error ?? "Could not load this order."}
        </Alert>
        <Link href="/orders" className="text-body text-primary hover:underline">
          Back to orders
        </Link>
      </div>
    );
  }

  const open = order.status === "CONFIRMED" || order.status === "IN_PROGRESS";

  async function act(path: string, body?: unknown, method = "POST") {
    setBusy(true);
    setError(null);
    try {
      await apiData(path, { method, body });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "That did not work. Try again.");
    } finally {
      setBusy(false);
      // Refetch either way: on failure this shows the state the server
      // actually holds rather than leaving an optimistic row on screen.
      reload();
    }
  }

  /**
   * Raise the invoice, then go to it.
   *
   * No amount is sent: the invoice takes its subtotal and the order's line
   * discounts from the order itself, in SQL (docs/PHASES.md §15). A counter
   * discount or tax is entered on the invoice screen, not here.
   */
  async function bill() {
    setBusy(true);
    setError(null);
    try {
      const raised = await apiData<Invoice>("/api/v1/invoices", {
        method: "POST",
        body: { orderId: order?.id },
      });
      router.push(`/billing/${raised.id}`);
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "Could not raise an invoice. Try again.",
      );
      setBusy(false);
      reload();
    }
  }

  /**
   * Package charges first, then the tests each one paid for, then standalone
   * tests — the grouping the API already orders rows into.
   */
  /**
   * Whether a line's specimen is what is standing between it and a result —
   * §R.2 A-4.
   *
   * Derived from the specimens already fetched above, not a second request:
   * `GET /orders/:id/samples` carries each tube's `sample_items`, which is
   * the explicit link from a specimen to the ordered test riding on it.
   *
   * Says nothing at all without `sample:read`, because then `samples` is an
   * empty array rather than a known-empty one — and a line that claimed
   * nothing was wrong because the reader may not see tubes would be the
   * dishonest version of this.
   */
  const situationFor = (item: OrderItem): SpecimenSituation =>
    canSeeSamples ? specimenSituation(samples, item.id) : null;

  const charges = order.items.filter(isPackageCharge);
  const standalone = order.items.filter((item) => item.testId !== null && item.packageId === null);
  const containedBy = (packageId: string) =>
    order.items.filter((item) => item.packageId === packageId && item.testId !== null);

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        crumbs={[{ label: "Orders", href: "/orders" }, { label: order.orderNumber }]}
        title={order.orderNumber}
        status={
          <span className="flex flex-wrap items-center gap-sm">
            <StatusBadge tone={ORDER_TONE[order.status]}>{ORDER_LABEL[order.status]}</StatusBadge>
            {order.priority === "ROUTINE" ? null : (
              <StatusBadge tone="verification">{PRIORITY_LABEL[order.priority]}</StatusBadge>
            )}
          </span>
        }
        meta={
          <>
            {order.patient ? (
              <Link href={`/patients/${order.patient.id}`} className="text-primary hover:underline">
                {patientName(order.patient)}
              </Link>
            ) : null}
            {order.patient?.patientCode ? (
              <span className="font-mono">{order.patient.patientCode}</span>
            ) : null}
            {order.branch?.name ? <span>{order.branch.name}</span> : null}
            <span data-numeric>{formatDateTime(order.createdAt)}</span>
          </>
        }
        action={
          <div className="flex flex-wrap items-center gap-sm">
            {open && can("order:update") && order.status === "CONFIRMED" ? (
              <Button
                type="button"
                loading={busy}
                onClick={() =>
                  void act(`/api/v1/orders/${order.id}/status`, { status: "IN_PROGRESS" }, "PUT")
                }
              >
                Start work
              </Button>
            ) : null}
            {open && can("order:cancel") ? (
              <Button
                type="button"
                variant="destructive"
                disabled={busy}
                onClick={() => void act(`/api/v1/orders/${order.id}/cancel`)}
              >
                Cancel order
              </Button>
            ) : null}
            {/* The preview is Phase 12.1's — what a report *would* say, stored
                nowhere. The report itself is 12.2's, and they are separate
                affordances because one is a working look and the other is a
                numbered document. */}
            {can("report:read") ? <ReportPreviewButton orderId={order.id} /> : null}
            <OrderReportButton orderId={order.id} />
            {invoice ? (
              <Link href={`/billing/${invoice.id}`}>
                <Button type="button">Invoice {invoice.invoiceNumber}</Button>
              </Link>
            ) : order.status !== "CANCELLED" && can("billing:create") ? (
              <Button
                type="button"
                variant="primary"
                loading={busy}
                loadingLabel="Raising invoice…"
                onClick={() => void bill()}
              >
                Create invoice
              </Button>
            ) : null}
          </div>
        }
      />

      {error ? <Alert tone="error">{error}</Alert> : null}

      {invoice ? (
        // Says why, rather than leaving the missing actions unexplained
        // (docs/DESIGN.md §47).
        <Alert tone="info" title="This order is billed and frozen">
          Billed on{" "}
          <Link href={`/billing/${invoice.id}`} className="text-primary hover:underline">
            {invoice.invoiceNumber}
          </Link>{" "}
          <StatusBadge tone={INVOICE_TONE[invoice.status]} size="sm">
            {INVOICE_LABEL[invoice.status]}
          </StatusBadge>
          . Its money can no longer be changed — cancel the invoice first if it needs amending.
        </Alert>
      ) : null}

      {/* The money sits in a rail beside the lines on a wide screen and
          above them on a narrow one, so the total is never below the fold
          (docs/UI_IMPLEMENTATION_PLAN.md §H). */}
      <div className="grid gap-xl wide:grid-cols-[minmax(0,1fr)_320px] wide:items-start">
        <section aria-labelledby="lines-heading" className="flex flex-col gap-md">
          <h2 id="lines-heading" className="text-section-title text-ink">
            What was ordered
          </h2>

          <div className="overflow-x-auto rounded-xl border border-border bg-surface">
            <table className="w-full border-collapse text-body">
              <caption className="sr-only-label">Lines on order {order.orderNumber}</caption>
              <thead>
                <tr className="border-b border-border bg-surface-subtle text-left">
                  <th
                    scope="col"
                    className="px-lg py-md text-caption font-semibold text-ink-secondary"
                  >
                    Item
                  </th>
                  <th
                    scope="col"
                    className="px-lg py-md text-caption font-semibold text-ink-secondary"
                  >
                    Status
                  </th>
                  <th
                    scope="col"
                    className="px-lg py-md text-right text-caption font-semibold text-ink-secondary"
                  >
                    Price
                  </th>
                  <th
                    scope="col"
                    className="px-lg py-md text-right text-caption font-semibold text-ink-secondary"
                  >
                    Discount
                  </th>
                  <th
                    scope="col"
                    className="px-lg py-md text-right text-caption font-semibold text-ink-secondary"
                  >
                    Net
                  </th>
                </tr>
              </thead>
              <tbody>
                {charges.map((charge) => (
                  <PackageBlock
                    key={charge.id}
                    charge={charge}
                    contained={containedBy(charge.packageId ?? "")}
                    situationFor={situationFor}
                  />
                ))}
                {standalone.map((item) => (
                  <LineRow key={item.id} item={item} situation={situationFor(item)} />
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Every figure is a decimal string the server derived in NUMERIC.
            Nothing here adds, subtracts or parses one (AGENTS.md, Money). */}
        <div className="wide:sticky wide:top-0">
          <MoneySummary
            caption={`Totals for order ${order.orderNumber}`}
            rows={[
              { label: "Subtotal", value: formatMoney(order.totalAmount) },
              { label: "Discount", value: formatMoney(order.discountAmount), negative: true },
              { label: "Total", value: formatMoney(order.netAmount), emphasis: true },
            ]}
          />
        </div>
      </div>

      {canSeeSamples && samples.length > 0 ? (
        <section aria-labelledby="samples-heading" className="flex flex-col gap-md">
          <div className="flex flex-wrap items-center justify-between gap-md">
            <h2 id="samples-heading" className="text-section-title text-ink">
              Samples
            </h2>
            {/* The common case: an order has just been placed and its tubes
                need labelling before the patient sits down. */}
            <Link href={`/samples/labels?orderId=${order.id}`}>
              <Button type="button">Print labels</Button>
            </Link>
          </div>
          {/* Planned when the order was placed, one per specimen type the
              tests need (docs/PHASES.md §16). The barcode is the link:
              it is what is written on the tube. */}
          <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface">
            {samples.map((sample) => (
              <li
                key={sample.id}
                className="flex flex-wrap items-center justify-between gap-md px-xxl py-lg"
              >
                <span className="flex flex-col gap-xs">
                  <Link
                    href={`/samples/${sample.id}`}
                    className="font-mono text-body text-primary hover:underline"
                  >
                    {sample.barcode}
                  </Link>
                  <span className="text-caption text-ink-muted">
                    {sample.sampleType?.name ?? "Specimen"}
                    {sample.container ? ` · ${sample.container.name}` : ""}
                    {sample.replacesSampleId ? " · recollection" : ""}
                  </span>
                </span>
                <StatusBadge tone={SAMPLE_TONE[sample.status]}>
                  {SAMPLE_LABEL[sample.status]}
                </StatusBadge>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="context-heading" className="flex flex-col gap-md">
        <h2 id="context-heading" className="text-section-title text-ink">
          Where this came from
        </h2>
        <Surface level="outline" padding="lg">
          <DescriptionList columns={4}>
            <Fact label="Patient">
              {order.patient ? (
                <Link
                  href={`/patients/${order.patient.id}`}
                  className="text-primary hover:underline"
                >
                  {patientName(order.patient)}
                </Link>
              ) : null}
            </Fact>
            <Fact label="Visit" mono>
              {order.visit?.visitNumber}
            </Fact>
            <Fact label="Branch">{order.branch?.name}</Fact>
            <Fact label="Invoice" mono>
              {invoice ? (
                <Link href={`/billing/${invoice.id}`} className="text-primary hover:underline">
                  {invoice.invoiceNumber}
                </Link>
              ) : null}
            </Fact>
          </DescriptionList>
        </Surface>
      </section>
    </div>
  );
}

/** A package's charge, followed by the tests it paid for. */
function PackageBlock({
  charge,
  contained,
  situationFor,
}: {
  charge: OrderItem;
  contained: OrderItem[];
  situationFor: (item: OrderItem) => SpecimenSituation;
}) {
  return (
    <>
      <LineRow item={charge} situation={situationFor(charge)} />
      {contained.map((item) => (
        <tr key={item.id} className="border-b border-border last:border-b-0">
          <td className="py-sm pr-lg pl-xxl align-middle">
            <span className="text-small text-ink-secondary">{itemLabel(item)}</span>
            <ResultsLink item={item} />
            <SpecimenNote situation={situationFor(item)} />
          </td>
          <td className="px-lg py-sm align-middle">
            <ItemStatus item={item} />
          </td>
          <td colSpan={3} className="px-lg py-sm text-right align-middle">
            <span className="text-caption text-ink-muted">included</span>
          </td>
        </tr>
      ))}
    </>
  );
}

function LineRow({ item, situation }: { item: OrderItem; situation: SpecimenSituation }) {
  return (
    <tr className="border-b border-border last:border-b-0">
      <td className="px-lg py-md align-middle">
        <span className="text-ink">{itemLabel(item)}</span>
        {isPackageCharge(item) ? (
          <span className="ml-sm text-caption text-ink-muted">package</span>
        ) : null}
        <ResultsLink item={item} />
        <SpecimenNote situation={situation} />
      </td>
      <td className="px-lg py-md align-middle">
        <ItemStatus item={item} />
      </td>
      <td className="px-lg py-md text-right align-middle" data-numeric>
        {formatMoney(item.price)}
      </td>
      <td className="px-lg py-md text-right align-middle" data-numeric>
        {formatMoney(item.discount)}
      </td>
      <td className="px-lg py-md text-right align-middle text-ink" data-numeric>
        {formatMoney(item.netAmount)}
      </td>
    </tr>
  );
}

/**
 * The way in to result entry for one ordered test (Phase 11.2).
 *
 * On the line rather than in a column of its own: the five columns here are
 * the money, and a sixth would push them sideways on the screen a
 * receptionist uses to check a bill. A package's charge row has no results
 * — the tests it paid for carry them, and they have their own rows.
 */
function ResultsLink({ item }: { item: OrderItem }) {
  const { can } = useAuth();

  if (item.testId === null || item.status === "CANCELLED" || !can("result:read")) return null;

  return (
    <Link
      href={resultHref(item.id, item.test?.resultType)}
      className="ml-md text-caption text-primary hover:underline"
    >
      Results
    </Link>
  );
}

/**
 * Where one ordered test stands.
 *
 * The treatment is unchanged — a cancelled line keeps its badge and the rest
 * stay quiet, because a column of badges beside the money would compete with
 * the order's own status in the header. What changed is the words: this
 * rendered `item.status.toLowerCase()`, so a line in progress read
 * `in_progress` (PRA-016).
 */
function ItemStatus({ item }: { item: OrderItem }) {
  const label = orderItemStatusLabel(item.status);

  if (item.status === "CANCELLED") {
    return <StatusBadge tone="cancelled">{label}</StatusBadge>;
  }
  return <span className="text-caption text-ink-muted">{label}</span>;
}
