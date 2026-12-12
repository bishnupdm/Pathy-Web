import { describe, expect, it } from "vitest";

import type { Invoice } from "@/features/billing/types";
import type { Sample } from "@/features/samples/types";
import {
  closeDestination,
  hasPayment,
  primaryAction,
  specimenStage,
  tallySpecimens,
} from "./registration-status";

/**
 * Where a finished registration stands — Phase UI-13.6.
 *
 * The matrix the completion panel branches on, tested without rendering
 * anything: three payment states against four specimen states, plus the two
 * states that are not states at all — a read still in flight and a caller
 * who was never allowed to ask.
 *
 * The property that matters most is the one in the middle of the table:
 * **payment never decides whether the clinical work is done**, and the
 * clinical work always outranks the money in the primary action while a tube
 * is still waiting (§Q.10 safety rule 6).
 */

const tube = (status: Sample["status"]): Sample =>
  ({ id: `s-${status}`, barcode: "SMP-1", status }) as Sample;

const invoice = (over: Partial<Invoice>): Invoice =>
  ({
    status: "ISSUED",
    total: "500.00",
    paidAmount: "0.00",
    balanceAmount: "500.00",
    ...over,
  }) as Invoice;

const UNPAID = invoice({});
const PART_PAID = invoice({
  status: "PARTIALLY_PAID",
  paidAmount: "200.00",
  balanceAmount: "300.00",
});
const PAID = invoice({ status: "PAID", paidAmount: "500.00", balanceAmount: "0.00" });

describe("the specimen tally", () => {
  it("counts what is waiting apart from what is drawn", () => {
    const tally = tallySpecimens([tube("PENDING"), tube("COLLECTED"), tube("RECEIVED")]);

    // `RECEIVED` has been drawn — reception is a later step of the same
    // tube's life, not a different kind of outstanding work.
    expect(tally).toEqual({ total: 3, awaiting: 1, drawn: 2, rejected: 0 });
  });

  it("counts a rejection as neither waiting nor drawn", () => {
    // A refused tube is not usable and is not waiting to be drawn; its
    // replacement is a **new** PENDING sample, so an order carries both.
    const tally = tallySpecimens([tube("REJECTED"), tube("PENDING")]);

    expect(tally).toEqual({ total: 2, awaiting: 1, drawn: 0, rejected: 1 });
    expect(specimenStage(tally)).toBe("partial");
  });

  it("names each stage from the tally", () => {
    expect(specimenStage(null)).toBe("unknown");
    expect(specimenStage(tallySpecimens([]))).toBe("none");
    expect(specimenStage(tallySpecimens([tube("PENDING")]))).toBe("awaiting");
    expect(specimenStage(tallySpecimens([tube("PENDING"), tube("COLLECTED")]))).toBe("partial");
    expect(specimenStage(tallySpecimens([tube("COLLECTED"), tube("RECEIVED")]))).toBe("collected");
  });
});

describe("the primary action", () => {
  const act = (
    stage: Parameters<typeof primaryAction>[0]["stage"],
    invoiceState: Invoice | null,
    over: Partial<Parameters<typeof primaryAction>[0]> = {},
  ) =>
    primaryAction({
      stage,
      pending: false,
      canReadSamples: true,
      invoice: invoiceState,
      canTakePayment: true,
      ...over,
    });

  it("leads with collection while a tube is waiting, whatever the money says", () => {
    // The headline rule, across all three payment states: at a pathology
    // desk the next act with a tube outstanding is the collection room.
    for (const money of [null, UNPAID, PART_PAID, PAID]) {
      expect(act("awaiting", money)).toBe("collect");
      expect(act("partial", money)).toBe("collect");
    }
  });

  it("promotes the money only once nothing is waiting to be drawn", () => {
    expect(act("collected", UNPAID)).toBe("pay");
    expect(act("collected", PART_PAID)).toBe("pay");
    // Nothing owed is nothing to collect.
    expect(act("collected", PAID)).toBe("next");
    expect(act("collected", null)).toBe("next");
  });

  it("calls the next patient when neither tubes nor money are outstanding", () => {
    expect(act("none", PAID)).toBe("next");
    expect(act("collected", PAID)).toBe("next");
  });

  it("offers nothing while the specimen read is in flight", () => {
    // Committing early put `Record Payment` in the primary slot and then
    // swapped it for collection underneath the hand reaching for it.
    expect(act("unknown", UNPAID, { pending: true })).toBe("waiting");
    expect(act("awaiting", UNPAID, { pending: true })).toBe("waiting");
  });

  it("does not wait for ever on a read that failed", () => {
    // A failed read is not pending: the specimen section says it could not
    // be read, and the action row still has to offer the work that is left.
    expect(act("unknown", UNPAID, { pending: false })).toBe("pay");
    expect(act("unknown", PAID, { pending: false })).toBe("next");
  });

  it("never offers an action the caller's grants cannot reach", () => {
    // Collection needs `sample:read` — the screen it points at would refuse
    // them — and taking money needs `payment:create`.
    expect(act("awaiting", UNPAID, { canReadSamples: false })).toBe("pay");
    expect(act("awaiting", UNPAID, { canReadSamples: false, canTakePayment: false })).toBe("next");
    expect(act("collected", UNPAID, { canTakePayment: false })).toBe("next");
  });

  it("treats a zero balance as settled even where the status says otherwise", () => {
    // Belt and braces on the server's own figures: `isOutstanding` reads the
    // status, and the comparison reads the generated balance in integer
    // paise. Both have to agree before money is called for.
    expect(act("collected", invoice({ status: "PARTIALLY_PAID", balanceAmount: "0.00" }))).toBe(
      "next",
    );
  });
});

describe("whether a receipt has anything to record", () => {
  it("is false until money has actually arrived", () => {
    // The sheet is titled "Payment receipt". Offering it against an invoice
    // nobody has paid invites somebody to hand a patient a receipt for
    // nothing, and this product has no invoice document to print instead.
    expect(hasPayment(null)).toBe(false);
    expect(hasPayment(UNPAID)).toBe(false);
    expect(hasPayment(PART_PAID)).toBe(true);
    expect(hasPayment(PAID)).toBe(true);
  });

  it("counts a paisa as a payment", () => {
    expect(hasPayment(invoice({ paidAmount: "0.01" }))).toBe(true);
  });
});

describe("where closing a registration lands", () => {
  /** A caller holding exactly these codes. */
  const holder =
    (...codes: string[]) =>
    (code: string) =>
      codes.includes(code);

  it("prefers the list the registration just joined", () => {
    // A visit *is* the registration, and `/visits` is what the nav rail
    // calls that list. No route is invented: all three are already there.
    expect(closeDestination(holder("visit:read", "dashboard:read", "patient:read"))).toBe(
      "/visits",
    );
    expect(closeDestination(holder("visit:read"))).toBe("/visits");
  });

  it("falls back through destinations the caller can actually open", () => {
    // The same rule the panel's other three controls follow: a control that
    // would land on a refusal is not offered as it is.
    expect(closeDestination(holder("dashboard:read", "patient:read"))).toBe("/dashboard");
    // The floor beneath both, and always reachable: the workspace itself is
    // gated on `patient:read`, so a caller who can see the panel can open it.
    expect(closeDestination(holder("patient:read"))).toBe("/patients");
    expect(closeDestination(holder())).toBe("/patients");
  });
});
