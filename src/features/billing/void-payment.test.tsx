// @vitest-environment jsdom

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { sumMoney } from "@/lib/money";

/**
 * Voiding a payment, on the invoice screen (PRA-004).
 *
 * It used to fire the moment the row's button was pressed: no confirmation,
 * no statement of consequence, and the invoice's balance moved underneath
 * the reader. It is the one irreversible act on this screen — there is no
 * un-void endpoint, and `BillingService.voidPayment` is terminal — and it
 * was the only destructive action in the application without a guard, while
 * release, verify, reject, amend, cancel and retire all have one.
 *
 * What is pinned here is the guard, not the look:
 *
 * 1. Pressing **Void** sends nothing.
 * 2. Cancelling sends nothing.
 * 3. Confirming sends exactly one `POST`, however many times it is pressed.
 * 4. The figures shown are the invoice's own authoritative ones, added in
 *    paise — never a float, never a re-derived total.
 * 5. A refusal stays in the dialog, with the invoice still behind it.
 */

const VOID_PATH = "/api/v1/payments/pay-1/void";

const posts: string[] = [];
const bodies: unknown[] = [];
/** Set by a test that wants the void to be refused. */
let refuseWith: string | null = null;
/** Set by a test that wants to keep the request pending. */
let holdRequest: Promise<void> | null = null;

class FakeApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApiError";
  }
}

const invoice = {
  id: "i-1",
  invoiceNumber: "INV-2026-00231",
  branchId: "b-1",
  orderId: "o-1",
  subtotal: "1150.00",
  discount: "0.00",
  tax: "0.00",
  total: "1150.00",
  paidAmount: "500.00",
  // The server's generated column. Nothing in the browser recomputes it.
  balanceAmount: "650.00",
  status: "PARTIALLY_PAID" as const,
  version: 1,
  createdAt: "2026-12-12T04:12:00.000Z",
  branch: { id: "b-1", name: "Andheri" },
  order: { id: "o-1", orderNumber: "ORD-2026-00891", patient: null },
};

const payment = {
  id: "pay-1",
  invoiceId: "i-1",
  branchId: "b-1",
  paymentNumber: "PAY-2026-00119",
  amount: "500.00",
  method: "CASH" as const,
  status: "COMPLETED" as const,
  reference: null,
  paidAt: "2026-12-12T04:44:00.000Z",
};

/**
 * The bill document the screen renders its preview from
 * (docs/UI_IMPLEMENTATION_PLAN.md §T.5).
 *
 * Here so the mock answers `/bill` with something of the right shape. It is
 * scaffolding for these cases rather than their subject: what is pinned
 * below is the void guard, and the document only has to exist for the page
 * to mount. Its figures are the invoice's own, because the server resolves
 * both from the same rows.
 */
const billDocument = {
  branch: {
    name: "Andheri",
    address: null,
    phone: null,
    email: null,
    letterhead: null,
    footer: null,
  },
  patient: {
    name: "Ramesh Kumar",
    code: "PAT-2026-00044",
    gender: "MALE",
    age: "41 y",
    ageIsEstimated: false,
    phone: null,
  },
  bill: {
    number: "INV-2026-00231",
    raisedAt: "2026-12-12T04:12:00.000Z",
    status: "PARTIALLY_PAID",
  },
  order: {
    number: "ORD-2026-00891",
    placedAt: "2026-12-12T04:00:00.000Z",
    referringDoctor: null,
    visitNumber: null,
  },
  lines: [],
  departments: [],
  totals: {
    subtotal: "1150.00",
    discount: "0.00",
    tax: "0.00",
    total: "1150.00",
    paid: "500.00",
    balance: "650.00",
    totalInWords: "One thousand one hundred and fifty rupees only",
    paidInWords: "Five hundred rupees only",
  },
  payments: [],
  generatedAt: "2026-12-12T05:00:00.000Z",
  watermark: null,
};

vi.mock("@/lib/api-client", () => ({
  ApiError: FakeApiError,
  apiData: (path: string, options?: { method?: string; body?: unknown }) => {
    if (options?.method === "POST") {
      posts.push(path);
      bodies.push(options.body);
      const settle = () =>
        refuseWith === null ? Promise.resolve({}) : Promise.reject(new FakeApiError(refuseWith));
      return holdRequest === null ? settle() : holdRequest.then(settle);
    }
    return Promise.resolve({});
  },
  apiRequest: (path: string) => {
    if (path.endsWith("/payments")) return Promise.resolve({ data: [payment] });
    // Before the generic invoice branch: `/invoices/:id/bill` starts with
    // the same prefix, and answering it with the invoice would hand the
    // preview a shape it is not.
    if (path.endsWith("/bill")) return Promise.resolve({ data: billDocument });
    if (path.startsWith("/api/v1/invoices/")) return Promise.resolve({ data: invoice });
    if (path === "/api/v1/orders/o-1") {
      return Promise.resolve({ data: { id: "o-1", items: [] } });
    }
    return Promise.resolve({ data: [] });
  },
  apiBlob: () => Promise.resolve(new Blob()),
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: () => true, user: { email: "a@lab.test" } }),
}));

const toasts: string[] = [];
vi.mock("@/lib/use-toast", () => ({
  useToast: () => ({
    show: () => "",
    success: (message: string) => {
      toasts.push(message);
      return "";
    },
    error: () => "",
    dismiss: () => {},
  }),
}));

beforeEach(() => {
  posts.length = 0;
  bodies.length = 0;
  toasts.length = 0;
  refuseWith = null;
  holdRequest = null;
});

afterEach(cleanup);

async function openInvoice() {
  const { default: InvoiceDetailPage } = await import("@/app/(app)/billing/[invoiceId]/page");

  // Stable across renders: `use()` suspends on the promise it is handed, and
  // a fresh one per render would suspend for ever.
  const params = Promise.resolve({ invoiceId: "i-1" });

  // Awaited, because `use()` suspends on first render and the flush that
  // follows is what mounts the screen.
  await act(async () => {
    render(
      <Suspense fallback={null}>
        <InvoiceDetailPage params={params} />
      </Suspense>,
    );
  });

  // The payment history is what carries the Void control.
  //
  // `findAllBy`, because the receipt number now appears twice on this
  // screen: once in the transaction table and once in the activity
  // timeline beside it (§T.6). Both are deliberate — the table answers
  // "what came in" and the timeline answers "what happened" — so this
  // waits for the number rather than asserting it is unique.
  await screen.findAllByText("PAY-2026-00119");
}

const voidButton = () => screen.getByRole("button", { name: "Void payment PAY-2026-00119" });
const giveReason = () => userEvent.type(dialog().getByLabelText(/Reason/), "Entered twice");
const dialog = () => within(screen.getByRole("alertdialog"));

describe("voiding a payment", () => {
  it("sends nothing when Void is pressed — it only opens the decision", async () => {
    await openInvoice();
    await userEvent.click(voidButton());

    expect(posts).toEqual([]);
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });

  it("states the amount, when it was taken, and that it is not deleted", async () => {
    await openInvoice();
    await userEvent.click(voidButton());

    const consequence = dialog().getByText(/will stop counting towards this bill/);
    expect(consequence.textContent).toContain("₹500.00");
    expect(dialog().getByText(/stays in the history marked/).textContent).toContain("Voided");
    expect(dialog().getByText(/cannot be undone/)).toBeTruthy();
  });

  it("shows the balance that will follow, from the invoice's own figures", async () => {
    await openInvoice();
    await userEvent.click(voidButton());

    const rows = within(dialog().getByLabelText("What this bill will owe"))
      .getAllByRole("definition")
      .map((row) => row.textContent);

    // 650.00 owed now, plus the 500.00 being withdrawn.
    expect(rows).toEqual(["₹650.00", "₹500.00", "₹1,150.00"]);
    // The same answer the money helper gives in paise — no float anywhere.
    expect(sumMoney(["650.00", "500.00"])).toBe("1150.00");
  });

  it("sends nothing when the decision is declined", async () => {
    await openInvoice();
    await userEvent.click(voidButton());
    await userEvent.click(dialog().getByRole("button", { name: "Keep it" }));

    expect(posts).toEqual([]);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("cannot be confirmed until a reason is given", async () => {
    await openInvoice();
    await userEvent.click(voidButton());
    const confirm = dialog().getByRole("button", { name: "Void payment" }) as HTMLButtonElement;

    expect(confirm.disabled).toBe(true);
    await giveReason();
    expect(confirm.disabled).toBe(false);
  });

  it("sends exactly one void when confirmed", async () => {
    await openInvoice();
    await userEvent.click(voidButton());
    await giveReason();
    await userEvent.click(dialog().getByRole("button", { name: "Void payment" }));

    await waitFor(() => {
      expect(posts).toEqual([VOID_PATH]);
    });
    expect(bodies).toEqual([{ reason: "Entered twice" }]);
  });

  it("sends one void however many times the control is pressed while it is in flight", async () => {
    // Held open, so every click lands while the request is genuinely
    // pending — which is what requirement 10 is about. Letting the mock
    // resolve between clicks would test something easier and less useful.
    let release = () => {};
    holdRequest = new Promise<void>((resolve) => {
      release = resolve;
    });

    await openInvoice();
    await userEvent.click(voidButton());

    await giveReason();
    const confirm = dialog().getByRole("button", { name: "Void payment" });
    await userEvent.click(confirm);
    await userEvent.click(confirm);
    await userEvent.click(confirm);

    // Still in flight, and still exactly one request.
    expect(posts).toEqual([VOID_PATH]);

    await act(async () => {
      release();
      await holdRequest;
    });

    await waitFor(() => {
      expect(posts).toEqual([VOID_PATH]);
    });
  });

  it("stays on the invoice and reports the void once the server confirms it", async () => {
    await openInvoice();
    await userEvent.click(voidButton());
    await giveReason();
    await userEvent.click(dialog().getByRole("button", { name: "Void payment" }));

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
    // Still the invoice screen — nothing navigated away. The number appears
    // in the header and again in the print-only receipt.
    expect(screen.getAllByText("INV-2026-00231").length).toBeGreaterThan(0);
    expect(toasts).toEqual(["Payment voided"]);
  });

  it("keeps a refusal in the dialog, with the invoice still behind it", async () => {
    refuseWith = "That payment belongs to a settled period.";
    await openInvoice();
    await userEvent.click(voidButton());
    await giveReason();
    await userEvent.click(dialog().getByRole("button", { name: "Void payment" }));

    await waitFor(() => {
      expect(dialog().getByText("That payment belongs to a settled period.")).toBeTruthy();
    });

    // Said once, in the dialog — not raised to the page as well.
    expect(screen.getAllByText("That payment belongs to a settled period.")).toHaveLength(1);
    expect(screen.getAllByText("INV-2026-00231").length).toBeGreaterThan(0);
  });
});
