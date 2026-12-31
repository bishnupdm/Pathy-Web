// @vitest-environment jsdom

import { Suspense, act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import CasePage from "@/app/(app)/orders/[orderId]/page";

/**
 * The case page: which one step it offers next, and what it says about a
 * part it could not read.
 */

const line = (id: string, status: string, extra: object = {}) => ({
  id,
  testId: `t-${id}`,
  packageId: null,
  price: "400.00",
  discount: "0.00",
  netAmount: "400.00",
  status,
  test: { id: `t-${id}`, name: `Test ${id}`, code: id, resultType: "QUANTITATIVE" },
  package: null,
  ...extra,
});
const order = {
  id: "o-1",
  orderNumber: "2600122",
  status: "IN_PROGRESS",
  priority: "ROUTINE",
  totalAmount: "800.00",
  discountAmount: "0.00",
  netAmount: "800.00",
  version: 1,
  createdAt: "2026-12-20T05:00:00.000Z",
  visit: { id: "v-1", visitNumber: "VIS-1", doctor: { id: "d-1", name: "Dr Iyer" } },
  branch: { id: "b-1", name: "Main" },
  patient: {
    id: "p-1",
    patientCode: "P10001",
    firstName: "Asha",
    lastName: "Rao",
    gender: "FEMALE",
    dateOfBirth: "1992-04-11",
    dobIsEstimated: true,
    phone: "9000000000",
  },
  items: [line("a", "COMPLETED"), line("b", "PENDING")],
};
const bill = {
  id: "i-1",
  invoiceNumber: "INV-1",
  subtotal: "800.00",
  discount: "0.00",
  tax: "0.00",
  total: "800.00",
  paidAmount: "300.00",
  balanceAmount: "500.00",
  status: "PARTIALLY_PAID",
};

const { api, denied, push, replace, address } = vi.hoisted(() => ({
  api: {
    order: {} as Record<string, unknown>,
    bills: [] as unknown[],
    report: null as unknown,
    samples: [] as unknown[],
    fails: new Set<string>(),
    calls: [] as string[],
  },
  denied: new Set<string>(),
  push: vi.fn(),
  replace: vi.fn(),
  address: { search: "" },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
  useSearchParams: () => new URLSearchParams(address.search),
}));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (code: string) => !denied.has(code) }),
}));
vi.mock("@/lib/use-toast", () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/lib/api-client", () => {
  class ApiError extends Error {
    status = 500;
  }
  const answer = (path: string, method?: string) => {
    api.calls.push(`${method ?? "GET"} ${path}`);
    const part = path.includes("/invoices")
      ? "bills"
      : path.endsWith("/report")
        ? "report"
        : path.endsWith("/samples")
          ? "samples"
          : "order";
    if (api.fails.has(part)) return Promise.reject(new ApiError("down"));
    return Promise.resolve(method ? { id: "i-9" } : api[part]);
  };
  return {
    ApiError,
    apiBlob: () => Promise.resolve(new Blob()),
    apiData: (path: string, options?: { method?: string }) => answer(path, options?.method),
    apiRequest: async (path: string) => ({ data: await answer(path) }),
  };
});

async function open() {
  const params = Promise.resolve({ orderId: "o-1" });
  await act(async () => {
    render(
      <Suspense fallback={null}>
        <CasePage params={params} />
      </Suspense>,
    );
    await params;
  });
  await screen.findByRole("heading", { level: 1, name: "Case 2600122" });
}
const card = (name: string) => within(screen.getByRole("region", { name }));
const button = (name: string) => screen.queryByRole("button", { name });

describe("the case page", () => {
  beforeEach(() => {
    api.order = order;
    api.bills = [bill];
    api.report = null;
    api.samples = [];
    api.fails.clear();
    api.calls = [];
    denied.clear();
    push.mockClear();
  });
  afterEach(cleanup);

  it("says who it is for once, how far it has got and what is owed", async () => {
    await open();
    expect(screen.getAllByText("Asha Rao")).toHaveLength(1);
    expect(screen.getByText("Dr Iyer")).toBeTruthy();
    expect(screen.getByText("1 of 2 tests reported")).toBeTruthy();
    expect(screen.getAllByText("INV-1")).toHaveLength(1);
    expect(card("Bill").getByText("₹300.00")).toBeTruthy();
    expect(card("Bill").getByText("₹500.00")).toBeTruthy();
  });

  it("offers one next step: bill it, fill it in, report it, release it", async () => {
    const steps = ["Create bill", "Enter results", "Generate report", "Release report"];
    const offered = () => steps.filter((step) => button(step) !== null);

    api.bills = [];
    await open();
    expect(offered()).toEqual(["Create bill"]);
    cleanup();

    api.bills = [bill];
    await open();
    expect(offered()).toEqual(["Enter results"]);
    fireEvent.click(button("Enter results")!);
    expect(push).toHaveBeenCalledWith("/results/b");
    cleanup();

    api.order = { ...order, status: "COMPLETED", items: [line("a", "COMPLETED")] };
    await open();
    expect(offered()).toEqual(["Generate report"]);
    cleanup();

    const made = { id: "r-1", reportNumber: "REP-1", status: "GENERATED", releasedAt: null };
    api.report = { report: made, versions: [] };
    await open();
    expect(offered()).toEqual(["Release report"]);
    cleanup();

    api.report = { report: { ...made, status: "RELEASED" }, versions: [] };
    await open();
    expect(offered()).toEqual([]);
    expect(card("Report").getByRole("link", { name: "Open report" })).toBeTruthy();
  });

  it("does not offer to bill a case whose bill it could not read", async () => {
    api.fails.add("bills");
    await open();
    expect(card("Bill").getByText("Could not load the bill.")).toBeTruthy();
    expect(button("Create bill")).toBeNull();

    fireEvent.click(button("More actions")!);
    expect(screen.queryByRole("menuitem", { name: "Cancel case…" })).toBeNull();

    api.fails.clear();
    fireEvent.click(card("Bill").getByRole("button", { name: "Try again" }));
    expect(await card("Bill").findByText("₹500.00")).toBeTruthy();
  });

  it("lists the tubes, and does not offer to print labels while they are hidden", async () => {
    api.samples = [
      { id: "s-1", barcode: "S-2026-000041", status: "PENDING", sampleType: { name: "Blood" } },
    ];
    await open();
    expect(card("Samples").getByRole("link", { name: "S-2026-000041" })).toBeTruthy();
    expect(card("Samples").queryByText(/label/i)).toBeNull();
  });

  it("says so when the samples did not load", async () => {
    api.fails.add("samples");
    await open();
    expect(card("Samples").getByText("Could not load the samples.")).toBeTruthy();
  });

  it("keeps cancelling off a billed case, and asks before cancelling another", async () => {
    await open();
    fireEvent.click(button("More actions")!);
    expect(screen.queryByRole("menuitem", { name: "Cancel case…" })).toBeNull();
    expect(card("Bill").getByText(/Money has been received/)).toBeTruthy();
    cleanup();

    api.bills = [{ ...bill, paidAmount: "0.00", balanceAmount: "800.00", status: "ISSUED" }];
    await open();
    expect(await card("Bill").findByText(/cancel its bill first/)).toBeTruthy();
    cleanup();

    api.bills = [];
    await open();
    fireEvent.click(button("More actions")!);
    fireEvent.click(screen.getByRole("menuitem", { name: "Cancel case…" }));
    expect(api.calls.some((call) => call.startsWith("POST"))).toBe(false);

    const dialog = within(screen.getByRole("alertdialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Cancel case" }));
    await waitFor(() => expect(api.calls).toContain("POST /api/v1/orders/o-1/cancel"));
  });

  it("shows a discount only where there is one", async () => {
    await open();
    expect(screen.queryByRole("columnheader", { name: "Discount" })).toBeNull();
    cleanup();

    api.order = {
      ...order,
      items: [line("a", "PENDING", { discount: "50.00", netAmount: "350.00" })],
    };
    await open();
    expect(screen.getByRole("columnheader", { name: "Discount" })).toBeTruthy();
    expect(screen.getByText("₹350.00")).toBeTruthy();
  });

  it("asks for nothing the caller may not read", async () => {
    for (const code of ["billing:read", "report:read", "sample:read"]) denied.add(code);
    await open();
    expect(api.calls).toEqual(["GET /api/v1/orders/o-1"]);
    expect(screen.queryByRole("region", { name: "Report" })).toBeNull();
    expect(card("Bill").queryByText("Paid")).toBeNull();
    expect(button("Create bill")).toBeNull();
  });
});
