"use client";

import { toMinorUnits } from "@/lib/money";
import { isOutstanding } from "@/features/billing/types";
import type { Invoice } from "@/features/billing/types";
import type { Sample } from "@/features/samples/types";

/**
 * Where a finished registration stands, as four independent facts —
 * Phase UI-13.6.
 *
 * ## Why four, and never one
 *
 * A registration is complete when the order exists. The order is confirmed
 * when the server says so. The specimens are outstanding until somebody
 * draws them. The money is outstanding until somebody pays. **None of these
 * four implies another**, and the screen that collapses them into one
 * "status" is the screen that tells a receptionist an unpaid order is
 * incomplete — which is exactly what safety rule 6 forbids (§Q.10): payment
 * gates nothing clinical, and a laboratory draws, runs and reports an unpaid
 * order like any other.
 *
 * Deriving them here rather than in the panel keeps that rule testable
 * without rendering anything.
 */

/** How many of an order's specimens are where. */
export interface SpecimenTally {
  total: number;
  /** Planned, nothing drawn yet — `PENDING`. */
  awaiting: number;
  /** Drawn, whether or not the laboratory has received it yet. */
  drawn: number;
  /**
   * Refused after collection.
   *
   * Counted apart from both: a rejected tube is neither waiting to be drawn
   * nor usable, and its replacement is a **new** `PENDING` sample, so an
   * order can carry both at once.
   */
  rejected: number;
}

export function tallySpecimens(samples: readonly Sample[]): SpecimenTally {
  return {
    total: samples.length,
    awaiting: samples.filter((sample) => sample.status === "PENDING").length,
    drawn: samples.filter((sample) => sample.status === "COLLECTED" || sample.status === "RECEIVED")
      .length,
    rejected: samples.filter((sample) => sample.status === "REJECTED").length,
  };
}

/**
 * The specimen half of the registration, in one word.
 *
 * `unknown` is not a hedge — it is the honest answer for a caller without
 * `sample:read`, who cannot be told how many tubes exist because the screen
 * never asked. Guessing from the catalogue would be a different claim: what
 * the order *needs*, not what the laboratory *holds*.
 */
export type SpecimenStage = "unknown" | "none" | "awaiting" | "partial" | "collected";

export function specimenStage(tally: SpecimenTally | null): SpecimenStage {
  if (tally === null) return "unknown";
  if (tally.total === 0) return "none";
  if (tally.awaiting === tally.total) return "awaiting";
  if (tally.awaiting === 0) return "collected";
  return "partial";
}

export const SPECIMEN_STAGE_LABEL: Record<Exclude<SpecimenStage, "unknown">, string> = {
  none: "None required",
  awaiting: "Awaiting collection",
  partial: "Partially collected",
  collected: "Collected",
};

/**
 * What the counter does next.
 *
 * The one UX decision this module exists for. A pathology front desk's next
 * operational act, with tubes outstanding, is to get the patient to the
 * collection room — not to settle a balance. So **collection outranks
 * money** whenever a specimen is still waiting, and the money stays one
 * click away rather than in the brightest control on the screen.
 *
 * Once nothing is waiting to be drawn, the next act is whichever of the
 * remaining two is real: take the money if any is owed and this caller may
 * take it, otherwise call the next patient.
 */
export type PrimaryAction = "waiting" | "collect" | "pay" | "next";

export function primaryAction({
  stage,
  pending,
  canReadSamples,
  invoice,
  canTakePayment,
}: {
  stage: SpecimenStage;
  /**
   * The specimen read is still in flight.
   *
   * Without this the panel committed to a primary action before it knew
   * whether a tube was waiting — and with an unpaid invoice that meant
   * `Record Payment` for as long as the request took, then a swap to
   * `Go to Sample Collection` underneath whoever was reaching for it. A
   * control that moves is worse than one that arrives a moment late, so
   * **nothing** is offered until the answer is in. A read that *failed* is
   * not pending: it falls through to the money or the next patient, because
   * the specimen section already says it could not be read.
   */
  pending: boolean;
  canReadSamples: boolean;
  invoice: Invoice | null;
  canTakePayment: boolean;
}): PrimaryAction {
  if (pending) return "waiting";

  // Collection is only offerable to somebody who can open that screen at
  // all; without the grant the link would land on a refusal.
  if (canReadSamples && (stage === "awaiting" || stage === "partial")) return "collect";

  const owing =
    invoice !== null && isOutstanding(invoice) && toMinorUnits(invoice.balanceAmount) > 0n;

  return owing && canTakePayment ? "pay" : "next";
}

/**
 * Where **Close Registration** lands — Phase UI-13.7.
 *
 * Closing is the counter's fourth outcome, and the one the panel had no
 * control for: the patient has been registered, the tubes are somebody
 * else's job, the money is settled or deliberately not, and the receptionist
 * is simply done with this person. It is **not** `Start another
 * registration`, which clears the counter and stays here for the next
 * walk-in — somebody closing has finished for the moment and wants the
 * screen they started the day on.
 *
 * It writes nothing. Every record stands exactly as it is; a registration is
 * never deleted, cancelled or reversed by leaving the screen that made it,
 * and nothing here collects a specimen or records a payment on the way out
 * (§Q.10 safety rule 6).
 *
 * ## Why this is a function and not a constant
 *
 * The destination has to be a route this caller can actually open, or the
 * control lands on a refusal — the same rule the panel's other three follow.
 * So it is the first existing destination the caller holds a grant for, in
 * the order a front desk would want them:
 *
 * - **`/visits`** — the branch's working day, which is the list the
 *   registration just joined. The honest "registration list" in this
 *   product: a visit *is* the registration, and the nav rail calls it Visits.
 * - **`/dashboard`** — what is waiting across the branch, for somebody who
 *   oversees it rather than works the counter.
 * - **`/patients`** — the floor beneath both. Always reachable: the
 *   registration workspace itself is gated on `patient:read`, so a caller
 *   who got far enough to see this panel can open it.
 *
 * No route is invented and none is added: all three are in
 * `components/shell/nav-items.ts` already.
 */
export function closeDestination(can: (permission: string) => boolean): string {
  if (can("visit:read")) return "/visits";
  if (can("dashboard:read")) return "/dashboard";
  return "/patients";
}

/**
 * Whether a payment has actually been recorded against this invoice.
 *
 * What the printable sheet is *for*: it is titled "Payment receipt" and it
 * records money received. Offering it against an invoice nobody has paid
 * invites somebody to hand a patient a receipt for nothing — and this
 * product has no invoice document to print instead (a server-rendered one is
 * class-B item B-18). The comparison is in integer paise through `bigint`,
 * never a parse to `number` (docs/DATABASE.md §2).
 */
export function hasPayment(invoice: Invoice | null): boolean {
  return invoice !== null && toMinorUnits(invoice.paidAmount) > 0n;
}
