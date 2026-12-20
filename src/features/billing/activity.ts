import type { Invoice, Payment } from "./types";

/**
 * What has happened to this bill
 * (docs/UI_IMPLEMENTATION_PLAN.md §T.4 note 1).
 *
 * ## This is not an audit trail, and must not become one
 *
 * There is no audit table in this system. `docs/PHASES.md` §26 (Phase 16)
 * owns the system audit trail, register item **B-16** says in terms "not a
 * new gap — do not pre-empt it", and §F.26 says the same thing again. A
 * panel here that claimed to show who did what to this invoice would be
 * building Phase 16 inside a billing screen.
 *
 * So this derives a timeline from **records the system already keeps** —
 * the invoice row and its payment rows — exactly as the sample timeline and
 * the result version history do, which §F.26 names as per-record audit that
 * is already visible and must be preserved.
 *
 * The consequence has to be stated on the screen, not just here: it shows
 * what happened to the **money**, and nothing else. It does not show who
 * looked at the bill, who printed it, who edited the patient, or an action
 * that left no row behind. A feed that implied otherwise would be the
 * dishonest version of this, which §P's honesty rule forbids.
 *
 * ## Every entry is anchored to a record, or it has no time
 *
 * A payment carries `paidAt`, which is when the money changed hands.
 *
 * A **void** has no column of its own, but a payment is never edited — it
 * is recorded once and thereafter only reversed (`Payment` says so in the
 * entity) — so `updatedAt` on a `VOIDED` row is the moment it was voided
 * and nothing else.
 *
 * A **cancellation** gets no time, deliberately. `invoices.updated_at`
 * moves whenever `paid_amount` is rewritten, so it is not the cancellation
 * time, and printing it as though it were would be a fabricated fact about
 * a financial record. The event is shown without one.
 */
export interface BillActivity {
  id: string;
  /** What happened, in the laboratory's words. */
  title: string;
  /** The record it is derived from, named so the reader can check it. */
  detail: string;
  /** ISO, or null where no record states one — see the note on cancellation. */
  at: string | null;
  tone: "neutral" | "success" | "warning";
}

export function billActivity(
  invoice: Invoice,
  payments: readonly Payment[],
): readonly BillActivity[] {
  const entries: BillActivity[] = [
    {
      id: `${invoice.id}-raised`,
      title: "Bill raised",
      detail: invoice.invoiceNumber,
      at: invoice.createdAt,
      tone: "neutral",
    },
  ];

  for (const payment of payments) {
    entries.push({
      id: `${payment.id}-received`,
      title: "Payment received",
      detail: [payment.paymentNumber, payment.createdByUser?.name]
        .filter((part): part is string => Boolean(part))
        .join(" · "),
      at: payment.paidAt,
      tone: "success",
    });

    if (payment.status === "VOIDED") {
      entries.push({
        id: `${payment.id}-voided`,
        title: "Payment voided",
        detail: payment.paymentNumber,
        // A payment row changes for exactly one reason after it is written.
        at: payment.updatedAt ?? null,
        tone: "warning",
      });
    }
  }

  if (invoice.status === "CANCELLED") {
    entries.push({
      id: `${invoice.id}-cancelled`,
      title: "Bill cancelled",
      detail: invoice.invoiceNumber,
      // No record states when. See the note above — a plausible-looking
      // timestamp would be a fabricated one.
      at: null,
      tone: "warning",
    });
  }

  /*
   * Newest first, with undated entries at the head.
   *
   * A cancellation is the last thing that can happen to a bill, so putting
   * the one entry with no time at the top is both true and the order a
   * reader expects — not a sorting accident.
   */
  return entries.sort((left, right) => {
    if (left.at === null) return -1;
    if (right.at === null) return 1;
    return right.at.localeCompare(left.at);
  });
}
