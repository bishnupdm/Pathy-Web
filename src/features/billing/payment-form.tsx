"use client";

import { useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { formatMoney, toMinorUnits } from "@/lib/money";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { SelectField, TextField } from "@/components/ui/field";
import { MoneySummary } from "@/components/ui/money-summary";
import { METHOD_LABEL, PAYMENT_METHODS } from "./types";
import type { Invoice, Payment, PaymentMethod } from "./types";

/** The same shape the API validates: positive, at most two decimal places. */
const AMOUNT_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;

/**
 * Record a payment — docs/DESIGN.md §38.
 *
 * The fields the design names, in the order it names them: amount, method,
 * reference. The amount is pre-filled with the whole outstanding balance,
 * because settling in full is what usually happens at the counter and
 * retyping a figure already on screen is a way to key it wrong.
 *
 * ## This screen does not decide anything
 *
 * Settlement is server-authoritative without exception (docs/PRD.md §15,
 * docs/PHASES.md §15). Nothing here marks an invoice paid, computes a new
 * balance, or reports success before the server has said so — the drawer
 * closes on the response and the caller reloads the invoice from the API.
 * An offline client may show a provisional balance; it may not conclude that
 * money has been received.
 *
 * ## The one comparison is exact
 *
 * Checking the amount against the balance before sending is a courtesy —
 * the server refuses an overpayment regardless, and a CHECK constraint
 * refuses it beneath that. But a courtesy done in floating point would
 * reject valid amounts, so the comparison goes through integer paise via
 * `bigint` (`lib/money.ts`), never a JavaScript number.
 */
export function PaymentForm({
  open,
  invoice,
  onClose,
  onRecorded,
}: {
  open: boolean;
  invoice: Invoice;
  onClose: () => void;
  onRecorded: (payment: Payment) => void;
}) {
  const [amount, setAmount] = useState(invoice.balanceAmount);
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  /**
   * Fresh fields each time the drawer opens.
   *
   * Adjusted during render rather than in an effect, which would paint the
   * previous balance for a frame before correcting it.
   */
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setAmount(invoice.balanceAmount);
      setMethod("CASH");
      setReference("");
      setError(null);
    }
  }

  /** Local validation only — the server is still the authority on both. */
  const typed = amount.trim();
  const wellFormed = AMOUNT_PATTERN.test(typed);
  const minor = wellFormed ? toMinorUnits(typed) : 0n;
  const overBalance = wellFormed && minor > toMinorUnits(invoice.balanceAmount);
  const problem = !wellFormed
    ? typed === ""
      ? null
      : "Enter an amount with at most two decimal places."
    : minor <= 0n
      ? "Enter an amount greater than zero."
      : overBalance
        ? `That is more than the ${formatMoney(invoice.balanceAmount)} still owed.`
        : null;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (problem) return;

    setSaving(true);
    setError(null);

    try {
      const payment = await apiData<Payment>("/api/v1/payments", {
        method: "POST",
        body: {
          invoiceId: invoice.id,
          // The amount is sent as the string it was typed as. Nothing parses
          // it on the way out (docs/DATABASE.md §2).
          amount: typed,
          method,
          ...(reference.trim() ? { reference: reference.trim() } : {}),
        },
      });
      onRecorded(payment);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Could not record the payment. Reload the invoice and try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer
      open={open}
      title="Record payment"
      onClose={onClose}
      footer={
        <>
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          {/* Disabled while in flight — docs/DESIGN.md §80. */}
          <Button
            type="submit"
            form="payment-form"
            variant="primary"
            loading={saving}
            loadingLabel="Recording…"
            disabled={problem !== null || typed === ""}
          >
            Record payment
          </Button>
        </>
      }
    >
      <form
        id="payment-form"
        onSubmit={(event) => void submit(event)}
        noValidate
        className="flex flex-col gap-lg"
      >
        {error ? <Alert tone="error">{error}</Alert> : null}

        <div>
          <p className="text-caption text-ink-muted">Invoice</p>
          <p className="font-mono text-body text-ink">{invoice.invoiceNumber}</p>
        </div>

        {/* What is owed, in the same component the invoice screen uses, so
            the figure on the drawer and the figure behind it cannot be
            formatted two different ways. Both are server decimal strings. */}
        <MoneySummary
          caption="Invoice balance"
          rows={[
            { label: "Invoice total", value: formatMoney(invoice.total) },
            { label: "Already paid", value: formatMoney(invoice.paidAmount) },
            { label: "Outstanding", value: formatMoney(invoice.balanceAmount), emphasis: true },
          ]}
        />

        <TextField
          label="Amount"
          required
          inputMode="decimal"
          value={amount}
          error={problem ?? undefined}
          hint={problem ? undefined : "Pre-filled with the full balance."}
          onChange={(event) => setAmount(event.target.value)}
        />

        <SelectField
          label="Method"
          required
          value={method}
          onChange={(event) => setMethod(event.target.value as PaymentMethod)}
        >
          {PAYMENT_METHODS.map((value) => (
            <option key={value} value={value}>
              {METHOD_LABEL[value]}
            </option>
          ))}
        </SelectField>

        <TextField
          label="Reference"
          hint="A UPI reference, card approval code or cheque number."
          value={reference}
          onChange={(event) => setReference(event.target.value)}
        />
      </form>
    </Drawer>
  );
}
