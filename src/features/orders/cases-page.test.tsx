// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import CasesPage from "@/app/(app)/orders/page";

const patient = {
  id: "p-1",
  patientCode: "P10001",
  firstName: "Asha",
  lastName: "Rao",
  gender: "FEMALE",
  dateOfBirth: null,
  phone: null,
};
const row = (id: string, over: object = {}) => ({
  id,
  orderNumber: `26000${id}`,
  status: "CONFIRMED",
  priority: "ROUTINE",
  netAmount: "800.00",
  createdAt: "2026-12-26T04:00:00.000Z",
  patient,
  visit: { id: "v", visitNumber: "V", doctor: { id: "d", name: "Dr Sen" } },
  tests: [{ name: "Lipid Profile" }],
  lines: { total: 1, reported: 0 },
  bill: null,
  ...over,
});

const { api, permissions, push } = vi.hoisted(() => ({
  api: { rows: [] as unknown[], fails: false, asked: [] as { path: string; query: unknown }[] },
  permissions: new Set<string>(),
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/orders",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push }),
}));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (code: string) => permissions.has(code) }),
}));
vi.mock("@/lib/branch-context", () => ({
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
    apiRequest: (path: string, options: { query: unknown }) => {
      api.asked.push({ path, query: options.query });
      if (path.endsWith("/summary")) {
        return Promise.resolve({
          data: { total: 9, counts: { CONFIRMED: 4, IN_PROGRESS: 3, COMPLETED: 2, CANCELLED: 0 } },
        });
      }
      return api.fails
        ? Promise.reject(new ApiError("The server is unavailable."))
        : Promise.resolve({ data: api.rows, meta: { page: 1, pageSize: 25, total: 3 } });
    },
    apiData: (path: string, options: { query?: unknown; body?: unknown }) => {
      api.asked.push({ path, query: options.query ?? options.body });
      return Promise.resolve({ id: "i-9", invoiceNumber: "INV-9" });
    },
  };
});

const rowOf = async (number: string) =>
  within((await screen.findByRole("link", { name: number })).closest("tr")!);

describe("the cases list", () => {
  beforeEach(() => {
    api.rows = [
      row("1"),
      row("2", { bill: { id: "i-2", status: "PARTIALLY_PAID", balanceAmount: "500.00" } }),
      row("3", { status: "CANCELLED" }),
    ];
    api.fails = false;
    api.asked = [];
    push.mockClear();
    permissions.clear();
    ["order:read", "billing:read", "billing:create"].forEach((code) => permissions.add(code));
  });
  afterEach(cleanup);

  it("says on each row what was ordered, who referred it and where its bill stands", async () => {
    render(<CasesPage />);

    const unbilled = await rowOf("260001");
    expect(unbilled.getByText("Lipid Profile")).toBeTruthy();
    expect(unbilled.getByText("0/1 reported")).toBeTruthy();
    expect(unbilled.getByText("Dr Sen")).toBeTruthy();
    expect(unbilled.getByText("Not billed")).toBeTruthy();
    expect((await rowOf("260002")).getByText("₹500.00 due")).toBeTruthy();
  });

  it("counts each status, asking for them without the status", async () => {
    render(<CasesPage />);

    expect(await screen.findByRole("tab", { name: /Confirmed\s*4/ })).toBeTruthy();
    const asked = api.asked.find((call) => call.path.endsWith("/summary"));
    expect(asked?.query).not.toHaveProperty("status");
  });

  it("makes a bill from the row, only where there is none to open", async () => {
    render(<CasesPage />);

    expect((await rowOf("260002")).getByRole("link", { name: "View bill" })).toBeTruthy();
    expect((await rowOf("260003")).queryByRole("button", { name: "Create bill" })).toBeNull();
    fireEvent.click((await rowOf("260001")).getByRole("button", { name: "Create bill" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/billing/i-9"));
    expect(api.asked).toContainEqual({ path: "/api/v1/invoices", query: { orderId: "1" } });
  });

  it("says nothing about bills without billing:read", async () => {
    permissions.delete("billing:read");
    api.rows = [row("1", { bill: undefined })];
    render(<CasesPage />);

    const only = await rowOf("260001");
    expect(only.queryByText("Not billed")).toBeNull();
    expect(only.queryByRole("button", { name: "Create bill" })).toBeNull();
    expect(screen.queryByLabelText("Bill")).toBeNull();
  });

  it("says a failed load failed, and never that there are no cases", async () => {
    api.fails = true;
    render(<CasesPage />);

    expect((await screen.findByRole("alert")).textContent).toContain("The server is unavailable.");
    expect(screen.queryByText(/No cases/)).toBeNull();
  });
});
