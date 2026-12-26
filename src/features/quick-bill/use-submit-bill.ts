"use client";

import { useRef, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { toMinorUnits } from "@/lib/money";
import { mintEventId } from "@/features/samples/transition";
import { caseFigures } from "./case-figures";
import type { QuickBillCase } from "./case-state";

/** The four records a bill is, in the order each needs the one before. */
export type BillStep = "visit" | "order" | "invoice" | "payment";

/**
 * Whether a refusal proves nothing was written.
 *
 * A 4xx is the server declining. Anything else — a dropped connection, a
 * gateway timeout — may have been stored before the answer was lost.
 */
export function nothingWasSaved(caught: unknown): boolean {
  return caught instanceof ApiError && caught.status < 500;
}

export interface SubmitBill {
  /** Steps that are saved, or may be. Their boxes can no longer change. */
  sent: ReadonlySet<BillStep>;
  /** The bill, once it exists — even if its payment did not go through. */
  invoiceId: string | null;
  /** Save whatever is not saved yet. Returns the bill, or why it stopped. */
  submit: (
    patientId: string,
    bill: QuickBillCase,
  ) => Promise<{ invoiceId: string } | { error: string }>;
}

/**
 * Visit → order → invoice → payment, resumable.
 *
 * ## One press or five, one bill
 *
 * The four writes are four requests, so any of them can fail with the ones
 * before it already stored. Each record's id is minted here once per sheet
 * and re-sent on every attempt: the server returns the record an id already
 * names instead of creating a second, so pressing Create again finishes the
 * same bill.
 *
 * That only holds while what is re-sent is what was sent. `sent` therefore
 * names every step whose contents may be stored, and the sheet locks those
 * boxes — a test added after the order was saved would otherwise look billed
 * and not be. A step the server **refused** is not in it, so it can be
 * corrected.
 */
export function useSubmitBill(): SubmitBill {
  const [ids] = useState(() => ({
    visit: mintEventId(),
    order: mintEventId(),
    invoice: mintEventId(),
    payment: mintEventId(),
  }));
  const [sent, setSent] = useState<ReadonlySet<BillStep>>(new Set());
  const [invoiceId, setInvoiceId] = useState<string | null>(null);
  /** Steps the server confirmed; not asked for again. */
  const done = useRef<Set<BillStep>>(new Set());

  async function save(step: BillStep, path: string, body: Record<string, unknown>): Promise<void> {
    if (done.current.has(step)) return;

    try {
      await apiData(path, { method: "POST", body: { id: ids[step], ...body } });
      done.current.add(step);
      setSent((current) => new Set(current).add(step));
    } catch (caught) {
      if (!nothingWasSaved(caught)) setSent((current) => new Set(current).add(step));
      throw caught;
    }
  }

  async function submit(
    patientId: string,
    bill: QuickBillCase,
  ): Promise<{ invoiceId: string } | { error: string }> {
    const figures = caseFigures(bill);

    try {
      await save("visit", "/api/v1/visits", {
        patientId,
        ...(bill.branchId === "" ? {} : { branchId: bill.branchId }),
        ...(bill.referrerId === "" ? {} : { doctorId: bill.referrerId }),
        ...(bill.remarks.trim() === "" ? {} : { notes: bill.remarks.trim() }),
      });

      await save("order", "/api/v1/orders", {
        visitId: ids.visit,
        priority: bill.priority,
        items: bill.chosen.map((choice) =>
          choice.kind === "test" ? { testId: choice.item.id } : { packageId: choice.item.id },
        ),
      });

      await save("invoice", "/api/v1/invoices", {
        orderId: ids.order,
        ...(toMinorUnits(figures.discount) === 0n ? {} : { additionalDiscount: figures.discount }),
      });
      setInvoiceId(ids.invoice);

      // Zero is a bill nothing has been paid against yet, not a payment of
      // nothing: the server requires a strictly positive amount.
      if (toMinorUnits(figures.received) > 0n) {
        await save("payment", "/api/v1/payments", {
          invoiceId: ids.invoice,
          amount: figures.received,
          method: bill.mode,
        });
      }

      return { invoiceId: ids.invoice };
    } catch (caught) {
      return {
        error:
          caught instanceof ApiError
            ? caught.message
            : "Could not reach the server. Check the connection.",
      };
    }
  }

  return { sent, invoiceId, submit };
}
