"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

import { ApiError, apiData, apiRequest } from "@/lib/api-client";
import { recallData } from "@/lib/last-answers";
import { useAuth } from "@/lib/auth-context";
import { formatDateTime } from "@/lib/format";
import { formatMoney, sumMoney } from "@/lib/money";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { TextField } from "@/components/ui/field";
import { MoneySummary } from "@/components/ui/money-summary";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { SurfacePanel } from "@/components/ui/surface";
import { Timeline } from "@/components/ui/timeline";
import type { TimelineEntry } from "@/components/ui/timeline";
import { StatusBadge } from "@/components/status-badge";
import type { Order } from "@/features/orders/types";
import { PaymentForm } from "@/features/billing/payment-form";
import { BillPreview } from "@/features/billing/bill-preview";
import { BillPaper } from "@/features/billing/bill-paper";
import { BillPrintActions } from "@/features/billing/bill-print-actions";
import { billActivity } from "@/features/billing/activity";
import { useBillPageSize } from "@/features/billing/print-preference";
import { CaseContext } from "@/features/case-context/case-context";
import { useCaseContextCollapsed } from "@/features/case-context/preference";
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
import { EnterResultsLink } from "@/features/results/enter-results-link";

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

  const [invoice, setInvoice] = useState<Invoice | null>(
    () => recallData<Invoice>(`/api/v1/invoices/${invoiceId}`) ?? null,
  );
  const [payments, setPayments] = useState<Payment[]>(
    () =>
      recallData<Payment[]>(`/api/v1/invoices/${invoiceId}/payments`, {
        status: "ALL",
        pageSize: 50,
      }) ?? [],
  );
  const [order, setOrder] = useState<Order | null>(null);
  /**
   * The bill, as the server composed it.
   *
   * Null while it loads and null if it refuses — the operational column
   * stands on its own, so a document that will not assemble costs the
   * preview and nothing else.
   */
  const [document, setDocument] = useState<BillDocument | null>(
    () => recallData<BillDocument>(`/api/v1/invoices/${invoiceId}/bill`) ?? null,
  );
  const [documentError, setDocumentError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(invoice === null);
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
  const [voidReason, setVoidReason] = useState("");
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
  /**
   * Whether the context rail is minimised — read here rather than inside
   * it, because the grid below has to give the column a different width in
   * each state and a child cannot size its own track. The same split as the
   * app shell, where `layout.tsx` owns `useSidebarCollapsed` and the rail
   * is told.
   */
  const [contextCollapsed] = useCaseContextCollapsed();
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
            ? "That bill does not exist in this laboratory."
            : "Could not load this bill.",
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

  if (loading) return <DetailSkeleton label="Loading the bill" />;

  if (error || !invoice) {
    return (
      <div className="flex flex-col gap-md">
        <p role="alert" className="text-body text-ink">
          {error ?? "Could not load this bill."}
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
      await apiData(`/api/v1/payments/${payment.id}/void`, {
        method: "POST",
        body: { reason: voidReason.trim() },
      });
      toast.success("Payment voided", payment.paymentNumber);
      setVoiding(null);
      setVoidReason("");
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

  const activity = billActivity(invoice, payments);

  return (
    <>
      <div className="no-print flex flex-col gap-xl">
        {/*
          One line, not a block (§T.11). The title, the status badge and
          the five facts under them — patient, code, order, branch, raised
          at — were a header taller than the money summary beside it, and
          every one of those facts is also on the bill itself and in the
          sidebar. What is left is where you are and what you can do.

          The `h1` stays, out of sight. A page with no level-one heading is
          a page a screen reader cannot announce, and the last breadcrumb
          is a crumb rather than a heading.
        */}
        <header className="flex flex-wrap items-center justify-between gap-md">
          <div className="flex min-w-0 flex-wrap items-center gap-md">
            <Breadcrumbs
              crumbs={[{ label: "Billing", href: "/billing" }, { label: invoice.invoiceNumber }]}
            />
            <h1 className="sr-only-label">Bill {invoice.invoiceNumber}</h1>
            {/* Kept, where the rest went: it is the one fact about this
              record that is a claim rather than an identifier, and the
              document states a balance rather than a status. */}
            <StatusBadge tone={INVOICE_TONE[invoice.status]}>
              {INVOICE_LABEL[invoice.status]}
            </StatusBadge>
          </div>

          <div className="flex flex-wrap items-center gap-sm">
            {/* The way from the money to the work.

                A counter that has just billed a walk-in is holding the
                patient and the tests they paid for, and until now the only
                route from here to an entry sheet was to read the order
                number off the bill and find it again from another screen.

                It reads the lines off the order this invoice bills, which
                this page already loads for the charges table — so it costs
                no request. `EnterResultsLink` decides which sheet, because
                the bill, the report and the order must not each decide it
                differently. It renders nothing when the order carries no
                test line (a package charge is money, not a finding) or
                when this caller holds neither result grant — and `order`
                is itself null without `order:read`, which is the honest
                answer rather than a silent one: without it we cannot know
                which lines there are to open. */}
            <EnterResultsLink order={order} />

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
                Edit case
              </Link>
            ) : null}

            {/* Only while nothing has been paid: money that has changed
              hands is not made to disappear by withdrawing the document
              that recorded it. The server refuses it regardless. */}
            {invoice.status === "ISSUED" &&
            invoice.paidAmount === "0.00" &&
            can("billing:create") ? (
              <Button type="button" variant="destructive" onClick={() => setCancelling(true)}>
                Cancel bill
              </Button>
            ) : null}
          </div>
        </header>

        {error && !cancelling ? <Alert tone="error">{error}</Alert> : null}

        {/*
          Two columns: the document and the money. The context sidebar is
          not one of them any more — it is the shell's, beside `main`
          (§T.11), so this grid no longer has to find width for it.

          Below 1024px the document follows the money, because §F.9's rule
          stands — **the balance must never be below the fold**, and a
          facsimile of A5 at the top of a phone would put it there.
        */}
        <div
          className={
            "grid items-start gap-xl " +
            (contextCollapsed
              ? // The sidebar is a 56px strip, so the page keeps its width.
                "desktop:grid-cols-[minmax(0,440px)_minmax(0,1fr)] " +
                "wide:grid-cols-[minmax(0,560px)_minmax(0,1fr)]"
              : // Open, it takes 300px off the right. At 1440 there is
                // still room for both columns if the document gives some
                // back; below that there is not, and two columns sharing
                // 460px would crush the money into an unreadable strip —
                // so they stack instead.
                "wide:grid-cols-[minmax(0,460px)_minmax(0,1fr)]")
          }
        >
          {/* ---------------------------------------------------- document */}
          <section
            aria-labelledby="bill-document-heading"
            className="order-2 flex flex-col gap-md desktop:order-1"
          >
            {/* The document's toolbar: what this is, and the two facts about
              the paper it comes out on. **Stated, not hidden in the print
              menu** — a counter that has just reloaded its tray should be
              able to see which stock the bill is set for without opening
              anything. Orientation is a fact rather than a control, for
              the reason `print-preference.ts` gives. */}
            <div className="flex flex-wrap items-baseline justify-between gap-sm">
              <h2 id="bill-document-heading" className="text-section-title text-ink">
                The patient&rsquo;s copy
              </h2>
              <p className="flex items-baseline gap-lg text-caption text-ink-muted">
                <span>
                  Page size{" "}
                  <span className="font-medium text-ink-secondary" data-numeric>
                    {pageSize}
                  </span>
                </span>
                <span>
                  Orientation <span className="font-medium text-ink-secondary">Portrait</span>
                </span>
              </p>
            </div>

            {document ? (
              <BillPaper pageSize={pageSize}>
                <BillPreview document={document} chrome={document.chrome} pageSize={pageSize} />
              </BillPaper>
            ) : (
              <Alert tone="info">{documentError ?? "Assembling the printable bill…"}</Alert>
            )}

            {/* Under the sheet, which is where a document's own controls
              belong: it is this artifact they act on, not the invoice
              record beside it. Both render the one model the server
              resolved, so they cannot say different things (§T.7 note 1),
              and the PDF is fetched rather than linked because the route
              needs an `Authorization` header and the token is not in a
              cookie. */}
            <BillPrintActions invoiceId={invoice.id} pageSize={pageSize} onPageSize={setPageSize} />
          </section>

          {/* ------------------------------------------------- operational */}
          <div className="order-1 flex flex-col gap-xl desktop:order-2">
            {/* §37's summary, in its order, with the balance as the one
              emphasised figure. Every value is a decimal string the server
              derived — `total` and `balance_amount` are generated columns
              and `paid_amount` is a SQL sum. `MoneySummary` has nowhere to
              put arithmetic even if somebody wanted to add some. */}
            <MoneySummary
              caption={`Totals for bill ${invoice.invoiceNumber}`}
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
        </div>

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
                  {formatDateTime(voiding.paidAt)} will stop counting towards this bill.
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
          disabled={voidReason.trim() === ""}
          error={voidError}
          onClose={() => {
            setVoiding(null);
            setVoidError(null);
            setVoidReason("");
          }}
          onConfirm={() => void confirmVoid()}
        >
          <TextField
            label="Reason"
            required
            maxLength={300}
            placeholder="For example, entered twice"
            value={voidReason}
            onChange={(event) => setVoidReason(event.target.value)}
          />

          {voiding === null ? null : (
            <MoneySummary
              caption="What this bill will owe"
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
          title="Cancel this bill?"
          consequence={
            <>
              The bill is withdrawn and its case becomes editable again. Nothing has been received
              against it, so no money is affected.
            </>
          }
          confirmLabel="Cancel bill"
          cancelLabel="Keep it"
          tone="destructive"
          busy={busy}
          busyLabel="Cancelling…"
          error={error}
          onClose={() => {
            setCancelling(false);
            setError(null);
          }}
          onConfirm={() => void act(`/api/v1/invoices/${invoice.id}/cancel`, "Bill cancelled")}
        >
          <p className="text-small text-ink-secondary">
            <span className="font-mono">{invoice.invoiceNumber}</span>
            {" · "}
            <span data-numeric>{formatMoney(invoice.total)}</span>
          </p>
        </ConfirmDialog>
      </div>

      {/* Into the shell's right sidebar rather than into this page: it is
          pinned beside `main`, full height and scrolling on its own, and
          it survives this page's own scrolling (§T.11). Null until the
          outlet exists, which is one extra render on this route only. */}
      <CaseContext orderId={invoice.orderId} patientId={patient?.id ?? null} />

      {/* The same component as the pane above, mounted once more for the
          printer and hidden on screen. Not a second composition — both
          render the one `BillDocument` the server resolved, so there is no
          way for the paper and the preview to disagree (§T.7 note 1).

          Rendered always and revealed by `@media print`, because deciding
          what to print from inside a print handler is the one moment the
          page cannot be sure its data has arrived. */}
      {document ? (
        <div className="bill-print-only" data-page-size={pageSize}>
          <BillPreview document={document} chrome={document.chrome} pageSize={pageSize} />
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
          Nothing has been received against this bill yet.
        </p>
      </SurfacePanel>
    );
  }

  return (
    <SurfacePanel title="Transaction history" bodyClassName="overflow-x-auto">
      <table className="w-full border-collapse text-small">
        <caption className="sr-only-label">Payments against bill {invoice.invoiceNumber}</caption>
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
                  {payment.voidReason ? (
                    <span className="block text-caption text-ink-muted">
                      {[payment.voidReason, payment.voidedByUser?.name].filter(Boolean).join(" · ")}
                    </span>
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
