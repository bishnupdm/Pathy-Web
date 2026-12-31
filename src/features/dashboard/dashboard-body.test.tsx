// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import DashboardPage from "@/app/(app)/dashboard/page";
import type { ActivityEntry } from "@/features/activity/describe";
import { daysAgo } from "@/components/ui/filter-date-range";
import { todayIso } from "@/lib/format";
import { queryClient } from "@/lib/query-client";
import type { DashboardSummary } from "./types";

let summary: DashboardSummary;
/** What everything but the dashboard's own endpoint answers. The rest refuse. */
let answers: Record<string, unknown> = {};
let asked: string[] = [];
let refused: string[] = [];

vi.mock("@/lib/api-client", () => ({
  ApiError: class extends Error {},
  apiRequest: (path: string) => {
    asked.push(path);
    if (path === "/api/v1/dashboard") return Promise.resolve({ data: summary });
    return path in answers
      ? Promise.resolve({ data: answers[path] })
      : Promise.reject(new Error("refused"));
  },
}));
vi.mock("@/lib/auth-context", () => {
  const can = (code: string) => !refused.includes(code);
  const user = { email: "a@lab.test" };
  return { useAuth: () => ({ can, user }) };
});
vi.mock("@/lib/branch-context", () => ({
  useBranch: () => ({ branchId: "" }),
  branchFilter: () => undefined,
}));
vi.mock("next/navigation", () => {
  const router = { push: vi.fn(), replace: vi.fn() };
  return { useRouter: () => router };
});

afterEach(() => {
  cleanup();
  answers = {};
  asked = [];
  refused = [];
  queryClient.clear();
});

const base = { date: "2026-12-12", branchIds: ["b-1"] };

describe("the dashboard body", () => {
  it("offers no specimen steps, collection or verification, even when sent", async () => {
    summary = {
      ...base,
      samples: { awaitingCollection: 3, awaitingReception: 1, oldestPending: [] },
      results: { awaitingVerification: 2, oldestAwaiting: [] },
      reports: { awaitingRelease: 1, oldestAwaiting: [] },
    };
    render(<DashboardPage />);

    expect(await screen.findByText("Nothing is waiting to go out.")).toBeTruthy();
    expect(screen.queryByText("Work waiting at each step")).toBeNull();
    expect(screen.queryByText("Nothing is waiting to be drawn.")).toBeNull();
    expect(screen.queryByText("Nothing is waiting to be signed off.")).toBeNull();
  });

  it("states a clear queue, and says nothing of one it was not sent", async () => {
    summary = { ...base, billing: { outstanding: "0.00", unpaidCount: 0, unpaid: [] } };
    render(<DashboardPage />);

    expect(await screen.findByText("Every bill is settled.")).toBeTruthy();
    expect(screen.queryByText("Nothing is waiting to go out.")).toBeNull();
  });

  it("opens the Reports page for the reports that wait, a month of them", async () => {
    const waits = {
      id: "r-1",
      reportNumber: "R2600006",
      status: "GENERATED",
      generatedAt: "2026-12-12T00:00:00Z",
      patientName: "Meera Iyer",
      patientCode: "P10001",
    };
    summary = { ...base, reports: { awaitingRelease: 7, oldestAwaiting: [waits] } };
    render(<DashboardPage />);

    // The count is not on the link, which can open on another number of them.
    const link = await screen.findByRole("link", {
      name: "View all: 7 reports awaiting release",
    });
    expect(link.getAttribute("href")).toBe(
      `/report-register?from=${daysAgo(29)}&to=${todayIso()}&stage=FINAL`,
    );
  });

  it("does not mention urgent cases when there are none", async () => {
    summary = { ...base, orders: { today: 0, active: 0, urgent: [] } };
    render(<DashboardPage />);

    expect(await screen.findByText("Cases today")).toBeTruthy();
    expect(screen.queryByText(/urgent/i)).toBeNull();
    expect(screen.queryByText("Needs attention")).toBeNull();
  });

  it("gives a queue its full count, not the number of rows shown", async () => {
    summary = {
      ...base,
      billing: {
        outstanding: "500.00",
        unpaidCount: 7,
        unpaid: [
          {
            id: "i-1",
            invoiceNumber: "INV-1",
            balanceAmount: "500.00",
            total: "500.00",
            status: "UNPAID",
            createdAt: "2026-12-12T00:00:00Z",
            patientName: "Meera Iyer",
            patientCode: "P-1",
          },
        ],
      },
    };
    render(<DashboardPage />);

    expect(await screen.findByRole("link", { name: /View all 7.*Payments due/ })).toBeTruthy();
    expect(screen.getByText("INV-1 · P-1")).toBeTruthy();
  });

  it("shows recent transactions and activities, and marks a voided payment", async () => {
    const payment = {
      id: "p-1",
      paymentNumber: "PAY-1",
      amount: "100.00",
      method: "CASH" as const,
      status: "VOIDED" as const,
      paidAt: "2026-12-12T09:00:00Z",
      invoiceId: "i-1",
      invoiceNumber: "INV-1",
      patientName: "Meera Iyer",
      patientCode: "P-1",
    };
    summary = {
      ...base,
      billing: { outstanding: "0.00", unpaidCount: 0, unpaid: [], recentPayments: [payment] },
    };
    const entries: Partial<ActivityEntry>[] = [
      {
        id: "a-1",
        entity: "payments",
        action: "void",
        entityLabel: "PAY-1",
        actorName: "Asha Rao",
        createdAt: new Date().toISOString(),
      },
    ];
    answers = { "/api/v1/audit-logs": entries };
    render(<DashboardPage />);

    expect(await screen.findByText("Recent transactions")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Meera Iyer/ }).getAttribute("href")).toBe(
      "/billing/i-1",
    );
    expect(screen.getByText("VOIDED")).toBeTruthy();
    expect(await screen.findByText("Voided payment")).toBeTruthy();
    expect(screen.getByText("PAY-1 · Asha Rao")).toBeTruthy();
  });

  it("leaves out transactions it was not sent", async () => {
    summary = { ...base, billing: { outstanding: "0.00", unpaidCount: 0, unpaid: [] } };
    render(<DashboardPage />);

    expect(await screen.findByText("Payments due")).toBeTruthy();
    expect(screen.queryByText("Recent transactions")).toBeNull();
  });

  const takings = (billed: string, received: string) => ({ cases: 1, billed, received });
  const business = {
    "/api/v1/business/analysis": {
      by: "day",
      totals: takings("1300.00", "900.00"),
      previous: {
        from: daysAgo(13),
        to: daysAgo(7),
        totals: takings("1000.00", "900.00"),
        change: { billed: "30.0", received: "0.0" },
      },
      trend: [
        { start: daysAgo(1), ...takings("800.00", "500.00") },
        { start: todayIso(), ...takings("500.00", "400.00") },
      ],
      patients: null,
      tests: [{ name: "Lipid profile", count: 3, value: "900.00" }],
      departments: [],
      packages: [],
      branches: [],
    },
    "/api/v1/business/daily": { methods: [{ method: "UPI", count: 2, amount: "400.00" }] },
  };

  it("compares today with yesterday and draws the period", async () => {
    summary = base;
    answers = business;
    render(<DashboardPage />);

    expect((await screen.findByRole("link", { name: /Billed today/ })).textContent).toContain(
      "₹500.00",
    );
    expect(await screen.findByText("₹800.00 yesterday")).toBeTruthy();
    expect(await screen.findByText("up 30%")).toBeTruthy();
    expect(screen.getByText("Lipid profile")).toBeTruthy();
    expect(await screen.findByText("2 payments")).toBeTruthy();
  });

  it("keeps the rest of the page when the business figures fail", async () => {
    summary = { ...base, orders: { today: 4, active: 1, urgent: [] } };
    render(<DashboardPage />);

    expect(await screen.findByText("Could not load the business figures")).toBeTruthy();
    expect(screen.getByText("Cases today")).toBeTruthy();
  });

  it("asks for no business figure without the permission for one", async () => {
    refused = ["business:read", "billing:read"];
    summary = { ...base, orders: { today: 4, active: 1, urgent: [] } };
    answers = business;
    render(<DashboardPage />);

    expect(await screen.findByText("Cases today")).toBeTruthy();
    expect(screen.queryByText("Billed today")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Business" })).toBeNull();
    expect(asked.filter((path) => /business|invoices/.test(path))).toEqual([]);
  });
});

describe("a new laboratory's welcome", () => {
  const setup = { details: true, tests: false, team: false, firstCase: false };
  const heading = () => screen.queryByRole("heading", { name: /^Welcome to/ });

  afterEach(() => window.localStorage.clear());

  it("greets nobody the server sent no steps for", async () => {
    summary = { ...base, orders: { today: 0, active: 0, urgent: [] } };
    render(<DashboardPage />);
    expect(await screen.findByText("Cases today")).toBeTruthy();
    expect(heading()).toBeNull();
  });

  it("says what is done and opens the screen for what is left", async () => {
    summary = { ...base, setup };
    render(<DashboardPage />);

    expect(await screen.findByText(/1 of 4 steps done/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /your lab's details.*Done/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Add your tests/ }).getAttribute("href")).toBe(
      "/master-data/tests",
    );
  });

  it("stays, and says so, when everything is done", async () => {
    summary = { ...base, setup: { details: true, tests: true, team: true, firstCase: true } };
    render(<DashboardPage />);
    expect(await screen.findByText(/All four steps are done/)).toBeTruthy();
  });

  it("stays closed once it is closed", async () => {
    summary = { ...base, setup };
    const { unmount } = render(<DashboardPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Close this welcome" }));
    expect(heading()).toBeNull();

    unmount();
    render(<DashboardPage />);
    expect(await screen.findByText("Dashboard")).toBeTruthy();
    expect(heading()).toBeNull();
  });
});
