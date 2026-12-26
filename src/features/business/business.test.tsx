// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import AnalysisPage from "@/app/(app)/business/analysis/page";
import CasesPage from "@/app/(app)/business/cases/page";
import DailyPage from "@/app/(app)/business/daily/page";
import DuesPage from "@/app/(app)/business/dues/page";
import ExpensesPage from "@/app/(app)/business/expenses/page";
import ReferralsPage from "@/app/(app)/business/referrals/page";
import { chooseOption } from "@/components/ui/select.testing";
import { isVisible, NAV_GROUPS } from "@/components/shell/nav-items";
import { niceScale, shortRupees } from "@/lib/chart-scale";
import { readAll, toCsv } from "@/lib/csv";
import { daysOld, describeChange } from "./period";

interface Call {
  path: string;
  method: string;
  query: Record<string, unknown>;
  body: unknown;
}

const { api, permissions } = vi.hoisted(() => ({
  api: {
    answers: {} as Record<string, unknown>,
    asked: [] as Call[],
    pages: 1,
    fails: false,
  },
  permissions: new Set<string>(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/business",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (code: string) => permissions.has(code) }),
}));
vi.mock("@/lib/branch-context", () => ({
  branchFilter: () => undefined,
  useBranch: () => ({ branchId: "", branches: [{ id: "b-1", name: "Main", code: "MAIN" }] }),
}));
vi.mock("@/features/master-data/use-catalogue-options", () => ({
  useCatalogueOptions: () => [],
}));
vi.mock("@/lib/use-toast", () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/lib/api-client", () => {
  class ApiError extends Error {}
  const call = (path: string, options: Partial<Call> = {}) => {
    const bare = path.split("?")[0] ?? path;
    api.asked.push({
      path: bare,
      method: options.method ?? "GET",
      query: options.query ?? {},
      body: options.body,
    });
    return api.fails
      ? Promise.reject(new ApiError("The server is unavailable."))
      : Promise.resolve(api.answers[bare.replace("/api/v1/", "")] ?? []);
  };
  return {
    ApiError,
    apiData: call,
    apiRequest: async (path: string, options: Partial<Call>) => ({
      data: await call(path, options),
      meta: { page: 1, pageSize: 25, total: 1, hasMore: Number(options.query?.page) < api.pages },
    }),
  };
});

const takings = { cases: 3, billed: "900.00", received: "500.00" };
const spent = { spent: "800.00", net: "-300.00" };
const sent = (method: string) => api.asked.filter((call) => call.method === method);

beforeEach(() => {
  api.answers = {};
  api.asked = [];
  api.pages = 1;
  api.fails = false;
  permissions.clear();
  [
    "business:read",
    "expense:read",
    "expense:manage",
    "billing:read",
    "order:read",
    "payment:create",
  ].forEach((code) => permissions.add(code));
});
afterEach(cleanup);

describe("the Business menu", () => {
  const shown = (...held: string[]) =>
    NAV_GROUPS.find((group) => group.id === "business")
      ?.items.filter((item) => isVisible(item, (code) => held.includes(code)))
      .map((item) => item.label);

  it("offers each page only to whoever may open it", () => {
    expect(shown("billing:read")).toEqual(["Due report"]);
    expect(shown("expense:read")).toEqual(["Expenses"]);
    expect(shown("business:read")).not.toContain("Case-wise report");
    expect(shown("business:read", "order:read", "billing:read")).toContain("Case-wise report");
  });

  it.each([
    ["daily business", DailyPage, "business:read"],
    ["expenses", ExpensesPage, "expense:read"],
    ["referral business", ReferralsPage, "business:read"],
    ["business analysis", AnalysisPage, "business:read"],
    ["the due report", DuesPage, "billing:read"],
    ["the case-wise report", CasesPage, "business:read"],
  ])("refuses %s without its permission", (name, Page, code) => {
    permissions.delete(code);
    render(<Page />);
    expect(screen.getByText(`No access to ${name}`)).toBeTruthy();
  });
});

describe("daily business", () => {
  const daily = (over: object = {}) => ({
    totals: { ...takings, ...over },
    days: [{ day: "2026-12-20", ...takings, ...over }],
    methods: [{ method: "UPI", count: 2, amount: "500.00" }],
    collectors: [{ name: null, count: 2, amount: "500.00" }],
  });

  it("states what is left over, and who took the money", async () => {
    api.answers["business/daily"] = {
      ...daily(spent),
      categories: [{ category: "RENT", count: 1, amount: "800.00" }],
    };
    render(<DailyPage />);

    expect(await screen.findByText("20 Dec 2026")).toBeTruthy();
    expect(screen.getAllByText("-₹300.00")).toHaveLength(2);
    expect(screen.getByText("Not recorded")).toBeTruthy();
    expect(screen.getByText("Rent")).toBeTruthy();
  });

  it("says nothing of spending to a reader who may not see it", async () => {
    permissions.delete("expense:read");
    api.answers["business/daily"] = daily();
    render(<DailyPage />);

    await screen.findByText("20 Dec 2026");
    expect(screen.queryByText("Spent")).toBeNull();
    expect(screen.queryByText("Left over")).toBeNull();
    expect(screen.queryByText("Where it was spent")).toBeNull();
  });

  it("says a failed load failed, and shows no zeros", async () => {
    api.fails = true;
    render(<DailyPage />);
    expect((await screen.findByRole("alert")).textContent).toContain("Could not load");
    expect(screen.queryByText("Billed")).toBeNull();
  });
});

describe("expenses", () => {
  const expense = {
    id: "e-1",
    branchId: "b-1",
    expenseDate: "2026-12-20",
    category: "RENT",
    amount: "800.00",
    method: "CASH",
    paidTo: "Landlord",
    reference: null,
    note: null,
    status: "RECORDED",
    voidReason: null,
    version: 2,
    branch: { id: "b-1", name: "Main" },
    recordedBy: "Asha",
  };
  beforeEach(() => {
    api.answers["expenses"] = [expense];
    api.answers["expenses/e-1"] = expense;
    api.answers["expenses/summary"] = {
      count: 3,
      total: "1200.00",
      categories: [
        { category: "RENT", count: 1, total: "800.00" },
        { category: "OFFICE", count: 2, total: "400.00" },
      ],
    };
  });

  it("asks for what is missing before sending anything", async () => {
    render(<ExpensesPage />);
    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
    const drawer = within(await screen.findByRole("dialog"));
    fireEvent.click(drawer.getByRole("button", { name: "Add expense" }));

    expect(drawer.getByText("Choose what it was for.")).toBeTruthy();
    expect(sent("POST")).toHaveLength(0);
  });

  it("sends the amount as it was typed, once, for the only branch", async () => {
    render(<ExpensesPage />);
    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
    const drawer = within(await screen.findByRole("dialog"));
    fireEvent.change(drawer.getByLabelText(/^Amount/), { target: { value: "250.5" } });
    chooseOption(drawer.getByLabelText(/^Spent on/), "Rent");
    const form = drawer.getByLabelText(/^Amount/).closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sent("POST")).toHaveLength(1);
    expect(sent("POST")[0]?.body).toMatchObject({
      amount: "250.5",
      category: "RENT",
      method: "CASH",
      branchId: "b-1",
    });
  });

  it("corrects one against the version it opened", async () => {
    render(<ExpensesPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Change expense" }));
    const drawer = within(screen.getByRole("dialog"));
    fireEvent.click(drawer.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(sent("PUT")).toHaveLength(1));
    expect(sent("PUT")[0]?.body).toMatchObject({ expectedVersion: 2, amount: "800.00" });
    expect(sent("PUT")[0]?.body).not.toHaveProperty("branchId");
  });

  it("removes one only with a reason", async () => {
    render(<ExpensesPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove expense" }));
    const dialog = within(screen.getByRole("alertdialog"));
    const confirm = dialog.getByRole("button", { name: "Remove expense" });
    expect(confirm).toHaveProperty("disabled", true);

    fireEvent.change(dialog.getByLabelText(/^Reason/), { target: { value: " Typed twice " } });
    fireEvent.click(confirm);
    await waitFor(() => expect(sent("POST")).toHaveLength(1));
    expect(sent("POST")[0]).toMatchObject({
      path: "/api/v1/expenses/e-1/void",
      body: { reason: "Typed twice" },
    });
  });

  it("narrows to a category without losing the others", async () => {
    render(<ExpensesPage />);
    expect(await screen.findByText("₹1,200.00")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Office and stationery" }));

    expect(await screen.findByText("spent · 2 expenses")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Rent" })).toBeTruthy();
    expect(
      api.asked.filter((call) => call.path.endsWith("/summary") && "category" in call.query),
    ).toEqual([]);
  });

  it("offers no changes to a reader", async () => {
    permissions.delete("expense:manage");
    render(<ExpensesPage />);
    await screen.findByText("Landlord");
    expect(screen.queryByRole("button", { name: "Add expense" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove expense" })).toBeNull();
  });
});

describe("the due report", () => {
  it("adds the four ages up exactly, and lists one when it is chosen", async () => {
    api.answers["invoices/ageing"] = {
      "0_7": { count: 1, due: "0.10" },
      "8_30": { count: 1, due: "0.20" },
      "31_90": { count: 0, due: "0.00" },
      OVER_90: { count: 2, due: "100.00" },
    };
    render(<DuesPage />);

    const all = await screen.findByRole("button", { name: /All dues.*₹100\.30.*4 bills/ });
    expect(all.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /Over 90 days/ }));
    await waitFor(() =>
      expect(api.asked.at(-1)?.query).toMatchObject({ status: "OUTSTANDING", age: "OVER_90" }),
    );
  });

  it("counts days by the server's calendar", () => {
    const now = new Date("2026-12-26T00:10:00Z");
    expect(daysOld("2026-12-25T23:50:00.000Z", now)).toBe(1);
    expect(daysOld("2026-12-26T00:05:00.000Z", now)).toBe(0);
  });
});

describe("referral business", () => {
  const row = { cases: 2, patients: 2, billed: "900.00", received: "0.00", due: "900.00" };
  beforeEach(() => {
    api.answers["business/referrals"] = [
      {
        ...row,
        doctor: { id: "d-1", name: "Dr Sen", phone: null },
        share: "50.0",
        lastCaseAt: "2026-12-20T05:00:00Z",
      },
      { ...row, doctor: null, share: "50.0", lastCaseAt: "2026-12-20T05:00:00Z" },
    ];
  });

  it("opens a doctor's cases for the same days", async () => {
    render(<ReferralsPage />);
    const link = await screen.findByRole("link", { name: "Dr Sen" });
    expect(link.getAttribute("href")).toMatch(/^\/business\/cases\?doctorId=d-1&from=.+&to=/);
    expect(screen.getByText("Self (no doctor)").closest("a")).toBeNull();
  });

  it("links nowhere for a reader who may not open the cases", async () => {
    permissions.delete("order:read");
    render(<ReferralsPage />);
    expect((await screen.findByText("Dr Sen")).closest("a")).toBeNull();
  });
});

describe("business analysis", () => {
  const bucket = { start: "2026-12-20", ...takings, ...spent };
  beforeEach(() => {
    api.answers["business/analysis"] = {
      by: "day",
      totals: { ...takings, ...spent },
      previous: {
        from: "2026-12-10",
        to: "2026-12-14",
        totals: takings,
        change: { cases: "50.0", billed: "-12.5", received: null },
      },
      trend: [bucket, { ...bucket, start: "2026-12-21", billed: "400.00" }],
      patients: { total: 3, new: 1 },
      tests: [],
      departments: [],
      packages: [],
      branches: [],
    };
  });

  it("compares with the period before, in words", async () => {
    render(<AnalysisPage />);
    expect(await screen.findByText("up 50%")).toBeTruthy();
    expect(screen.getByText("down 12.5%")).toBeTruthy();
    expect(screen.getByText("none before")).toBeTruthy();
    expect(describeChange("0.0")).toBe("no change");
  });

  it("reads each day out by keyboard, and as a table", async () => {
    render(<AnalysisPage />);
    const chart = await screen.findByRole("group", { name: /Billed and received by day/ });
    fireEvent.keyDown(chart, { key: "End" });
    expect(within(chart).getByText("21 Dec 2026")).toBeTruthy();
    expect(within(chart).getByText("₹400.00")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Table"));
    expect(screen.getByRole("table", { name: "Business by day" })).toBeTruthy();
  });
});

describe("the case-wise report", () => {
  it("tells an unbilled case from a settled one", async () => {
    const order = {
      status: "CONFIRMED",
      totalAmount: "900.00",
      discountAmount: "0.00",
      netAmount: "900.00",
      createdAt: "2026-12-20T05:00:00Z",
      tests: [{ name: "Lipid Profile" }],
    };
    const bill = { id: "i", discount: "100.00", total: "800.00" };
    api.answers["orders"] = [
      { ...order, id: "1", orderNumber: "2600001", bill: null },
      {
        ...order,
        id: "2",
        orderNumber: "2600002",
        bill: { ...bill, status: "PAID", paidAmount: "800.00", balanceAmount: "0.00" },
      },
    ];
    api.answers["orders/money"] = { ...takings, notBilled: { cases: 1, value: "900.00" } };
    render(<CasesPage />);

    const unbilled = within((await screen.findByText("2600001")).closest("tr")!);
    expect(unbilled.getByText("Not billed")).toBeTruthy();
    const paid = within(screen.getByText("2600002").closest("tr")!);
    // The bill's own discount, not the case's.
    expect(paid.getByText("₹100.00")).toBeTruthy();
    expect(paid.queryByText("Not billed")).toBeNull();
    expect(api.asked.every((call) => call.query.status === "LIVE")).toBe(true);
  });
});

describe("a downloaded file", () => {
  const columns = [{ header: "Value", value: (row: string) => row }];

  it("holds nothing a spreadsheet would run, and keeps negative amounts", () => {
    expect(toCsv(columns, ["=1+1", "@x", "-5.00", 'a "b", c'])).toBe(
      ["Value", "'=1+1", "'@x", "-5.00", '"a ""b"", c"'].join("\r\n"),
    );
  });

  it("reads every page, and refuses to leave rows out", async () => {
    api.answers["expenses"] = ["row"];
    api.pages = 3;
    expect(await readAll("/api/v1/expenses", {})).toHaveLength(3);
    api.pages = 1000;
    await expect(readAll("/api/v1/expenses", {})).rejects.toThrow("Too many rows");
  });
});

it("marks a money axis at round figures", () => {
  expect(niceScale(32_100)).toEqual({ top: 40_000, ticks: [0, 10_000, 20_000, 30_000, 40_000] });
  expect(niceScale(0).ticks).toEqual([0]);
  expect([950, 2_500, 150_000, 20_000_000].map(shortRupees)).toEqual([
    "₹950",
    "₹2.5K",
    "₹1.5L",
    "₹2Cr",
  ]);
});
