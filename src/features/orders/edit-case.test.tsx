// @vitest-environment jsdom

import { Suspense, act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { forgetAnswers } from "@/lib/query-client";
import CasePage from "@/app/(app)/orders/[orderId]/page";

/**
 * Changing the tests on a case: what is sent, what it is said to cost, and when
 * it is not offered.
 */

const line = (id: string, price: string, extra: object = {}) => ({
  id: `line-${id}`,
  testId: `t-${id}`,
  packageId: null,
  price,
  discount: "0.00",
  netAmount: price,
  status: "PENDING",
  test: { id: `t-${id}`, name: `Test ${id}`, code: id, resultType: "QUANTITATIVE" },
  package: null,
  createdAt: "2026-12-20T05:00:00.000Z",
  ...extra,
});
const order = {
  id: "o-1",
  orderNumber: "2600122",
  status: "CONFIRMED",
  priority: "ROUTINE",
  totalAmount: "800.00",
  discountAmount: "0.00",
  netAmount: "800.00",
  version: 1,
  createdAt: "2026-12-20T05:00:00.000Z",
  visit: null,
  branch: null,
  items: [line("A", "300.00"), line("B", "500.00")],
};
const bill = {
  id: "i-1",
  invoiceNumber: "INV-1",
  subtotal: "800.00",
  discount: "50.00",
  tax: "0.00",
  total: "750.00",
  paidAmount: "0.00",
  balanceAmount: "750.00",
  status: "ISSUED",
};
const catalogue = [
  { id: "t-B", name: "Test B", code: "B", price: "500.00" },
  { id: "t-C", name: "Test C", code: "C", price: "120.50" },
].map((test) => ({ ...test, departmentId: null, sampleTypeId: "s", containerId: null }));

const { api, denied, nav, toast } = vi.hoisted(() => ({
  api: {
    order: {} as unknown,
    bills: [] as unknown,
    samples: [] as unknown,
    refusal: null as string | null,
    sent: [] as { path: string; body: unknown }[],
  },
  denied: new Set<string>(),
  nav: { search: "", push: vi.fn(), replace: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => nav,
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (code: string) => !denied.has(code) }),
}));
vi.mock("@/lib/use-toast", () => ({ useToast: () => toast }));
vi.mock("@/lib/api-client", () => {
  class ApiError extends Error {
    status = 409;
  }
  const answer = (path: string, options?: { method?: string; body?: unknown }) => {
    if (options?.method === "POST") {
      api.sent.push({ path, body: options.body });
      return api.refusal === null
        ? Promise.resolve({ order: api.order, invoice: { ...bill, invoiceNumber: "INV-2" } })
        : Promise.reject(new ApiError(api.refusal));
    }
    if (path.includes("/invoices")) {
      return api.bills === null ? Promise.reject(new ApiError("down")) : Promise.resolve(api.bills);
    }
    if (path.endsWith("/samples")) return Promise.resolve(api.samples);
    if (path.endsWith("/report")) return Promise.resolve(null);
    if (path === "/api/v1/tests") return Promise.resolve(catalogue);
    if (path.startsWith("/api/v1/orders/")) return Promise.resolve(api.order);
    return Promise.resolve([]);
  };
  return {
    ApiError,
    apiBlob: () => Promise.resolve(new Blob()),
    apiData: answer,
    apiRequest: async (path: string) => ({ data: await answer(path) }),
  };
});

async function openPage() {
  // Each opening reads what the server says now, as a first visit does.
  forgetAnswers();
  const params = Promise.resolve({ orderId: "o-1" });
  await act(async () => {
    render(
      <Suspense fallback={null}>
        <CasePage params={params} />
      </Suspense>,
    );
    await params;
  });
  await screen.findByRole("heading", { level: 1 });
  await screen.findByRole("region", { name: "Bill" });
}
async function openDrawer() {
  await openPage();
  fireEvent.click(await screen.findByRole("button", { name: "Edit case" }));
  return within(await screen.findByRole("dialog", { name: "Edit case" }));
}
type Drawer = Awaited<ReturnType<typeof openDrawer>>;

const press = (drawer: Drawer, name: string) =>
  fireEvent.click(drawer.getByRole("button", { name }));
const save = (drawer: Drawer) => press(drawer, "Save changes");
const cost = (drawer: Drawer) =>
  drawer.getByLabelText("What the case will cost").textContent?.replace(/\s+/g, " ") ?? "";

async function add(drawer: Drawer, name: RegExp) {
  fireEvent.click(drawer.getByRole("combobox"));
  fireEvent.click(await drawer.findByRole("option", { name }));
}

describe("editing a case", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    Object.assign(api, { order, bills: [bill], samples: [], refusal: null, sent: [] });
    denied.clear();
    nav.search = "";
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("adds and removes tests in one request, and says what it comes to first", async () => {
    const drawer = await openDrawer();
    expect(cost(drawer)).toContain("Total₹750.00");
    expect(drawer.queryByText(/will be cancelled/)).toBeNull();

    press(drawer, "Remove Test A");
    await add(drawer, /Test C/);

    // 500.00 + 120.50, less the 50.00 agreed when the first bill was made.
    expect(cost(drawer)).toContain("New totalIt was ₹750.00₹570.50");
    expect(drawer.getByText(/Bill INV-1 will be cancelled, and a new bill made/)).toBeTruthy();

    save(drawer);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.sent).toEqual([
      {
        path: "/api/v1/orders/o-1/tests",
        body: { add: [{ testId: "t-C" }], remove: ["line-A"], replaces: "i-1" },
      },
    ]);
    expect(toast.success).toHaveBeenCalledWith("Case changed", "New bill INV-2");
  });

  it("cannot add a test the case has, unless it is being removed", async () => {
    const drawer = await openDrawer();
    fireEvent.click(drawer.getByRole("combobox"));
    const option = await drawer.findByRole("option", { name: /Test B/ });
    expect(option.textContent).toContain("On this case");
    fireEvent.click(option);
    expect(drawer.queryByRole("list", { name: "To be added" })).toBeNull();

    // Removed, picked again, then kept after all: it is on the case once.
    press(drawer, "Remove Test B");
    await add(drawer, /Test B/);
    expect(drawer.getByRole("list", { name: "To be added" })).toBeTruthy();
    press(drawer, "Keep Test B");
    expect(drawer.queryByRole("list", { name: "To be added" })).toBeNull();
  });

  it("sends a discount only when somebody changed it, and never one that is too much", async () => {
    const drawer = await openDrawer();
    const discount = drawer.getByLabelText("Discount (₹)");
    expect((discount as HTMLInputElement).value).toBe("50.00");

    press(drawer, "Remove Test B");
    fireEvent.change(discount, { target: { value: "300.01" } });
    expect(drawer.getByText("More than the ₹300.00 these tests cost.")).toBeTruthy();
    save(drawer);
    expect(api.sent).toEqual([]);

    fireEvent.change(discount, { target: { value: "" } });
    expect(cost(drawer)).toContain("₹300.00");
    save(drawer);
    await waitFor(() => expect(api.sent).toHaveLength(1));
    expect(api.sent[0]?.body).toMatchObject({ additionalDiscount: "0", remove: ["line-B"] });
  });

  it("keeps a test whose sample is collected, and one test at the least", async () => {
    api.samples = [{ id: "s-1", status: "COLLECTED", items: [{ id: "x", orderItemId: "line-A" }] }];
    const drawer = await openDrawer();
    expect(await drawer.findByText("Sample collected")).toBeTruthy();
    expect(drawer.queryByRole("button", { name: "Remove Test A" })).toBeNull();
    cleanup();

    api.samples = [];
    const again = await openDrawer();
    press(again, "Remove Test A");
    press(again, "Remove Test B");
    save(again);
    expect(again.getByRole("alert").textContent).toMatch(/at least one test/);
    expect(api.sent).toEqual([]);
  });

  it("removes a package with the tests in it", async () => {
    const pack = { packageId: "p-1", package: { id: "p-1", name: "Health check", code: "HC" } };
    api.order = {
      ...order,
      items: [
        line("P", "700.00", { ...pack, testId: null, test: null }),
        line("A", "0.00", pack),
        line("B", "0.00", pack),
        // The same package, taken off earlier.
        line("old", "0.00", { ...pack, status: "CANCELLED", createdAt: "2026-12-19T05:00:00Z" }),
      ],
    };
    api.bills = [];
    const drawer = await openDrawer();
    expect(drawer.getByText("Test A, Test B")).toBeTruthy();
    // No bill, so no discount to put on one.
    expect(drawer.queryByLabelText("Discount (₹)")).toBeNull();

    press(drawer, "Remove Health check");
    await add(drawer, /Test B/);
    save(drawer);
    await waitFor(() => expect(api.sent).toHaveLength(1));
    expect(api.sent[0]?.body).toEqual({ add: [{ testId: "t-B" }], remove: ["line-P"] });
  });

  it("stays open with the reason when the server refuses", async () => {
    api.refusal = 'A result has been entered for "Test A", so it cannot be removed.';
    const drawer = await openDrawer();
    press(drawer, "Remove Test A");
    save(drawer);

    expect((await drawer.findByRole("alert")).textContent).toContain("A result has been entered");
    expect(toast.success).not.toHaveBeenCalled();
    expect(drawer.getByRole("button", { name: "Keep Test A" })).toBeTruthy();
  });

  it("opens from the bill's link, once, and only where it may", async () => {
    nav.search = "edit=1";
    await openPage();
    const drawer = within(await screen.findByRole("dialog", { name: "Edit case" }));
    press(drawer, "Cancel");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(nav.replace).toHaveBeenCalledWith("/orders/o-1", { scroll: false });
    cleanup();

    api.bills = [{ ...bill, paidAmount: "10.00", status: "PARTIALLY_PAID" }];
    await openPage();
    expect(await screen.findByText(/Money has been received/)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit case" })).toBeNull();
  });

  it("is not offered without the access, the bill, or an open case", async () => {
    const absent = async () => {
      await openPage();
      await waitFor(() => expect(screen.queryByText("Loading…")).toBeNull());
      expect(screen.queryByRole("button", { name: "Edit case" })).toBeNull();
      cleanup();
    };
    denied.add("order:update");
    await absent();
    denied.clear();
    denied.add("billing:create");
    await absent();
    denied.clear();
    api.bills = null;
    await absent();
    api.bills = [bill];
    api.order = { ...order, status: "COMPLETED" };
    await absent();
  });
});
