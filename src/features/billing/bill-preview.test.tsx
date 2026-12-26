// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

import { BillPreview } from "./bill-preview";
import { billActivity } from "./activity";
import type { BillDocument } from "./bill-document";
import type { Invoice, Payment } from "./types";

/**
 * The bill preview and the activity it sits beside
 * (docs/UI_IMPLEMENTATION_PLAN.md §T.5, §T.6, §T.7).
 *
 * ## What is pinned here
 *
 * 1. **The browser composes nothing.** Every figure and the amount in words
 *    are printed exactly as the server resolved them. A test that computed
 *    an expectation would be writing the arithmetic this screen must not
 *    have.
 * 2. **A package's contained tests carry no amount**, so nothing on the
 *    paper can be read as charging for them twice.
 * 3. **The activity feed is derived, not audited.** It shows what happened
 *    to the money, a cancellation carries no invented timestamp, and
 *    nothing claims to know who looked at anything (§T.4 note 1, B-16).
 */

const document: BillDocument = {
  branch: {
    name: "Durga Pathology Lab",
    address: "12 Station Road",
    phone: "+91 9606488797",
    email: null,
    letterhead: null,
    footer: null,
  },
  patient: {
    name: "Bishnupada Maity",
    code: "PAT-2026-01001",
    gender: "MALE",
    age: "28 y",
    ageIsEstimated: false,
    phone: "8847866050",
  },
  bill: { number: "INV-2026-01001", raisedAt: "2026-12-19T11:58:00.000Z", status: "PAID" },
  order: {
    number: "ORD-2026-01001",
    placedAt: "2026-12-19T11:50:00.000Z",
    referringDoctor: null,
    visitNumber: "VIS-2026-01001",
  },
  lines: [
    {
      serial: 1,
      label: "Health Panel",
      isPackage: true,
      included: false,
      price: "600.00",
      discount: "0.00",
      netAmount: "600.00",
      cancelled: false,
      departmentName: null,
    },
    {
      serial: 1,
      label: "Complete Blood Count",
      isPackage: false,
      included: true,
      price: "0.00",
      discount: "0.00",
      netAmount: "0.00",
      cancelled: false,
      departmentName: null,
    },
    {
      serial: 2,
      label: "Anti-HBc",
      isPackage: false,
      included: false,
      price: "100.00",
      discount: "0.00",
      netAmount: "100.00",
      cancelled: false,
      departmentName: null,
    },
  ],
  departments: [],
  totals: {
    subtotal: "700.00",
    discount: "0.00",
    tax: "0.00",
    total: "700.00",
    paid: "700.00",
    balance: "0.00",
    totalInWords: "Seven hundred rupees only",
    paidInWords: "Seven hundred rupees only",
  },
  payments: [
    {
      number: "PAY-2026-01001",
      amount: "700.00",
      method: "Cash",
      reference: null,
      paidAt: "2026-12-19T11:58:00.000Z",
      receivedBy: "Bishnupada Maity",
      voided: false,
    },
  ],
  generatedAt: "2026-12-19T12:00:00.000Z",
  watermark: null,
};

afterEach(cleanup);

describe("the bill preview", () => {
  it("prints the words the server wrote, not words it composed", () => {
    render(<BillPreview document={document} />);

    // Verbatim. If the browser ever starts writing these, this is the
    // assertion that notices — the sentence would stop matching the one
    // `amountInWords` produced on the server.
    expect(screen.getByText("Seven hundred rupees only")).toBeTruthy();
  });

  it("gives a package's contained tests no amount", () => {
    render(<BillPreview document={document} />);

    const included = screen.getByText("Complete Blood Count").closest("tr");
    expect(included).toBeTruthy();
    expect(within(included as HTMLElement).getByText("included")).toBeTruthy();

    // The charge above it carries the money, once.
    const charge = screen.getByText(/Health Panel/).closest("tr");
    expect(within(charge as HTMLElement).getByText("₹600.00")).toBeTruthy();
  });

  it("carries the bill number as a barcode and as readable digits", () => {
    render(<BillPreview document={document} />);

    expect(screen.getByRole("img", { name: "Bill number INV-2026-01001" })).toBeTruthy();
    expect(screen.getByText("INV-2026-01001")).toBeTruthy();
  });

  it("lists full prices, so the list adds up to the subtotal", () => {
    const [line] = document.lines;
    render(
      <BillPreview
        document={{
          ...document,
          lines: [{ ...line!, price: "650.00", discount: "50.00", netAmount: "600.00" }],
          totals: { ...document.totals, subtotal: "650.00", discount: "50.00", total: "600.00" },
        }}
      />,
    );

    // Once on the line, once as the subtotal.
    expect(screen.getAllByText("₹650.00")).toHaveLength(2);
  });

  it("omits a zero discount and a zero tax, and never the balance", () => {
    render(<BillPreview document={document} />);

    expect(screen.queryByText("Discount")).toBeNull();
    expect(screen.queryByText("Tax")).toBeNull();
    // Zero, and still printed: it is the figure the document is for.
    expect(screen.getByText("Balance due")).toBeTruthy();
  });

  it("says a cancelled bill is cancelled, in a way a photocopy keeps", () => {
    render(<BillPreview document={{ ...document, watermark: "CANCELLED" }} />);

    expect(screen.getByText("CANCELLED")).toBeTruthy();
  });

  it("says the bill is not the report", () => {
    render(<BillPreview document={document} />);

    // Cheaper than the phone call that follows when it is left unsaid.
    expect(screen.getByText(/issued separately as a laboratory report/)).toBeTruthy();
  });
});

const invoice = {
  id: "i-1",
  invoiceNumber: "INV-2026-01001",
  createdAt: "2026-12-19T11:50:00.000Z",
  status: "PAID",
} as Invoice;

const received = {
  id: "pay-1",
  paymentNumber: "PAY-2026-01001",
  status: "COMPLETED",
  paidAt: "2026-12-19T11:58:00.000Z",
  createdByUser: { id: "u-1", name: "Asha" },
} as Payment;

describe("the activity it sits beside", () => {
  it("names the money events, newest first", () => {
    const entries = billActivity(invoice, [received]);

    expect(entries.map((entry) => entry.title)).toEqual(["Payment received", "Bill raised"]);
    expect(entries[0]?.detail).toContain("Asha");
  });

  it("shows a void as its own event, timed from the row it changed", () => {
    const voided = {
      ...received,
      status: "VOIDED",
      updatedAt: "2026-12-19T12:30:00.000Z",
    } as Payment;

    const entries = billActivity(invoice, [voided]);

    // A payment is written once and thereafter only reversed, so
    // `updatedAt` on a voided row is the void and nothing else.
    const event = entries.find((entry) => entry.title === "Payment voided");
    expect(event?.at).toBe("2026-12-19T12:30:00.000Z");
  });

  it("gives a cancellation no timestamp, because no record states one", () => {
    const entries = billActivity({ ...invoice, status: "CANCELLED" }, []);
    const event = entries.find((entry) => entry.title === "Bill cancelled");

    // `invoices.updated_at` moves whenever `paid_amount` is rewritten, so
    // it is not the cancellation time. A plausible-looking timestamp on a
    // financial record would be a fabricated fact (§T.4 note 1).
    expect(event).toBeTruthy();
    expect(event?.at).toBeNull();
  });

  it("derives only from records it has, and invents no others", () => {
    // B-16: Phase 16 owns the system audit trail and this must not
    // pre-empt it. Three records in — one invoice and two payments — and
    // five entries out, every one of them an event those rows state.
    // Nothing about who viewed, printed or edited anything.
    const entries = billActivity({ ...invoice, status: "CANCELLED" }, [
      received,
      {
        ...received,
        id: "pay-2",
        status: "VOIDED",
        updatedAt: "2026-12-19T12:30:00.000Z",
      } as Payment,
    ]);

    expect(entries).toHaveLength(5);
    expect(entries.every((entry) => /raised|received|voided|cancelled/i.test(entry.title))).toBe(
      true,
    );
  });
});
