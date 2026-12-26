// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

import DashboardPage from "@/app/(app)/dashboard/page";
import type { DashboardSummary } from "./types";

let summary: DashboardSummary;

vi.mock("@/lib/api-client", () => ({
  ApiError: class extends Error {},
  apiRequest: () => Promise.resolve({ data: summary }),
}));
vi.mock("@/lib/auth-context", () => {
  const can = () => true;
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

afterEach(cleanup);

const base = { date: "2026-12-12", branchIds: ["b-1"] };

describe("the dashboard body", () => {
  it("runs the steps in the laboratory's order, leaving out one it was not sent", async () => {
    // No `awaitingResults` (no `result:read`) and no `results` section.
    summary = {
      ...base,
      samples: { awaitingCollection: 3, awaitingReception: 0, oldestPending: [] },
      reports: { awaitingRelease: 1, oldestAwaiting: [] },
    };
    render(<DashboardPage />);

    const region = await screen.findByRole("region", { name: "Work waiting at each step" });
    const steps = within(region).getAllByRole("listitem");
    expect(steps.map((step) => step.textContent)).toEqual([
      "CollectionNot yet drawn3",
      "ReceptionDrawn, not received0",
      "ReleaseGenerated, not released1",
    ]);
  });

  it("states a clear queue, and says nothing of one it was not sent", async () => {
    summary = { ...base, orders: { today: 0, active: 0, urgent: [] } };
    render(<DashboardPage />);

    expect(await screen.findByText("No urgent cases are open.")).toBeTruthy();
    expect(screen.queryByText("Every bill is settled.")).toBeNull();
    expect(screen.queryByText("Work waiting at each step")).toBeNull();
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

    expect(
      await screen.findByRole("link", { name: /View all 7.*Bills with a balance/ }),
    ).toBeTruthy();
    expect(screen.getByText("INV-1 · P-1")).toBeTruthy();
  });
});
