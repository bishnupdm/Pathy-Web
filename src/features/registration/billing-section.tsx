"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Printer, Receipt as ReceiptIcon } from "lucide-react";

import { ApiError, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatMoney } from "@/lib/money";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { MoneySummary } from "@/components/ui/money-summary";
import { Statement } from "@/components/ui/statement";
import { Surface } from "@/components/ui/surface";
import { StatusBadge } from "@/components/status-badge";
import type { Patient } from "@/features/patients/types";
import type { Order } from "@/features/orders/types";
import { PaymentForm } from "@/features/billing/payment-form";
import { raiseInvoice } from "@/features/billing/raise-invoice";
import { Receipt } from "@/features/billing/receipt";
import { INVOICE_LABEL, INVOICE_TONE, isOutstanding } from "@/features/billing/types";
import type { Invoice, Payment } from "@/features/billing/types";
import { hasPayment } from "./registration-status";

/**
 * The money, as a section of Review & Confirm — Phase UI-13.3.
 *
 * This was step ⑤. It is the same component doing the same three things in
 * the same order — raise the invoice, take the payment, print the receipt —
 * sitting in the review's summary column instead of behind a tab of its own,
 * because what an order costs is part of reviewing it rather than a separate
 * errand.
 *
 * ## Skipping it is a supported outcome
 *
 * Payment is **not a gate on anything clinical** (§Q.10 safety rule 6).
 * Leaving this section untouched leaves a valid order, an unpaid invoice and
 * no clinical consequence whatsoever — the laboratory will still draw, run
 * and report it. The section says so in words rather than relying on nobody
 * assuming otherwise (acceptance 6), and it **offers** it: saying "the
 * laboratory will work this order whether or not it is billed now" beside a
 * single `Raise the invoice` button left the one supported outcome as the
 * only one with no control.
 *
 * Skipping is the **absence of a request**, which is what makes it safe to
 * offer: nothing is written, nothing is cancelled, and the order and any
 * invoice already raised are exactly as they were. It is deliberately not
 * held in the URL — there is no record of a decision not to bill, so there
 * is nothing to resume, and re-opening the review shows the true state again.
 *
 * ## It holds the figures; the completion panel holds the act
 *
 * Taking the money moved to the completion panel's action row in UI-13.6,
 * where it sits beside — and one step quieter than — getting the patient to
 * the collection room. This section keeps what only it can say: the
 * invoice's own figures, the control that raises one, the receipt of a
 * payment that actually happened, and the sentence that an unpaid order
 * still stands. The drawer is still rendered here, because the invoice it
 * needs is here; the caller opens it.
 *
 * ## Composed, not reimplemented
 *
 * Raising the invoice is `raiseInvoice` — the same `POST /api/v1/invoices
 * { orderId }` the order screen sends, with **no amount**: the invoice takes
 * its subtotal and the order's line discounts from the order itself, in SQL
 * (docs/PHASES.md §15). `PaymentForm` is the invoice screen's own drawer,
 * unchanged, which is also where the exact integer-paise balance check lives
 * and where full, part and the payment methods the server accepts are
 * offered.
 *
 * Nothing here decides that money arrived. The invoice is refetched from the
 * API after a payment, so the balance on screen is always one the server
 * computed (docs/PRD.md §15).
 *
 * ## It renders for somebody who cannot bill
 *
 * The review is one stage for every caller, where payment used to be a tab
 * that simply did not exist without `billing:create`. So the invoice controls
 * are gated here instead, and a caller without that grant is told who picks
 * it up — while an invoice that already exists is still shown, because
 * reading it is `billing:read` and the figures are what the patient is
 * asking about.
 */
export function BillingSection({
  order,
  patient,
  invoice,
  recording,
  onRecordingChange,
  onRaised,
  onSettled,
}: {
  order: Order;
  patient: Patient | null;
  invoice: Invoice | null;
  /**
   * Whether the payment drawer is open.
   *
   * Controlled by the caller, because two gestures open it: this section's
   * own `Record payment`, and `Place order & record payment`, which opens it
   * as the last step of a chain the review runs. Owning it here would have
   * meant an effect watching a prop — a setState inside an effect, which is
   * a cascading render and which the lint rule rightly refuses.
   */
  recording: boolean;
  onRecordingChange: (recording: boolean) => void;
  onRaised: (invoice: Invoice) => void;
  /** A payment landed; the workspace refetches the invoice. */
  onSettled: () => void;
}) {
  const { can, user } = useAuth();
  const toast = useToast();

  const [raising, setRaising] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  /**
   * The receptionist has chosen to leave the money for later.
   *
   * Local, and deliberately so: no request was made and no record changed,
   * so there is nothing for the workspace's URL to carry (acceptance 3 is
   * about records, and this is the absence of one). Leaving the step and
   * coming back shows the true state rather than a remembered intention.
   */
  const [skipped, setSkipped] = useState(false);

  const canSeePayments = can("payment:read");
  const canBill = can("billing:create");

  /**
   * The payments already recorded, for the receipt.
   *
   * A separate grant, and a silent failure: the receipt is still correct
   * without the individual lines — total, paid and balance all come from the
   * invoice itself.
   */
  useEffect(() => {
    if (invoice === null || !canSeePayments) return;
    const controller = new AbortController();

    apiRequest<Payment[]>(`/api/v1/invoices/${invoice.id}/payments`, {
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
  }, [invoice, canSeePayments]);

  async function raise() {
    setRaising(true);
    setError(null);

    try {
      // No amount: the server bills the order it was given.
      const raised = await raiseInvoice(order.id);
      onRaised(raised);
      toast.success("Invoice raised", raised.invoiceNumber);
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "Could not raise an invoice. Try again.",
      );
    } finally {
      setRaising(false);
    }
  }

  if (invoice === null) {
    return (
      // `no-print`: there is no receipt to print without an invoice, and
      // the screen must not be what comes out of the printer.
      <div className="no-print flex flex-col gap-lg">
        {error ? <Alert tone="error">{error}</Alert> : null}

        <MoneySummary
          caption="What this order comes to"
          rows={[
            { label: "Subtotal", value: formatMoney(order.totalAmount) },
            { label: "Discount", value: formatMoney(order.discountAmount), negative: true },
            { label: "Total", value: formatMoney(order.netAmount), emphasis: true },
          ]}
        />

        {!canBill ? (
          /* No `billing:create`: the order stands and somebody at billing
             raises the invoice. Said plainly, because a summary column that
             simply ended would read as one that failed to load. */
          <Statement tone="pending" title="Not billed yet">
            Your role cannot raise an invoice, so billing takes it from here. The laboratory works
            this order either way.
          </Statement>
        ) : skipped ? (
          <LeftForLater order={order} invoice={null} onReconsider={() => setSkipped(false)} />
        ) : (
          <div className="flex flex-col gap-sm">
            <div className="flex flex-wrap items-center gap-md">
              <Button
                type="button"
                variant="primary"
                loading={raising}
                loadingLabel="Raising…"
                icon={<ReceiptIcon aria-hidden="true" className="size-4" />}
                onClick={() => void raise()}
              >
                Raise the invoice
              </Button>

              {/* The supported outcome, with a control of its own. Secondary
                  rather than ghost: it is an ordinary choice at the counter,
                  not a last resort. Named for what it does — "Skip for now"
                  read as postponing a step of the registration, when what it
                  actually does is finish the registration unbilled. */}
              <Button type="button" variant="secondary" onClick={() => setSkipped(true)}>
                Continue without payment
              </Button>
            </div>

            <p className="text-caption text-ink-muted">
              The laboratory will work this order whether or not it is billed now.
            </p>
          </div>
        )}
      </div>
    );
  }

  const owing = isOutstanding(invoice);

  return (
    <>
      {/* Everything an operator uses is `.no-print`; the receipt below is
          the only thing on this page a printer should reproduce. It is a
          **sibling** of this wrapper rather than inside it, because
          `.no-print` is `display: none` and a hidden ancestor hides the
          sheet with it — the mistake the invoice screen's own layout
          avoids the same way. */}
      <div className="no-print flex flex-col gap-lg">
        {error ? <Alert tone="error">{error}</Alert> : null}

        <div className="flex flex-wrap items-center gap-md">
          <Link
            href={`/billing/${invoice.id}`}
            className="font-mono text-card-title text-primary hover:underline"
          >
            {invoice.invoiceNumber}
          </Link>
          <StatusBadge tone={INVOICE_TONE[invoice.status]} size="sm">
            {INVOICE_LABEL[invoice.status]}
          </StatusBadge>
        </div>

        {/* Every figure is the server's. `paidAmount` is a SQL sum over the
          invoice's completed payments and `balanceAmount` is generated from
          it; nothing on this screen recomputes either. */}
        <MoneySummary
          caption="Invoice"
          rows={[
            { label: "Invoice total", value: formatMoney(invoice.total) },
            { label: "Paid", value: formatMoney(invoice.paidAmount) },
            { label: "Balance", value: formatMoney(invoice.balanceAmount), emphasis: true },
          ]}
        />

        <div className="flex flex-wrap items-center gap-md">
          {/* Taking the money is the completion panel's control now — one
              location per action (UI-13.6). What stays here is the receipt
              of a payment that happened.

              Offered **only once something has been paid**, and named for
              what the sheet is: it is titled "Payment receipt" and it
              records money received. There is no invoice document in this
              product to print instead — a server-rendered one is class-B
              item B-18 — so until a payment exists there is nothing
              truthful to print. */}
          {hasPayment(invoice) ? (
            <Button
              type="button"
              variant="secondary"
              icon={<Printer aria-hidden="true" className="size-4" />}
              onClick={() => window.print()}
            >
              Print payment receipt
            </Button>
          ) : null}

          {/* Only while something is owed: a raised invoice the patient is
              not paying today is the same outcome as no invoice at all, and
              a settled one has nothing left to leave. */}
          {owing && !skipped ? (
            <Button type="button" variant="ghost" onClick={() => setSkipped(true)}>
              Continue without payment
            </Button>
          ) : null}
        </div>

        {owing && skipped ? (
          <LeftForLater order={order} invoice={invoice} onReconsider={() => setSkipped(false)} />
        ) : owing ? (
          <Surface level="band" padding="sm">
            <p className="text-small text-ink-secondary">
              {formatMoney(invoice.balanceAmount)} is still owed. The order stands either way — the
              laboratory does not wait for payment to draw a specimen or report a result.
            </p>
          </Surface>
        ) : null}

        <PaymentForm
          open={recording}
          invoice={invoice}
          onClose={() => onRecordingChange(false)}
          onRecorded={(payment) => {
            onRecordingChange(false);
            // Only what the server confirmed, and then re-read: this screen
            // never computes a new balance.
            toast.success("Payment recorded", payment.paymentNumber);
            onSettled();
          }}
        />
      </div>

      <Receipt
        invoice={invoice}
        payments={payments}
        order={order}
        patient={patient}
        tenantName={user?.activeTenant?.tenantCode ?? "Laboratory"}
        branchName={invoice.branch?.name ?? null}
      />
    </>
  );
}

/**
 * The registration, finished without taking the money.
 *
 * Nothing was written to get here, which is exactly why the panel exists:
 * "nothing happened" is not a conclusion a screen should leave somebody to
 * draw with a patient in front of them. It names what stands, what is
 * outstanding and who picks it up, and it keeps the way back for a patient
 * who changes their mind at the counter.
 *
 * In the **business-status** palette through `Statement`, not `Alert`: an
 * unbilled order is the operational state of a record, not feedback about
 * something that went wrong. A receptionist's response to a software fault
 * is to try again; their response to this should be to call the next
 * patient (docs/DESIGN.md §6).
 */
function LeftForLater({
  order,
  /** The raised invoice, or null where none was raised at all. */
  invoice,
  onReconsider,
}: {
  order: Order;
  invoice: Invoice | null;
  onReconsider: () => void;
}) {
  return (
    <div className="flex flex-col gap-md">
      <Statement tone="pending" title="Payment left for later">
        <p>
          {invoice === null
            ? `No invoice has been raised, so ${formatMoney(order.netAmount)} is still to be billed. Billing can raise it from the order whenever the patient pays.`
            : `${invoice.invoiceNumber} is raised and ${formatMoney(invoice.balanceAmount)} is still owed. It can be settled from the invoice at any time.`}
        </p>
        <p className="mt-xs">
          The order stands either way — the laboratory does not wait for payment to draw a specimen
          or report a result.
        </p>
      </Statement>

      <div className="flex flex-wrap items-center gap-md">
        {/* The patient who changes their mind while still at the counter is
            the common case, so going back is one click and loses nothing. */}
        <Button type="button" variant="secondary" onClick={onReconsider}>
          Take the payment after all
        </Button>

        <Link href={`/orders/${order.id}`} className="text-small text-primary hover:underline">
          Open the order
        </Link>
      </div>

      {/* The same words stage ③ uses when it is the terminal one: the route
          to the next patient is the header's own action, and naming it is
          what stops this reading as a step that failed to offer something. */}
      <Surface level="band" padding="sm">
        <p className="text-small text-ink-secondary">
          That is this registration done — use{" "}
          <strong className="font-semibold">Start another registration</strong> above for the next
          person.
        </p>
      </Surface>
    </div>
  );
}
