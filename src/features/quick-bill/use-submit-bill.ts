"use client";

import { useRef, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { sumMoney, toMinorUnits } from "@/lib/money";
import { planSpecimens } from "@/features/orders/specimen-plan";
import { caseFigures } from "./case-figures";
import type { QuickBillCase } from "./case-state";

/** The three records a quick bill writes, in the order it writes them. */
interface CreatedBill {
  visitId: string;
  orderId: string;
  invoiceId: string;
}

/**
 * Place the order, raise the invoice and take the money — the chain
 * `CaseDetails` used to refuse to run (see its own comment for which four
 * figures that was about).
 *
 * ## What changed, and what did not
 *
 * Two of the four turned out to have a column after all:
 *
 * - **A group's paid and discount** settle an invoice as a whole, same as
 *   `PaymentDetails` already derives "Amount received" as their sum rather
 *   than a second editable figure. So the groups' discounts, plus the
 *   bill's own, become **one** `additionalDiscount` on the invoice
 *   (`CreateInvoiceDto`, exactly the figure `payment-details.tsx` already
 *   shows on the summary as what "would be sent"), and the groups' paid
 *   become **one** payment for their sum. Nothing is attributed per
 *   department inside the money — it never could be — but none of it is
 *   dropped: the invoice's total and the payment's amount are exactly what
 *   the screen displayed.
 * - **The remarks** are the visit's `notes` (`CreateVisitDto.notes`) — a
 *   quick bill writes one visit, and a free-text note on it is exactly what
 *   that column is for.
 *
 * **The collection charge and a group's "sample collected at" still have
 * nowhere to go** — neither a line, a discount, `invoices.tax`, nor any
 * column on the order, visit or invoice. `CaseDetails` still refuses to
 * submit while either is in use, naming which one, rather than silently
 * leaving it off a document the patient is handed.
 */
export function useSubmitBill(): {
  submitting: boolean;
  error: string | null;
  setError: (error: string | null) => void;
  submit: (patientId: string, bill: QuickBillCase) => Promise<CreatedBill | null>;
} {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** One submission per gesture, for the reason `useOrderSelection.place` guards the same way. */
  const inFlight = useRef(false);

  async function submit(patientId: string, bill: QuickBillCase): Promise<CreatedBill | null> {
    const tests = bill.groups.flatMap((group) => group.chosen);

    if (tests.length === 0) {
      setError("Choose at least one investigation before saving.");
      return null;
    }

    // The same refusal `OrderBuilder` shows before placing an order, read
    // off the same pure function — a test needing a specimen and naming no
    // type is not orderable, and the server will refuse the whole order
    // rather than skip it (docs/DATABASE.md §11.1).
    const unconfigured = planSpecimens(tests).unconfigured;
    if (unconfigured.length > 0) {
      setError(
        `${unconfigured.length === 1 ? "This test has" : "These tests have"} no specimen type ` +
          `configured, so ${unconfigured.length === 1 ? "it" : "they"} cannot be ordered: ` +
          `${unconfigured.join(", ")}. Set one under Master data → Tests.`,
      );
      return null;
    }

    if (inFlight.current) return null;
    inFlight.current = true;
    setSubmitting(true);
    setError(null);

    try {
      const visit = await apiData<{ id: string }>("/api/v1/visits", {
        method: "POST",
        body: {
          patientId,
          ...(bill.branchId === "" ? {} : { branchId: bill.branchId }),
          ...(bill.referrerId === "" ? {} : { doctorId: bill.referrerId }),
          ...(bill.remarks.trim() === "" ? {} : { notes: bill.remarks.trim() }),
        },
      });

      const order = await apiData<{ id: string }>("/api/v1/orders", {
        method: "POST",
        body: {
          visitId: visit.id,
          priority: "ROUTINE",
          items: tests.map((test) => ({ testId: test.id })),
        },
      });

      const figures = caseFigures(bill);
      const additionalDiscount = sumMoney([figures.groupDiscount, figures.billDiscount]);

      const invoice = await apiData<{ id: string }>("/api/v1/invoices", {
        method: "POST",
        body: {
          orderId: order.id,
          ...(toMinorUnits(additionalDiscount) === 0n ? {} : { additionalDiscount }),
        },
      });

      // Zero is a bill nothing has been paid against yet, not a payment of
      // nothing — `CreatePaymentDto.amount` must be strictly positive.
      if (toMinorUnits(figures.received) > 0n) {
        await apiData("/api/v1/payments", {
          method: "POST",
          body: { invoiceId: invoice.id, amount: figures.received, method: bill.mode },
        });
      }

      return { visitId: visit.id, orderId: order.id, invoiceId: invoice.id };
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "Could not save this bill. Try again.",
      );
      // Released only here, as `useOrderSelection.place` does it: a bill
      // that saved is a screen about to navigate away from, and a button
      // that re-enabled first could be pressed twice before it does.
      inFlight.current = false;
      setSubmitting(false);
      return null;
    }
  }

  return { submitting, error, setError, submit };
}
