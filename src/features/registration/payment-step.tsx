"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Printer, Receipt as ReceiptIcon } from "lucide-react";

import { ApiError, apiData, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatMoney } from "@/lib/money";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { MoneySummary } from "@/components/ui/money-summary";
import { Surface } from "@/components/ui/surface";
import { StatusBadge } from "@/components/status-badge";
import type { Patient } from "@/features/patients/types";
import type { Order } from "@/features/orders/types";
import { PaymentForm } from "@/features/billing/payment-form";
import { Receipt } from "@/features/billing/receipt";
import { INVOICE_LABEL, INVOICE_TONE, isOutstanding } from "@/features/billing/types";
import type { Invoice, Payment } from "@/features/billing/types";

/**
 * Step ⑤ — the invoice and the money.
 *
 * ## Skipping it is a supported outcome
 *
 * Payment is **not a gate on anything clinical** (§Q.10 safety rule 6).
 * Leaving this step untouched leaves a valid order, an unpaid invoice and no
 * clinical consequence whatsoever — the laboratory will still draw, run and
 * report it. The step says so in words rather than relying on nobody
 * assuming otherwise (acceptance 6).
 *
 * ## Composed, not reimplemented
 *
 * Raising the invoice is the same `POST /api/v1/invoices { orderId }` the
 * order screen sends — **no amount travels with it**: the invoice takes its
 * subtotal and the order's line discounts from the order itself, in SQL
 * (docs/PHASES.md §15). `PaymentForm` is the invoice screen's own drawer,
 * unchanged, which is also where the exact integer-paise balance check
 * lives.
 *
 * Nothing here decides that money arrived. The invoice is refetched from the
 * API after a payment, so the balance on screen is always one the server
 * computed (docs/PRD.md §15).
 */
export function PaymentStep({
  order,
  patient,
  invoice,
  onRaised,
  onSettled,
}: {
  order: Order;
  patient: Patient | null;
  invoice: Invoice | null;
  onRaised: (invoice: Invoice) => void;
  /** A payment landed; the workspace refetches the invoice. */
  onSettled: () => void;
}) {
  const { can, user } = useAuth();
  const toast = useToast();

  const [raising, setRaising] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);

  const canSeePayments = can("payment:read");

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
      const raised = await apiData<Invoice>("/api/v1/invoices", {
        method: "POST",
        body: { orderId: order.id },
      });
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
      <div className="flex flex-col gap-lg">
        {error ? <Alert tone="error">{error}</Alert> : null}

        <MoneySummary
          caption="What this order comes to"
          rows={[
            { label: "Subtotal", value: formatMoney(order.totalAmount) },
            { label: "Discount", value: formatMoney(order.discountAmount), negative: true },
            { label: "Total", value: formatMoney(order.netAmount), emphasis: true },
          ]}
        />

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
          <p className="text-caption text-ink-muted">
            The laboratory will work this order whether or not it is billed now.
          </p>
        </div>
      </div>
    );
  }

  const owing = isOutstanding(invoice);

  return (
    <div className="flex flex-col gap-lg">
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
        {owing && can("payment:create") ? (
          <Button type="button" variant="primary" onClick={() => setRecording(true)}>
            Record payment
          </Button>
        ) : null}

        <Button
          type="button"
          variant="secondary"
          icon={<Printer aria-hidden="true" className="size-4" />}
          onClick={() => window.print()}
        >
          Print the receipt
        </Button>
      </div>

      {owing ? (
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
        onClose={() => setRecording(false)}
        onRecorded={(payment) => {
          setRecording(false);
          // Only what the server confirmed, and then re-read: this screen
          // never computes a new balance.
          toast.success("Payment recorded", payment.paymentNumber);
          onSettled();
        }}
      />

      <Receipt
        invoice={invoice}
        payments={payments}
        order={order}
        patient={patient}
        tenantName={user?.activeTenant?.tenantCode ?? "Laboratory"}
        branchName={invoice.branch?.name ?? null}
      />
    </div>
  );
}
