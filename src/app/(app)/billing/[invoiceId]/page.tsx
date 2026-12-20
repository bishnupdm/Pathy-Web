"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

import { ApiError, apiData, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatDateTime } from "@/lib/format";
import { formatMoney, sumMoney } from "@/lib/money";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DescriptionList, Fact } from "@/components/ui/description-list";
import { MoneySummary } from "@/components/ui/money-summary";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { Surface, SurfacePanel } from "@/components/ui/surface";
import { Timeline } from "@/components/ui/timeline";
import type { TimelineEntry } from "@/components/ui/timeline";
import { StatusBadge } from "@/components/status-badge";
import { patientName } from "@/features/patients/types";
import { isPackageCharge, itemLabel } from "@/features/orders/types";
import type { Order, OrderItem } from "@/features/orders/types";
import { PaymentForm } from "@/features/billing/payment-form";
import { BillPreview } from "@/features/billing/bill-preview";
import { BillPrintActions } from "@/features/billing/bill-print-actions";
import { billActivity } from "@/features/billing/activity";
import { useBillPageSize } from "@/features/billing/print-preference";
import type { BillDocument } from "@/features/billing/bill-document";
import {
  INVOICE_LABEL,
  INVOICE_TONE,
  METHOD_LABEL,
  PAYMENT_LABEL,
  PAYMENT_TONE,
  isOutstanding,
} from "@/features/billing/types";
import type { Invoice, Payment } from "@/features/billing/types";
import { BillContext } from "@/features/billing/bill-context";

/**
 * One bill — docs/DESIGN.md §37, §38, docs/UI_IMPLEMENTATION_PLAN.md §T.6.
 *
 * ## The document is the subject of the page
 *
 * It was not, until §T. The printed artifact was rendered invisibly and
 * revealed only by `@media print`, so the operator at the counter and the
 * patient holding the paper saw two different things — and the screen
 * showed the abstract one. The pane on the left is now the same document
 * the printer produces, rendered from the same model the PDF route renders
 * (§T.7 note 1).
 *
 * The operational column beside it is not decoration either: **the paper is
 * an image of a document and paper is not accessible**, so every figure on
 * it is also present as ordinary dense UI — the charges table, the money
 * summary, the payment table (§T.7 note 2). A reader who needs the balance
 * never has to parse a facsimile of A5 to find it.
 *
 * ## Nothing here calculates money
 *
 * Every figure on this page is a decimal string the server derived in
 * NUMERIC: `total` and `balanceAmount` are generated columns, `paidAmount`
 * is a SQL sum, and the department breakdown is a SQL `GROUP BY`. None is
 * recomputed, added to, or parsed — `formatMoney` hands the string straight
 * to `Intl` (docs/DATABASE.md §2, docs/PHASES.md §15). §P's three
 * sanctioned exceptions are not joined by a fourth; the one piece of
 * arithmetic that remains is the void dialog's `sumMoney`, which was
 * already sanctioned and is integer paise through `bigint`.
 *
 * ## And nothing here settles anything
 *
 * Settlement is server-authoritative (docs/PRD.md §15). Recording a payment
 * reloads the invoice from the API rather than adjusting what is on screen,
 * so the balance shown is always one the server computed.
 */
export default function InvoiceDetailPage({ params }: { params: Promise<{ invoiceId: string }> }) {
  const { invoiceId } = use(params);
  const { can } = useAuth();

  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [order, setOrder] = useState<Order | null>(null);
  /**
   * The bill, as the server composed it.
   *
   * Null while it loads and null if it refuses — the operational column
   * stands on its own, so a document that will not assemble costs the
   * preview and nothing else.
   */
  const [document, setDocument] = useState<BillDocument | null>(null);
  const [documentError, setDocumentError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  /**
   * The payment a void has been asked for — the dialog's subject, not a flag.
   *
   * Voiding used to fire straight from the row's button, so a misclick in a
   * payment history reversed a recorded payment and moved the invoice's
   * balance with it. It is the one irreversible act in this screen with no
   * way back: there is no un-void, and `BillingService.voidPayment` is
   * terminal (PRA-004).
   */
  const [voiding, setVoiding] = useState<Payment | null>(null);
  /**
   * Closed for the duration of the request, not merely for the duration of a
   * render. `busy` disables the confirm button, but two clicks landing inside
   * one frame both read the old value — the same guard, for the same reason,
   * as `PaymentForm.settling`.
   */
  const voidInFlight = useRef(false);
  /**
   * The void's own refusal, kept out of the page-level `error`.
   *
   * That one is cleared by a successful invoice read — and the refetch this
   * runs in its `finally` is exactly such a read, so sharing it meant a
   * refusal appeared and was wiped in the same tick.
   */
  const [voidError, setVoidError] = useState<string | null>(null);
  const toast = useToast();
  /**
   * The stock this counter's printer is loaded with.
   *
   * A per-browser preference, because that is the scope the printer
   * actually has — see `print-preference.ts`. It sizes the preview and
   * travels on the PDF request; it changes nothing about what the bill
   * says.
   */
  const [pageSize, setPageSize] = useBillPageSize();
  /** Bumped to refetch after a mutation. */
  const [refreshToken, setRefreshToken] = useState(0);

  const reload = useCallback(() => setRefreshToken((token) => token + 1), []);

  const canSeePayments = can("payment:read");
  const canSeeOrder = can("order:read");

  useEffect(() => {
    const controller = new AbortController();

    apiData<Invoice>(`/api/v1/invoices/${invoiceId}`, { signal: controller.signal })
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setInvoice(loaded);
        setError(null);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          caught instanceof ApiError && caught.status === 404
            ? "That invoice does not exist in this laboratory."
            : "Could not load this invoice.",
        );
        setLoading(false);
      });

    return () => controller.abort();
  }, [invoiceId, refreshToken]);

  /**
   * The bill document.
   *
   * Its own request rather than part of the invoice read: it carries a
   * letterhead and a department aggregate the operational column does not
   * need, and a screen that waited for all of it before showing a balance
   * would be slower at the one job a cash desk has.
   *
   * Refetched with the rest, because recording a payment changes what the
   * paper says.
   */
  useEffect(() => {
    const controller = new AbortController();

    apiData<BillDocument>(`/api/v1/invoices/${invoiceId}/bill`, { signal: controller.signal })
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setDocument(loaded);
        setDocumentError(null);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setDocument(null);
        setDocumentError("The printable bill could not be assembled.");
      });

    return () => controller.abort();
  }, [invoiceId, refreshToken]);

  /**
   * The payment history, and the order's lines.
   *
   * Both are separate grants — `payment:read` and `order:read` — so either
   * section may be absent for a role that can see a balance but not its
   * detail. A failure to load either is silent: neither is the point of the
   * page, and an error banner over the balance would be misleading.
   */
  useEffect(() => {
    if (!canSeePayments) return;
    const controller = new AbortController();

    apiRequest<Payment[]>(`/api/v1/invoices/${invoiceId}/payments`, {
      query: { status: "ALL", pageSize: 50 },
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) setPayments(result.data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setPayments([]);
      });

    return () => controller.abort();
  }, [invoiceId, canSeePayments, refreshToken]);

  const orderId = invoice?.orderId;

  useEffect(() => {
    if (!orderId || !canSeeOrder) return;
    const controller = new AbortController();

    apiData<Order>(`/api/v1/orders/${orderId}`, { signal: controller.signal })
      .then((loaded) => {
        if (!controller.signal.aborted) setOrder(loaded);
      })
      .catch(() => {
        if (!controller.signal.aborted) setOrder(null);
      });

    return () => controller.abort();
  }, [orderId, canSeeOrder]);

  if (loading) return <DetailSkeleton label="Loading the invoice" />;

  if (error || !invoice) {
    return (
      <div className="flex flex-col gap-md">
        <p role="alert" className="text-body text-ink">
          {error ?? "Could not load this invoice."}
        </p>
        <Link href="/billing" className="text-body text-primary hover:underline">
          ← Back to billing
        </Link>
      </div>
    );
  }

  async function act(path: string, successMessage?: string) {
    setBusy(true);
    setError(null);
    try {
      await apiData(path, { method: "POST" });
      // Toasted only once the server has confirmed it. A toast reports
      // what happened, never what was intended (docs/UI_UX.md §8.2).
      if (successMessage) toast.success(successMessage, invoice?.invoiceNumber);
      setCancelling(false);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "That did not work. Try again.");
    } finally {
      setBusy(false);
      // Refetch either way: on failure this shows the state the server
      // actually holds rather than leaving an optimistic figure on screen.
      reload();
    }
  }

  /**
   * Void the payment the dialog is asking about.
   *
   * Its own function rather than `act`, because that one closes the
   * cancel-invoice dialog on success and this has a different subject to
   * clear. The shape is otherwise identical: the toast reports what the
   * server confirmed, and the refetch runs either way so a failure leaves
   * the figures the server actually holds on screen.
   */
  async function confirmVoid() {
    const payment = voiding;
    if (!payment || voidInFlight.current) return;

    voidInFlight.current = true;
    setBusy(true);
    setVoidError(null);

    try {
      await apiData(`/api/v1/payments/${payment.id}/void`, { method: "POST" });
      toast.success("Payment voided", payment.paymentNumber);
      setVoiding(null);
    } catch (caught) {
      // Kept in the dialog rather than raised to the page: the reader is
      // mid-decision about one payment, and the invoice behind them is the
      // context that makes the refusal legible.
      setVoidError(caught instanceof ApiError ? caught.message : "That did not work. Try again.");
    } finally {
      voidInFlight.current = false;
      setBusy(false);
      reload();
    }
  }

  const owing = isOutstanding(invoice);
  const patient = invoice.order?.patient ?? null;

  /**
   * How many receipts make up the paid figure.
   *
   * A **count**, not a sum: `paid_amount` is already a SQL sum over the
   * invoice's completed payments, and re-adding them here would be a second
   * answer to a question the database has settled (AGENTS.md, Money).
   */
  const completedPayments = payments.filter((payment) => payment.status === "COMPLETED").length;
  const paidNote =
    completedPayments === 0
      ? undefined
      : completedPayments === 1
        ? "1 payment"
        : `${String(completedPayments)} payments`;

  /**
   * Package charges first, then the tests each one paid for, then standalone
   * tests — the grouping the API already orders rows into.
   */
  const charges = order?.items.filter(isPackageCharge) ?? [];
  const standalone =
    order?.items.filter((item) => item.testId !== null && item.packageId === null) ?? [];
  const containedBy = (packageId: string) =>
    order?.items.filter((item) => item.packageId === packageId && item.testId !== null) ?? [];

  const activity = billActivity(invoice, payments);

  return (
    <>
      <div className="no-print flex flex-col gap-xl">
        <PageHeader
          crumbs={[{ label: "Billing", href: "/billing" }, { label: invoice.invoiceNumber }]}
          title={invoice.invoiceNumber}
          status={
            <StatusBadge tone={INVOICE_TONE[invoice.status]}>
              {INVOICE_LABEL[invoice.status]}
            </StatusBadge>
          }
          meta={
            <>
              {patient ? (
                <Link href={`/patients/${patient.id}`} className="text-primary hover:underline">
                  {patientName(patient)}
                </Link>
              ) : null}
              {patient?.patientCode ? (
                <span className="font-mono">{patient.patientCode}</span>
              ) : null}
              {invoice.branch?.name ? <span>{invoice.branch.name}</span> : null}
              <span data-numeric>{formatDateTime(invoice.createdAt)}</span>
            </>
          }
          action={
            <div className="flex flex-wrap items-center gap-sm">
              {owing && can("payment:create") ? (
                <Button
                  type="button"
                  variant="primary"
                  disabled={busy}
                  onClick={() => setRecording(true)}
                >
                  Record payment
                </Button>
              ) : null}

              {/* Print, and the PDF behind it. Both render the one model
                the server resolved, so they cannot say different things
                (§T.7 note 1). The PDF is fetched rather than linked: the
                route needs an `Authorization` header and the token is not
                in a cookie. */}
              <BillPrintActions
                invoiceId={invoice.id}
                pageSize={pageSize}
                onPageSize={setPageSize}
              />

              {/* "Amend order", never "Modify bill". A paid invoice cannot
                be rewritten — `lockUninvoiced` serialises an amendment
                against billing — so the control goes to the thing that can
                change, and only while nothing has been received (§T.4
                note 3). */}
              {invoice.status === "ISSUED" &&
              invoice.paidAmount === "0.00" &&
              invoice.order &&
              can("order:update") ? (
                <Link
                  href={`/orders/${invoice.order.id}`}
                  className={
                    "inline-flex items-center justify-center gap-sm rounded-md " +
                    "border border-border bg-surface px-lg py-sm text-small font-medium " +
                    "text-ink transition-colors duration-fast hover:bg-surface-subtle"
                  }
                >
                  Amend order
                </Link>
              ) : null}

              {/* Only while nothing has been paid: money that has changed
                hands is not made to disappear by withdrawing the document
                that recorded it. The server refuses it regardless. */}
              {invoice.status === "ISSUED" &&
              invoice.paidAmount === "0.00" &&
              can("billing:create") ? (
                <Button type="button" variant="destructive" onClick={() => setCancelling(true)}>
                  Cancel invoice
                </Button>
              ) : null}
            </div>
          }
        />

        {error && !cancelling ? <Alert tone="error">{error}</Alert> : null}

        {/*
          Three columns at the top width: the document, the money, and the
          context. Below 1280px the sidebar drops under; below 1024px the
          document follows the money, because §F.9's rule stands — **the
          balance must never be below the fold**, and a facsimile of A5 at
          the top of a phone would put it there.
        */}
        <div
          className={
            "grid items-start gap-xl " +
            "desktop:grid-cols-[minmax(0,380px)_minmax(0,1fr)] " +
            "wide:grid-cols-[minmax(0,420px)_minmax(0,1fr)_minmax(220px,260px)]"
          }
        >
          {/* ---------------------------------------------------- document */}
          <section
            aria-labelledby="bill-document-heading"
            className="order-2 flex flex-col gap-md desktop:order-1"
          >
            <h2 id="bill-document-heading" className="text-section-title text-ink">
              The patient&rsquo;s copy
            </h2>

            {document ? (
              <div className="bill-paper" data-page-size={pageSize}>
                <BillPreview document={document} />
              </div>
            ) : (
              <Alert tone="info">{documentError ?? "Assembling the printable bill…"}</Alert>
            )}
          </section>

          {/* ------------------------------------------------- operational */}
          <div className="order-1 flex flex-col gap-xl desktop:order-2">
            {/* §37's summary, in its order, with the balance as the one
              emphasised figure. Every value is a decimal string the server
              derived — `total` and `balance_amount` are generated columns
              and `paid_amount` is a SQL sum. `MoneySummary` has nowhere to
              put arithmetic even if somebody wanted to add some. */}
            <MoneySummary
              caption={`Totals for invoice ${invoice.invoiceNumber}`}
              rows={[
                { label: "Subtotal", value: formatMoney(invoice.subtotal) },
                { label: "Discount", value: formatMoney(invoice.discount), negative: true },
                { label: "Tax", value: formatMoney(invoice.tax) },
                { label: "Total", value: formatMoney(invoice.total) },
                { label: "Paid", value: formatMoney(invoice.paidAmount), note: paidNote },
                { label: "Balance", value: formatMoney(invoice.balanceAmount), emphasis: true },
              ]}
            />

            {canSeePayments ? (
              <TransactionHistory
                invoice={invoice}
                payments={payments}
                busy={busy}
                canVoid={can("payment:refund")}
                onVoid={(payment) => {
                  setVoidError(null);
                  setVoiding(payment);
                }}
              />
            ) : null}

            {document && document.departments.length > 1 ? (
              <DepartmentBreakdown document={document} />
            ) : null}

            <ActivityPanel entries={activity} />
          </div>

          {/* ----------------------------------------------------- context */}
          {/* Third column at 1440px; a full-width band under the other two
            below that, rather than a narrow strip beside one of them. */}
          <div className="order-3 desktop:col-span-2 wide:col-span-1">
            <BillContext invoice={invoice} order={order} patient={patient} />
          </div>
        </div>

        {/* The charges, as a table. The document pane shows the same lines
          laid out for paper; this is the readable copy, and it is why the
          pane may be absent without the page losing anything (§T.7
          note 2). */}
        <section aria-labelledby="charges-heading" className="flex flex-col gap-md">
          <h2 id="charges-heading" className="text-section-title text-ink">
            What was charged
          </h2>

          {canSeeOrder && order ? (
            <div className="overflow-x-auto rounded-lg border border-border bg-surface">
              <table className="w-full border-collapse text-body">
                <caption className="sr-only-label">
                  Lines billed on invoice {invoice.invoiceNumber}
                </caption>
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
                    />
                  ))}
                  {standalone.map((item) => (
                    <LineRow key={item.id} item={item} />
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Alert tone="info">
              {canSeeOrder
                ? "The order behind this invoice could not be loaded."
                : "You do not have permission to see what was ordered."}
            </Alert>
          )}
        </section>

        <section aria-labelledby="context-heading" className="flex flex-col gap-md">
          <h2 id="context-heading" className="text-section-title text-ink">
            Where this came from
          </h2>
          <Surface level="outline" padding="lg">
            <DescriptionList columns={3}>
              <Fact label="Patient">
                {patient ? (
                  <Link href={`/patients/${patient.id}`} className="text-primary hover:underline">
                    {patientName(patient)}
                  </Link>
                ) : null}
              </Fact>
              <Fact label="Order" mono>
                {invoice.order ? (
                  <Link
                    href={`/orders/${invoice.order.id}`}
                    className="text-primary hover:underline"
                  >
                    {invoice.order.orderNumber}
                  </Link>
                ) : null}
              </Fact>
              <Fact label="Branch">{invoice.branch?.name}</Fact>
            </DescriptionList>
          </Surface>
        </section>

        {can("payment:create") ? (
          <PaymentForm
            open={recording}
            invoice={invoice}
            onClose={() => setRecording(false)}
            onRecorded={(payment) => {
              setRecording(false);
              toast.success(
                "Payment recorded",
                `${formatMoney(payment.amount)} · ${payment.paymentNumber}`,
              );
              // The new balance is read back from the server, never inferred
              // here (docs/PRD.md §15).
              reload();
            }}
          />
        ) : null}

        {/* The resulting balance is the invoice's own generated figure plus
            the payment being withdrawn, added in integer paise by `sumMoney`
            — never parsed to a number (AGENTS.md, Money). The server reaches
            the same figure independently: voiding drops the row out of the
            SQL sum behind `invoices.paid_amount`, and `balance_amount` is
            generated from it. */}
        <ConfirmDialog
          open={voiding !== null}
          title="Void this payment?"
          tone="destructive"
          consequence={
            voiding === null ? null : (
              <div className="flex flex-col gap-sm">
                <p className="text-body text-ink">
                  <span data-numeric>{formatMoney(voiding.amount)}</span>
                  {" taken on "}
                  {formatDateTime(voiding.paidAt)} will stop counting towards this invoice.
                </p>
                <p className="text-small text-ink-secondary">
                  The payment is not deleted — it stays in the history marked{" "}
                  <span className="font-medium">{PAYMENT_LABEL.VOIDED}</span>, so the correction is
                  visible rather than silent. This cannot be undone.
                </p>
              </div>
            )
          }
          confirmLabel="Void payment"
          cancelLabel="Keep it"
          busy={busy}
          busyLabel="Voiding…"
          error={voidError}
          onClose={() => {
            setVoiding(null);
            setVoidError(null);
          }}
          onConfirm={() => void confirmVoid()}
        >
          {voiding === null ? null : (
            <MoneySummary
              caption="What this invoice will owe"
              rows={[
                { label: "Balance now", value: formatMoney(invoice.balanceAmount) },
                {
                  label: `Voiding ${voiding.paymentNumber}`,
                  value: formatMoney(voiding.amount),
                },
                {
                  label: "Balance after voiding",
                  value: formatMoney(sumMoney([invoice.balanceAmount, voiding.amount])),
                  emphasis: true,
                },
              ]}
            />
          )}
        </ConfirmDialog>

        <ConfirmDialog
          open={cancelling}
          title="Cancel this invoice?"
          consequence={
            <>
              The invoice is withdrawn and the order it bills becomes editable again. Nothing has
              been received against it, so no money is affected.
            </>
          }
          confirmLabel="Cancel invoice"
          cancelLabel="Keep it"
          tone="destructive"
          busy={busy}
          busyLabel="Cancelling…"
          error={error}
          onClose={() => {
            setCancelling(false);
            setError(null);
          }}
          onConfirm={() => void act(`/api/v1/invoices/${invoice.id}/cancel`, "Invoice cancelled")}
        >
          <p className="text-small text-ink-secondary">
            <span className="font-mono">{invoice.invoiceNumber}</span>
            {" · "}
            <span data-numeric>{formatMoney(invoice.total)}</span>
          </p>
        </ConfirmDialog>
      </div>

      {/* The same component as the pane above, mounted once more for the
          printer and hidden on screen. Not a second composition — both
          render the one `BillDocument` the server resolved, so there is no
          way for the paper and the preview to disagree (§T.7 note 1).

          Rendered always and revealed by `@media print`, because deciding
          what to print from inside a print handler is the one moment the
          page cannot be sure its data has arrived. */}
      {document ? (
        <div className="bill-print-only" data-page-size={pageSize}>
          <BillPreview document={document} />
        </div>
      ) : null}
    </>
  );
}

/**
 * What has come in, as a table.
 *
 * A table rather than the timeline it replaced: the questions a cash desk
 * asks of this are columnar — how much, by what method, who took it — and
 * a reader comparing two payments by mode should be comparing a column,
 * not reading two paragraphs. The sequence is still visible, because the
 * rows stay in the order money arrived.
 *
 * Voided rows remain, struck through and labelled. That is the whole point
 * of voiding rather than deleting (docs/DATABASE.md §43).
 */
function TransactionHistory({
  invoice,
  payments,
  busy,
  canVoid,
  onVoid,
}: {
  invoice: Invoice;
  payments: readonly Payment[];
  busy: boolean;
  canVoid: boolean;
  onVoid: (payment: Payment) => void;
}) {
  if (payments.length === 0) {
    return (
      <SurfacePanel title="Transaction history" bodyClassName="px-xl py-lg">
        <p className="text-body text-ink-secondary">
          Nothing has been received against this invoice yet.
        </p>
      </SurfacePanel>
    );
  }

  return (
    <SurfacePanel title="Transaction history" bodyClassName="overflow-x-auto">
      <table className="w-full border-collapse text-small">
        <caption className="sr-only-label">
          Payments against invoice {invoice.invoiceNumber}
        </caption>
        <thead>
          <tr className="border-b border-border bg-surface-subtle text-left">
            <th scope="col" className="px-lg py-sm text-caption font-semibold text-ink-secondary">
              Received
            </th>
            <th
              scope="col"
              className="px-lg py-sm text-right text-caption font-semibold text-ink-secondary"
            >
              Amount
            </th>
            <th scope="col" className="px-lg py-sm text-caption font-semibold text-ink-secondary">
              Received by
            </th>
            <th scope="col" className="px-lg py-sm text-caption font-semibold text-ink-secondary">
              Mode
            </th>
            {canVoid ? <th scope="col" className="px-lg py-sm" /> : null}
          </tr>
        </thead>
        <tbody>
          {payments.map((payment) => {
            const voided = payment.status === "VOIDED";

            return (
              <tr key={payment.id} className="border-b border-border last:border-b-0">
                <td className="px-lg py-sm align-middle">
                  <span data-numeric>{formatDateTime(payment.paidAt)}</span>
                  <span className="block font-mono text-caption text-ink-muted">
                    {payment.paymentNumber}
                  </span>
                </td>
                <td className="px-lg py-sm text-right align-middle">
                  <span
                    className={voided ? "text-ink-muted line-through" : "font-semibold text-ink"}
                    data-numeric
                  >
                    {formatMoney(payment.amount)}
                  </span>
                  {voided ? (
                    <StatusBadge tone={PAYMENT_TONE.VOIDED} size="sm">
                      {PAYMENT_LABEL.VOIDED}
                    </StatusBadge>
                  ) : null}
                </td>
                {/* `created_by` has always been written and was never
                  serialised until B-21. An em dash where the row predates
                  the join, rather than a guess. */}
                <td className="px-lg py-sm align-middle text-ink-secondary">
                  {payment.createdByUser?.name ?? "—"}
                </td>
                <td className="px-lg py-sm align-middle text-ink-secondary">
                  {METHOD_LABEL[payment.method]}
                  {payment.reference ? (
                    <span className="block text-caption text-ink-muted">{payment.reference}</span>
                  ) : null}
                </td>
                {canVoid ? (
                  <td className="px-lg py-sm text-right align-middle">
                    {payment.status === "COMPLETED" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        // Opens the decision. Nothing is sent until it is
                        // confirmed (PRA-004).
                        onClick={() => onVoid(payment)}
                        aria-label={`Void payment ${payment.paymentNumber}`}
                      >
                        Void
                      </Button>
                    ) : null}
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </SurfacePanel>
  );
}

/**
 * What each department's work came to — register item B-22.
 *
 * **Charged figures only.** There is no paid or balance column because
 * money is received against an invoice rather than against a department,
 * and `payments` carries no allocation: splitting a part payment across
 * departments would be an invention, and one invented figure beside real
 * ones is worse than none (§P's honesty rule).
 *
 * Rendered only when there is more than one group — a single row restating
 * the total answers no question.
 */
function DepartmentBreakdown({ document }: { document: BillDocument }) {
  return (
    <SurfacePanel title="By department" bodyClassName="overflow-x-auto">
      <table className="w-full border-collapse text-small">
        <caption className="sr-only-label">What each department&rsquo;s work came to</caption>
        <thead>
          <tr className="border-b border-border bg-surface-subtle text-left">
            <th scope="col" className="px-lg py-sm text-caption font-semibold text-ink-secondary">
              Department
            </th>
            <th
              scope="col"
              className="px-lg py-sm text-right text-caption font-semibold text-ink-secondary"
            >
              Charged
            </th>
            <th
              scope="col"
              className="px-lg py-sm text-right text-caption font-semibold text-ink-secondary"
            >
              Discount
            </th>
            <th
              scope="col"
              className="px-lg py-sm text-right text-caption font-semibold text-ink-secondary"
            >
              Net
            </th>
          </tr>
        </thead>
        <tbody>
          {document.departments.map((group) => (
            <tr
              key={group.departmentId ?? group.name}
              className="border-b border-border last:border-b-0"
            >
              <td className="px-lg py-sm align-middle text-ink">{group.name}</td>
              <td className="px-lg py-sm text-right align-middle text-ink-secondary" data-numeric>
                {formatMoney(group.price)}
              </td>
              <td className="px-lg py-sm text-right align-middle text-ink-secondary" data-numeric>
                {formatMoney(group.discount)}
              </td>
              <td className="px-lg py-sm text-right align-middle text-ink" data-numeric>
                {formatMoney(group.netAmount)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-border px-lg py-sm text-caption text-ink-muted">
        What each department charged. Money is received against the bill rather than against a
        department, so there is no paid figure here.
      </p>
    </SurfacePanel>
  );
}

/**
 * What has happened to this bill.
 *
 * Derived from the invoice and its payments — see `activity.ts` for why
 * this is not, and must not become, the Phase 16 audit trail. The sentence
 * under the list says so on the screen, because a reader cannot be expected
 * to infer the scope of a feed from what happens to be in it.
 */
function ActivityPanel({ entries }: { entries: ReturnType<typeof billActivity> }) {
  return (
    <SurfacePanel title="Activity" bodyClassName="px-xl py-lg">
      <Timeline
        label="What has happened to this bill"
        entries={entries.map((entry): TimelineEntry => ({
          id: entry.id,
          tone: entry.tone,
          title: <span className="font-medium text-ink">{entry.title}</span>,
          meta: (
            <>
              <span className="font-mono">{entry.detail}</span>
              {entry.at === null ? null : <> · {formatDateTime(entry.at)}</>}
            </>
          ),
        }))}
      />
      <p className="mt-md text-caption text-ink-muted">
        Money only — raised, received, voided, cancelled. This is not an access log.
      </p>
    </SurfacePanel>
  );
}

/** A package's charge, followed by the tests it paid for. */
function PackageBlock({ charge, contained }: { charge: OrderItem; contained: OrderItem[] }) {
  return (
    <>
      <LineRow item={charge} />
      {contained.map((item) => (
        <tr key={item.id} className="border-b border-border last:border-b-0">
          <td className="py-sm pr-lg pl-xxl align-middle">
            <span className="text-small text-ink-secondary">{itemLabel(item)}</span>
          </td>
          <td colSpan={3} className="px-lg py-sm text-right align-middle">
            <span className="text-caption text-ink-muted">included</span>
          </td>
        </tr>
      ))}
    </>
  );
}

function LineRow({ item }: { item: OrderItem }) {
  const cancelled = item.status === "CANCELLED";

  return (
    <tr className="border-b border-border last:border-b-0">
      <td className="px-lg py-md align-middle">
        <span className={cancelled ? "text-ink-muted line-through" : "text-ink"}>
          {itemLabel(item)}
        </span>
        {isPackageCharge(item) ? (
          <span className="ml-sm text-caption text-ink-muted">package</span>
        ) : null}
      </td>
      <td className="px-lg py-md text-right align-middle text-ink-secondary" data-numeric>
        {formatMoney(item.price)}
      </td>
      <td className="px-lg py-md text-right align-middle text-ink-secondary" data-numeric>
        {formatMoney(item.discount)}
      </td>
      <td className="px-lg py-md text-right align-middle text-ink" data-numeric>
        {formatMoney(item.netAmount)}
      </td>
    </tr>
  );
}
