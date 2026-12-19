// @vitest-environment jsdom

import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import type { OrderableTest } from "@/features/orders/types";
import { CaseDetails } from "./case-details";
import { EMPTY_QUICK_BILL_CASE } from "./case-state";
import type { QuickBillCase } from "./case-state";

/**
 * Stage ② — the bill.
 *
 * The arithmetic is covered exactly in `case-figures.test.ts`; these are
 * about the gestures that produce the numbers, and about the figures a
 * clerk actually reads off the screen while a patient waits.
 */

function test(id: string, name: string, price: string, departmentId: string): OrderableTest {
  return {
    id,
    name,
    code: id.toUpperCase(),
    price,
    departmentId,
    requiresSpecimen: true,
    sampleTypeId: "st-1",
    containerId: null,
    resultType: "QUANTITATIVE",
    turnaroundTime: null,
  };
}

const TESTS: OrderableTest[] = [
  test("ada", "ADA", "100.00", "dept-lab"),
  test("fbs", "Fasting Blood Sugar", "100.00", "dept-lab"),
  test("echo", "2d Echo", "1800.00", "dept-usg"),
];

const DEPARTMENTS = [
  { id: "dept-lab", name: "LAB" },
  { id: "dept-usg", name: "USG" },
];

interface Call {
  path: string;
  method: string;
  body?: Record<string, unknown>;
}

const calls: Call[] = [];

vi.mock("@/lib/api-client", () => ({
  apiRequest: (path: string) =>
    Promise.resolve(
      path === "/api/v1/tests"
        ? { data: TESTS, meta: { total: TESTS.length } }
        : { data: [], meta: { total: 0 } },
    ),
  apiData: (path: string, options?: { method?: string; body?: Record<string, unknown> }) => {
    const method = options?.method ?? "GET";
    calls.push({ path, method, body: options?.body });

    if (method !== "POST")
      return Promise.resolve(path === "/api/v1/departments" ? DEPARTMENTS : []);

    // Stage ②'s own write chain — `Create`'s four requests, in the order it
    // makes them. Each returns just enough of the real shape for the next
    // request and for navigation to read an id off it.
    if (path === "/api/v1/visits") return Promise.resolve({ id: "visit-1" });
    if (path === "/api/v1/orders") return Promise.resolve({ id: "order-1" });
    if (path === "/api/v1/invoices") return Promise.resolve({ id: "invoice-1" });
    if (path === "/api/v1/payments") return Promise.resolve({ id: "payment-1" });
    return Promise.resolve([]);
  },
  ApiError: class extends Error {},
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ user: null, loading: false, can: () => true }),
}));

vi.mock("@/lib/branch-context", () => ({
  useBranch: () => ({
    branchId: "b-1",
    branches: [{ id: "b-1", name: "Main", code: "MAIN" }],
    selected: { id: "b-1", name: "Main", code: "MAIN" },
    canChoose: false,
    setBranchId: () => undefined,
  }),
}));

const routerPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush }),
}));

afterEach(() => {
  cleanup();
  calls.length = 0;
  routerPush.mockClear();
});

/** The requests `Create` made, in order. */
function writes(): Call[] {
  return calls.filter((call) => call.method === "POST");
}

/**
 * The real page owns this state, so the test does too. `patientId` is a
 * fixed id by default — stage ① resolving one is `quick-bill.test.tsx`'s
 * concern, not this file's, and these cases are all about the bill rather
 * than about whether `Create` itself is reachable.
 */
function Harness({ patientId = "p-1" }: { patientId?: string | null }) {
  const [bill, setBill] = useState<QuickBillCase>(EMPTY_QUICK_BILL_CASE);
  return (
    <CaseDetails
      bill={bill}
      onChange={(patch) => setBill((current) => ({ ...current, ...patch }))}
      patientId={patientId}
    />
  );
}

const labTile = () => screen.getByRole("button", { name: /^LAB/ });
const usgTile = () => screen.getByRole("button", { name: /^USG/ });

/**
 * Put a department's group on the bill, idempotently.
 *
 * The tile is a toggle, so pressing it twice takes the group away again —
 * which is the behaviour under test elsewhere and a trap here.
 */
async function openDepartment(department: RegExp) {
  // Awaited: the strip is the departments catalogue, which arrives after
  // the first paint.
  const tile = await screen.findByRole("button", { name: department });
  if (tile.getAttribute("aria-pressed") !== "true") fireEvent.click(tile);
}

async function addInvestigation(department: RegExp, group: string, label: string) {
  await openDepartment(department);
  // By the group's own name: with two groups open there are two of these.
  const box = await screen.findByRole("combobox", { name: `${group} investigations` });
  fireEvent.focus(box);
  const option = await screen.findByRole("option", { name: new RegExp(label) });
  fireEvent.mouseDown(option);
}

/**
 * The value beside a label in the totals summary.
 *
 * Scoped to the `<dl>`: "Discount" is also the name of an input in the same
 * panel, and the figure is the one being asserted about.
 */
function figure(label: string): string {
  const panel = screen.getByRole("region", { name: "Payment details" });
  const summary = panel.querySelector("dl");
  if (summary === null) throw new Error("expected a totals summary");
  const term = within(summary).getByText(label);
  return term.closest("dt")?.nextElementSibling?.textContent ?? "";
}

describe("the department strip", () => {
  it("lists the departments a laboratory actually has", async () => {
    render(<Harness />);
    expect(await screen.findByRole("button", { name: /^LAB/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^USG/ })).toBeTruthy();
  });

  it("opens a group when a tile is pressed, and says which are on the bill", async () => {
    render(<Harness />);
    fireEvent.click(await screen.findByRole("button", { name: /^LAB/ }));

    expect(labTile().getAttribute("aria-pressed")).toBe("true");
    expect(usgTile().getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText(/LAB.*investigations/i)).toBeTruthy();
  });

  it("takes the group away again when the same tile is pressed", async () => {
    render(<Harness />);
    fireEvent.click(await screen.findByRole("button", { name: /^LAB/ }));
    fireEvent.click(labTile());

    expect(labTile().getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText(/Choose a department above/)).toBeTruthy();
  });
});

describe("choosing investigations", () => {
  it("offers only that department's tests", async () => {
    render(<Harness />);
    await openDepartment(/^USG/);
    const box = await screen.findByRole("combobox", { name: "USG investigations" });
    fireEvent.focus(box);

    expect(await screen.findByRole("option", { name: /2d Echo/ })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /ADA/ })).toBeNull();
  });

  it("adds a chip carrying the price, and moves the bill's total", async () => {
    render(<Harness />);
    await addInvestigation(/^LAB/, "LAB", "ADA");

    expect(screen.getByText("ADA (₹100.00)")).toBeTruthy();
    expect(figure("Total")).toBe("₹100.00");
  });

  it("totals across departments", async () => {
    render(<Harness />);
    await addInvestigation(/^LAB/, "LAB", "ADA");
    await addInvestigation(/^USG/, "USG", "2d Echo");

    expect(figure("Total")).toBe("₹1,900.00");
  });
});

describe("the money", () => {
  async function labBill() {
    render(<Harness />);
    await addInvestigation(/^LAB/, "LAB", "ADA");
    await addInvestigation(/^LAB/, "LAB", "Fasting");
  }

  it("shows what a group comes to and what it still owes", async () => {
    await labBill();
    fireEvent.change(screen.getByRole("textbox", { name: "LAB paid" }), {
      target: { value: "150" },
    });
    expect(screen.getByText("Total ₹200.00 · Due ₹50.00")).toBeTruthy();
  });

  it("derives the amount received from the groups rather than asking twice", async () => {
    await labBill();
    fireEvent.change(screen.getByRole("textbox", { name: "LAB paid" }), {
      target: { value: "150" },
    });

    // Read, never typed: it is the groups' payments added up, and a second
    // editable figure could disagree with them.
    expect(figure("Amount received")).toBe("₹150.00");
    expect(screen.queryByRole("textbox", { name: /Amount received/ })).toBeNull();
  });

  it("fills each group's paid exactly when asked to settle them", async () => {
    await labBill();
    fireEvent.click(screen.getByRole("button", { name: "Pay each group in full" }));

    expect((screen.getByRole("textbox", { name: "LAB paid" }) as HTMLInputElement).value).toBe(
      "200.00",
    );
    expect(screen.getByText("Total ₹200.00 · Due ₹0.00")).toBeTruthy();
  });

  it("resolves a percentage into the rupees that get agreed", async () => {
    await labBill();
    fireEvent.click(screen.getByRole("button", { name: /discount as a percentage/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "Discount (%)" }), {
      target: { value: "12.5" },
    });

    expect(figure("Discount")).toBe("−₹25.00");
    expect(figure("Payable")).toBe("₹175.00");
  });

  it("refuses a group discount larger than the group, beside the field", async () => {
    await labBill();
    fireEvent.change(screen.getByRole("textbox", { name: "LAB discount" }), {
      target: { value: "500" },
    });

    expect(
      screen.getAllByRole("alert").some((node) => /More than/.test(node.textContent ?? "")),
    ).toBe(true);
  });

  it("refuses a bill that has taken more than it asks for", async () => {
    await labBill();
    fireEvent.click(screen.getByRole("button", { name: "Pay each group in full" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Discount" }), {
      target: { value: "50" },
    });

    expect(
      screen
        .getAllByRole("alert")
        .some((node) => /more has been taken/.test(node.textContent ?? "")),
    ).toBe(true);
  });
});

describe("Create", () => {
  /**
   * `Create` is never disabled — a clerk who cannot tell why a greyed-out
   * button refuses them is worse off than one who is told on the click that
   * did nothing. So every one of these presses it and reads the refusal,
   * rather than reading the button's own `disabled` state.
   */
  it("is never disabled, and says why it refuses when there is no patient yet", async () => {
    render(<Harness patientId={null} />);
    await addInvestigation(/^LAB/, "LAB", "ADA");

    const button = screen.getByRole("button", { name: "Create" }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);

    fireEvent.click(button);

    expect(await screen.findByText("Finish the patient's details first.")).toBeTruthy();
    expect(writes()).toEqual([]);
    expect(routerPush).not.toHaveBeenCalled();
  });

  it("refuses to save while the collection charge has nowhere to go", async () => {
    render(<Harness />);
    await addInvestigation(/^LAB/, "LAB", "ADA");
    fireEvent.change(screen.getByRole("textbox", { name: "Collection charge" }), {
      target: { value: "50" },
    });
    expect(screen.getByText(/The collection charge has no column/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    expect(await screen.findByText("Clear the figure named above before saving.")).toBeTruthy();
    expect(writes()).toEqual([]);
  });

  it("refuses to save while a group still names where the specimen was drawn", async () => {
    render(<Harness />);
    await addInvestigation(/^LAB/, "LAB", "ADA");
    fireEvent.change(screen.getByRole("textbox", { name: "Sample collected at" }), {
      target: { value: "Home" },
    });
    expect(screen.getByText(/Sample collected at has no column/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    expect(await screen.findByText("Clear the figure named above before saving.")).toBeTruthy();
    expect(writes()).toEqual([]);
  });

  it("writes the visit, the order and the invoice, takes the groups' money as one payment, and opens the bill", async () => {
    render(<Harness />);
    await addInvestigation(/^LAB/, "LAB", "ADA");
    fireEvent.change(screen.getByRole("textbox", { name: "LAB paid" }), {
      target: { value: "60" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => {
      expect(routerPush).toHaveBeenCalledWith("/billing/invoice-1");
    });

    const [visit, order, invoice, payment] = writes();
    expect(visit).toMatchObject({ path: "/api/v1/visits", body: { patientId: "p-1" } });
    expect(order).toMatchObject({
      path: "/api/v1/orders",
      body: { visitId: "visit-1", priority: "ROUTINE", items: [{ testId: "ada" }] },
    });
    expect(invoice).toMatchObject({ path: "/api/v1/invoices", body: { orderId: "order-1" } });
    // Not attributed to the group it was taken for — the schema has nowhere
    // to put that — but not dropped either: one payment for the sum.
    expect(payment).toMatchObject({
      path: "/api/v1/payments",
      body: { invoiceId: "invoice-1", amount: "60.00", method: "CASH" },
    });
  });

  it("folds a group's discount and the bill's own into one additionalDiscount, and takes no payment when nothing was", async () => {
    render(<Harness />);
    await addInvestigation(/^LAB/, "LAB", "ADA");
    fireEvent.change(screen.getByRole("textbox", { name: "LAB discount" }), {
      target: { value: "10" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Discount" }), {
      target: { value: "5" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => {
      expect(routerPush).toHaveBeenCalled();
    });

    expect(writes().find((call) => call.path === "/api/v1/invoices")?.body).toMatchObject({
      additionalDiscount: "15.00",
    });
    expect(writes().some((call) => call.path === "/api/v1/payments")).toBe(false);
  });
});
