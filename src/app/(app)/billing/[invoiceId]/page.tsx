"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Printer } from "lucide-react";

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
import { Surface } from "@/components/ui/surface";
import { Timeline } from "@/components/ui/timeline";
import type { TimelineEntry } from "@/components/ui/timeline";
import { StatusBadge } from "@/components/status-badge";
import { patientName } from "@/features/patients/types";
import { isPackageCharge, itemLabel } from "@/features/orders/types";
import type { Order, OrderItem } from "@/features/orders/types";
import { PaymentForm } from "@/features/billing/payment-form";
import { Receipt } from "@/features/billing/receipt";
import {
  INVOICE_LABEL,
  INVOICE_TONE,
  METHOD_LABEL,
  PAYMENT_LABEL,
  PAYMENT_TONE,
  isOutstanding,
} from "@/features/billing/types";
import type { Invoice, Payment } from "@/features/billing/types";

/**
 * One invoice — docs/DESIGN.md §37, §38.
 *
 * The layout the design asks for, in its order: who it is for, what was
 * charged, then subtotal, discount, tax, total, paid and balance. Financial
 * amounts are right-aligned and tabular so a column of them can be scanned
 * rather than read (§68, §23).
 *
 * ## Nothing here calculates money
 *
 * Every figure on this page is a decimal string the server derived in
 * NUMERIC: `total` and `balanceAmount` are generated columns, `paidAmount`
 * is a SQL sum. None is recomputed, added to, or parsed — `formatMoney`
 * hands the string straight to `Intl`, which formats its digits exactly
 * (docs/DATABASE.md §2, docs/PHASES.md §15).
 *
 * ## And nothing here settles anything
 *
 * Settlement is server-authoritative (docs/PRD.md §15). Recording a payment
 * reloads the invoice from the API rather than adjusting what is on screen,
 * so the balance shown is always one the server computed — never one this
 * page inferred from a request it has just sent.
 *
 * The lines come from the order the invoice bills. There is no second copy
 * of them: `order_items` is already a price snapshot nothing can rewrite,
 * and an invoice that restated them would be a second thing to keep in step.
 */
export default function InvoiceDetailPage({ params }: { params: Promise<{ invoiceId: string }> }) {
  const { invoiceId } = use(params);
  const { can, user } = useAuth();

  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [order, setOrder] = useState<Order | null>(null);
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
              {/* The counter receipt (§S.9 D-1). A browser print of what the
                server returned — not a document this laboratory issues, and
                never described as one (R-8). */}
              <Button
                type="button"
                variant="secondary"
                icon={<Printer aria-hidden="true" className="size-4" />}
                onClick={() => window.print()}
              >
                Print receipt
              </Button>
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

        {/* The balance is what this screen is for, so it leads on a narrow
          screen and sits beside the charges on a wide one. §38 wants it
          unmistakable, and it must never be below the fold
          (docs/UI_IMPLEMENTATION_PLAN.md §F.9, §H). */}
        <div className="grid gap-xl wide:grid-cols-[minmax(0,1fr)_340px] wide:items-start">
          <section
            aria-labelledby="charges-heading"
            className="order-2 flex flex-col gap-md wide:order-1"
          >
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

          {/* docs/DESIGN.md §37's summary, in its order, with the balance as the
          one emphasised figure. Every value is a decimal string the server
          derived — `total` and `balance_amount` are generated columns and
          `paid_amount` is a SQL sum. `MoneySummary` has nowhere to put
          arithmetic even if somebody wanted to add some. */}
          <div className="order-1 wide:order-2 wide:sticky wide:top-0">
            <MoneySummary
              caption={`Totals for invoice ${invoice.invoiceNumber}`}
              rows={[
                { label: "Subtotal", value: formatMoney(invoice.subtotal) },
                { label: "Discount", value: formatMoney(invoice.discount), negative: true },
                { label: "Tax", value: formatMoney(invoice.tax) },
                { label: "Total", value: formatMoney(invoice.total) },
                {
                  label: "Paid",
                  value: formatMoney(invoice.paidAmount),
                  note: paidNote,
                },
                { label: "Balance", value: formatMoney(invoice.balanceAmount), emphasis: true },
              ]}
            />
          </div>
        </div>

        {canSeePayments ? (
          <section aria-labelledby="payments-heading" className="flex flex-col gap-md">
            <h2 id="payments-heading" className="text-section-title text-ink">
              Payment history
            </h2>

            {payments.length === 0 ? (
              <Surface level="outline" padding="lg">
                <p className="text-body text-ink-secondary">
                  Nothing has been received against this invoice yet.
                </p>
              </Surface>
            ) : (
              /* A timeline rather than a table: settlement is a sequence of
               events, and what a receptionist is reading is "what has come
               in, in what order". Each entry is append-only — a mistake is
               corrected by a void, never by editing the receipt. */
              <Surface level="outline" padding="lg">
                <Timeline
                  label={`Payments against invoice ${invoice.invoiceNumber}`}
                  entries={payments.map((payment): TimelineEntry => {
                    const voided = payment.status === "VOIDED";

                    return {
                      id: payment.id,
                      tone: voided ? "neutral" : "success",
                      title: (
                        <span className="flex flex-wrap items-center gap-sm">
                          <span
                            className={
                              voided ? "text-ink-muted line-through" : "font-semibold text-ink"
                            }
                            data-numeric
                          >
                            {formatMoney(payment.amount)}
                          </span>
                          <span className="text-small text-ink-secondary">
                            {METHOD_LABEL[payment.method]}
                          </span>
                          <StatusBadge tone={PAYMENT_TONE[payment.status]} size="sm">
                            {PAYMENT_LABEL[payment.status]}
                          </StatusBadge>
                        </span>
                      ),
                      meta: (
                        <>
                          <span className="font-mono">{payment.paymentNumber}</span>
                          {" · "}
                          {formatDateTime(payment.paidAt)}
                          {payment.reference ? ` · ref ${payment.reference}` : ""}
                        </>
                      ),
                      trailing:
                        can("payment:refund") && payment.status === "COMPLETED" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            // Opens the decision. Nothing is sent until it is
                            // confirmed (PRA-004).
                            onClick={() => {
                              setVoidError(null);
                              setVoiding(payment);
                            }}
                            aria-label={`Void payment ${payment.paymentNumber}`}
                          >
                            Void
                          </Button>
                        ) : undefined,
                    };
                  })}
                />
              </Surface>
            )}
          </section>
        ) : null}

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

      {/* Rendered always, visible never: `@media print` is what reveals it,
          and `.no-print` on the wrapper above is what keeps the screen off
          the paper. */}
      <Receipt
        invoice={invoice}
        payments={payments}
        order={order}
        patient={patient ?? null}
        tenantName={user?.activeTenant?.tenantCode ?? "Laboratory"}
        branchName={invoice.branch?.name ?? null}
      />
    </>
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
