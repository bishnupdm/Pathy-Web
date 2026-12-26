// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { chooseOption } from "@/components/ui/select.testing";
import BillsPage from "@/app/(app)/bills/page";

/**
 * The bills list: what it offers on a row, and what it says when it has no
 * rows to show. Three of these were wrong once — a failed load also claimed
 * "No bills match these filters", which is a different fact.
 */

const invoice = {
  id: "i-1",
  invoiceNumber: "INV-2026-000001",
  branchId: "b-1",
  orderId: "o-1",
  subtotal: "800.00",
  discount: "0.00",
  tax: "0.00",
  total: "800.00",
  paidAmount: "300.00",
  balanceAmount: "500.00",
  status: "PARTIALLY_PAID",
  version: 1,
  createdAt: "2026-12-26T04:00:00.000Z",
  order: {
    id: "o-1",
    orderNumber: "2600001",
    patientId: "p-1",
    patient: {
      id: "p-1",
      patientCode: "P10001",
      firstName: "Asha",
      lastName: "Rao",
      gender: "FEMALE",
      dateOfBirth: null,
      phone: null,
    },
  },
};
const settled = {
  ...invoice,
  id: "i-2",
  invoiceNumber: "INV-2026-000002",
  paidAmount: "800.00",
  balanceAmount: "0.00",
  status: "PAID",
};

const { api, permissions } = vi.hoisted(() => ({
  api: { rows: [] as unknown[], fails: false, summaries: 0, posted: [] as unknown[] },
  permissions: new Set<string>(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/bills",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (code: string) => permissions.has(code) }),
}));
vi.mock("@/lib/branch-context", () => ({
  ALL_BRANCHES: "",
  branchFilter: () => undefined,
  useBranch: () => ({ branchId: "" }),
}));
vi.mock("@/features/master-data/use-catalogue-options", () => ({
  useCatalogueOptions: () => [],
}));
vi.mock("@/lib/use-toast", () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/lib/api-client", () => {
  class ApiError extends Error {}
  return {
    ApiError,
    apiRequest: (path: string) => {
      if (path.endsWith("/summary")) {
        api.summaries += 1;
        return Promise.resolve({
          data: { count: 2, billed: "1600.00", received: "1100.00", due: "500.00" },
        });
      }
      return api.fails
        ? Promise.reject(new ApiError("The server is unavailable."))
        : Promise.resolve({
            data: api.rows,
            meta: { page: 1, pageSize: 25, total: api.rows.length },
          });
    },
    apiData: (path: string, options?: { body?: unknown }) => {
      api.posted.push({ path, body: options?.body });
      return Promise.resolve({ id: "pay-1", paymentNumber: "RCP-2026-000001", amount: "500.00" });
    },
  };
});

describe("the bills list", () => {
  beforeEach(() => {
    api.rows = [invoice, settled];
    api.fails = false;
    api.summaries = 0;
    api.posted = [];
    permissions.clear();
    ["billing:read", "payment:create"].forEach((code) => permissions.add(code));
  });
  afterEach(cleanup);

  it("states the server's totals", async () => {
    render(<BillsPage />);
    const totals = within(screen.getByLabelText("Totals for these bills"));

    expect(await totals.findByText("₹1,600.00")).toBeTruthy();
    expect(totals.getByText("₹1,100.00")).toBeTruthy();
    expect(totals.getByText("₹500.00")).toBeTruthy();
  });

  it("collects what is owed from the row, then reads the figures again", async () => {
    render(<BillsPage />);

    // Offered on the bill that owes money and not on the settled one.
    const collect = await screen.findAllByRole("button", { name: /^Collect payment/ });
    expect(collect).toHaveLength(1);
    fireEvent.click(collect[0]!);

    const drawer = within(screen.getByRole("dialog"));
    expect(drawer.getByText("Asha Rao")).toBeTruthy();
    const before = api.summaries;
    fireEvent.click(drawer.getByRole("button", { name: "Record payment" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.posted).toEqual([
      { path: "/api/v1/payments", body: { invoiceId: "i-1", amount: "500.00", method: "CASH" } },
    ]);
    await waitFor(() => expect(api.summaries).toBeGreaterThan(before));
  });

  it("offers no collection without the grant", async () => {
    permissions.delete("payment:create");
    render(<BillsPage />);

    expect(await screen.findAllByRole("link", { name: "View bill" })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /^Collect payment/ })).toBeNull();
  });

  it("says a failed load failed, and never that nothing matched", async () => {
    api.fails = true;
    render(<BillsPage />);

    expect((await screen.findByRole("alert")).textContent).toContain("The server is unavailable.");
    expect(screen.queryByText(/No bills/)).toBeNull();

    api.fails = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findAllByRole("link", { name: "View bill" })).toHaveLength(2);
  });

  it("offers a way out of an empty list", async () => {
    api.rows = [];
    render(<BillsPage />);
    expect(await screen.findByText("No bills in the last 7 days.")).toBeTruthy();

    chooseOption(screen.getByLabelText("Status"), "Has due");
    fireEvent.click(await screen.findByRole("button", { name: "Clear filters" }));
    expect(await screen.findByText("No bills in the last 7 days.")).toBeTruthy();
  });
});
