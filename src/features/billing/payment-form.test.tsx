// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { halfMoney, subtractMoney } from "@/lib/money";

/**
 * The payment drawer — docs/DESIGN.md §38, docs/PHASES.md §15.
 *
 * Phase 9 is a hard gate on financial calculation and the rule behind it is
 * that **no money arithmetic happens in JavaScript**. The drawer is one of
 * the two sanctioned exceptions, so what is pinned here is the shape of that
 * exception rather than the look of the form:
 *
 * 1. A full payment sends the invoice's own `balanceAmount` **string**,
 *    character for character. Nothing reconstructs it.
 * 2. A part payment sends what was typed, also untouched.
 * 3. Every figure the drawer works out for itself — the half advance, the
 *    balance remaining, the over-balance refusal — is exact in paise.
 * 4. Neither choice is a different request: one `POST /api/v1/payments`.
 */

const writes: { path: string; body: unknown }[] = [];

vi.mock("@/lib/api-client", () => ({
  apiData: (path: string, options?: { method?: string; body?: unknown }) => {
    writes.push({ path, body: options?.body });
    return Promise.resolve({
      id: "pay-1",
      paymentNumber: "PAY-2026-00119",
      amount: (options?.body as { amount: string }).amount,
      method: "CASH",
      status: "COMPLETED",
    });
  },
  ApiError: class extends Error {},
}));

afterEach(() => {
  cleanup();
  writes.length = 0;
});

const invoiceWith = (total: string, paid: string) => ({
  id: "i-1",
  invoiceNumber: "INV-2026-00231",
  branchId: "b-1",
  orderId: "o-1",
  subtotal: total,
  discount: "0.00",
  tax: "0.00",
  total,
  paidAmount: paid,
  balanceAmount: subtractMoney(total, paid),
  status: paid === "0.00" ? ("ISSUED" as const) : ("PARTIALLY_PAID" as const),
  version: 1,
  createdAt: "2026-12-01T04:12:00.000Z",
});

async function openDrawer(invoice: ReturnType<typeof invoiceWith>) {
  const { PaymentForm } = await import("./payment-form");
  render(<PaymentForm open invoice={invoice} onClose={() => {}} onRecorded={() => {}} />);
  return within(screen.getByRole("dialog"));
}

const record = (drawer: ReturnType<typeof within>) =>
  userEvent.click(drawer.getByRole("button", { name: "Record payment" }));

describe("halfMoney", () => {
  it("halves exactly, and rounds the odd paisa down", () => {
    // Down, so a suggested advance is never a paisa over half. The float
    // answers would be 300.5 and 0.505 — one of them unrepresentable.
    expect(halfMoney("600.00")).toBe("300.00");
    expect(halfMoney("601.00")).toBe("300.50");
    expect(halfMoney("1.01")).toBe("0.50");
    expect(halfMoney("0.01")).toBe("0.00");
    // A figure a double cannot hold: 0.1 + 0.2 territory, scaled up.
    expect(halfMoney("8014.07")).toBe("4007.03");
  });
});

describe("the payment drawer", () => {
  it("defaults to full payment and sends the balance string untouched", async () => {
    // The common path at the counter, and the one amount nobody keys.
    const drawer = await openDrawer(invoiceWith("600.00", "0.00"));

    expect(drawer.getByRole("radio", { name: /Full payment/ })).toHaveProperty("checked", true);
    // No input to mis-key in full mode.
    expect(drawer.queryByLabelText(/Amount/)).toBeNull();
    expect(
      drawer.getByText("The whole outstanding balance. This settles the invoice."),
    ).toBeTruthy();

    await record(drawer);

    expect(writes).toEqual([
      { path: "/api/v1/payments", body: { invoiceId: "i-1", amount: "600.00", method: "CASH" } },
    ]);
  });

  it("takes a part payment and says what will still be owed", async () => {
    const drawer = await openDrawer(invoiceWith("600.00", "0.00"));

    await userEvent.click(drawer.getByRole("radio", { name: /Part payment/ }));

    const field = drawer.getByLabelText(/Amount/);
    await userEvent.clear(field);
    await userEvent.type(field, "250.50");

    expect(drawer.getByText("₹349.50 will still be owed after this.")).toBeTruthy();

    await record(drawer);

    // The same one request, carrying the typed string.
    expect(writes).toEqual([
      { path: "/api/v1/payments", body: { invoiceId: "i-1", amount: "250.50", method: "CASH" } },
    ]);
  });

  it("offers the half advance as an exact starting figure, still editable", async () => {
    // An odd balance, so a float would show 300.5 and send "300.5".
    const drawer = await openDrawer(invoiceWith("601.00", "0.00"));

    await userEvent.click(drawer.getByRole("radio", { name: /Part payment/ }));
    await userEvent.click(drawer.getByRole("button", { name: "Half — ₹300.50" }));

    expect(drawer.getByLabelText(/Amount/)).toHaveProperty("value", "300.50");
    expect(drawer.getByText("₹300.50 will still be owed after this.")).toBeTruthy();

    await record(drawer);

    expect(writes[0]?.body).toMatchObject({ amount: "300.50" });
  });

  it("names a part payment of the whole balance as settling it", async () => {
    // Rather than letting the two modes disagree about the same figure.
    const drawer = await openDrawer(invoiceWith("600.00", "0.00"));

    await userEvent.click(drawer.getByRole("radio", { name: /Part payment/ }));
    await userEvent.click(drawer.getByRole("button", { name: "All of it — ₹600.00" }));

    expect(drawer.getByText("That is the whole balance — this settles the invoice.")).toBeTruthy();
  });

  it("refuses more than is owed, exactly", async () => {
    // A courtesy only — the server and a CHECK constraint both refuse it —
    // but a courtesy in floating point would reject valid amounts.
    const drawer = await openDrawer(invoiceWith("600.00", "250.50"));

    await userEvent.click(drawer.getByRole("radio", { name: /Part payment/ }));

    const field = drawer.getByLabelText(/Amount/);
    await userEvent.clear(field);
    await userEvent.type(field, "349.51");

    expect(drawer.getByText("That is more than the ₹349.50 still owed.")).toBeTruthy();
    expect(drawer.getByRole("button", { name: "Record payment" })).toHaveProperty("disabled", true);

    // And the paisa below it is accepted.
    await userEvent.clear(field);
    await userEvent.type(field, "349.50");
    expect(drawer.getByRole("button", { name: "Record payment" })).toHaveProperty(
      "disabled",
      false,
    );

    await record(drawer);
    expect(writes[0]?.body).toMatchObject({ amount: "349.50" });
  });

  it("works from the balance, not the total, on an already part-paid invoice", async () => {
    // `balanceAmount` is generated by PostgreSQL from a SQL sum; taking the
    // rest of the money must not offer the original total again.
    const drawer = await openDrawer(invoiceWith("600.00", "250.50"));

    // Twice over, and that is the assertion: the summary's "Outstanding"
    // and the amount about to be taken are the same figure. The ₹600.00
    // total is on screen too and is not what is offered.
    expect(drawer.getAllByText("₹349.50")).toHaveLength(2);

    await record(drawer);
    expect(writes[0]?.body).toMatchObject({ amount: "349.50" });
  });
});
