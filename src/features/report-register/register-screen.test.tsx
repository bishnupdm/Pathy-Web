// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { RegisterScreen } from "./register-screen";

/**
 * The reports list: what a row offers, and what the screen says when it has
 * none. A failed load once read as a day with no work, and the tab counts
 * stayed still while the list beneath them was refreshed.
 */

const report = {
  id: "r-1",
  reportNumber: "REP-2026-000001",
  status: "RELEASED",
  versionNumber: 1,
  releasedAt: "2026-12-26T05:00:00.000Z",
  delivered: false,
};
const row = {
  orderId: "o-1",
  orderNumber: "2600001",
  registeredAt: "2026-12-26T04:00:00.000Z",
  priority: "ROUTINE",
  orderStatus: "CONFIRMED",
  stage: "NEW",
  branch: { id: "b-1", name: "Main", code: "MAIN" },
  patient: {
    id: "p-1",
    name: "Asha Rao",
    code: "P10001",
    gender: "FEMALE",
    dateOfBirth: null,
    dobIsEstimated: false,
    phone: "9000000000",
  },
  doctor: null,
  lines: { total: 2, reported: 0 },
  report: null,
  items: [
    {
      orderItemId: "x-1",
      testId: "t",
      name: "CBC",
      code: "CBC",
      resultType: "QUANTITATIVE",
      status: "PENDING",
    },
  ],
};

const { api, url, branch } = vi.hoisted(() => ({
  api: {
    rows: [] as unknown[],
    fails: false,
    lists: [] as Record<string, unknown>[],
    summaries: [] as Record<string, unknown>[],
  },
  url: { search: "" },
  branch: { canChoose: false },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/report-register",
  useSearchParams: () => new URLSearchParams(url.search),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ can: () => true }) }));
vi.mock("@/lib/branch-context", () => ({
  branchFilter: () => undefined,
  useBranch: () => ({ branchId: "", canChoose: branch.canChoose, selected: null }),
}));
vi.mock("@/features/master-data/use-catalogue-options", () => ({
  useCatalogueOptions: () => [],
}));
vi.mock("@/lib/use-toast", () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/lib/api-client", () => {
  class ApiError extends Error {}
  return {
    ApiError,
    apiRequest: (path: string, options: { query: Record<string, unknown> }) => {
      if (path.endsWith("/summary")) {
        api.summaries.push(options.query);
        return Promise.resolve({
          data: {
            from: "",
            to: "",
            total: 1,
            counts: { NEW: 1, IN_PROGRESS: 0, FINAL: 0, SIGNED_OFF: 0, AMENDED: 0 },
            delivered: 0,
            released: 0,
          },
        });
      }
      api.lists.push(options.query);
      return api.fails
        ? Promise.reject(new ApiError("The server is unavailable."))
        : Promise.resolve({
            data: api.rows,
            meta: { page: 1, pageSize: 25, total: api.rows.length },
          });
    },
    apiData: () => Promise.resolve([]),
  };
});

describe("the reports list", () => {
  beforeEach(() => {
    api.rows = [row];
    api.fails = false;
    api.lists = [];
    api.summaries = [];
    url.search = "";
    branch.canChoose = false;
  });
  afterEach(cleanup);

  it("recounts the tabs when the list is refreshed", async () => {
    render(<RegisterScreen />);
    await screen.findByText("2600001");
    expect(api.summaries).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Refresh the register" }));
    await waitFor(() => expect(api.summaries).toHaveLength(2));
    expect(api.lists).toHaveLength(2);
  });

  it("offers a retry in place of the list when it cannot be loaded", async () => {
    api.fails = true;
    render(<RegisterScreen />);

    expect(await screen.findByText("The server is unavailable.")).toBeTruthy();
    expect(screen.queryByText(/Nothing was registered/)).toBeNull();

    api.fails = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("2600001")).toBeTruthy();
  });

  it("dates a row only when the window covers several days", async () => {
    render(<RegisterScreen />);
    await screen.findByText("2600001");
    expect(screen.queryByText(/26 Dec/)).toBeNull();
    cleanup();

    url.search = "from=2026-12-20&to=2026-12-26";
    render(<RegisterScreen />);
    // With its time, which is the row's: the day buttons above may name that day too.
    // The year is there once it is not this one.
    expect(await screen.findByText(/26 Dec( 2026)?, /)).toBeTruthy();
  });

  it("offers the eye only where the next step opens something else", async () => {
    render(<RegisterScreen />);
    expect(await screen.findByRole("link", { name: "Enter results" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /^View/ })).toBeNull();
    cleanup();

    api.rows = [{ ...row, stage: "SIGNED_OFF", report: { ...report, delivered: true } }];
    render(<RegisterScreen />);
    const view = await screen.findByRole("link", { name: "View report" });
    expect(view.getAttribute("href")).toBe("/reports/r-1");
  });

  it("names the branch only while several are on the list", async () => {
    render(<RegisterScreen />);
    await screen.findByText("2600001");
    expect(screen.queryByText("MAIN")).toBeNull();
    cleanup();

    branch.canChoose = true;
    render(<RegisterScreen />);
    expect(await screen.findByText("MAIN")).toBeTruthy();
  });

  it("narrows the counts by the filters the list is narrowed by", async () => {
    url.search = "priority=STAT&delivery=UNSENT&doctorId=d-1&stage=SIGNED_OFF";
    api.rows = [];
    render(<RegisterScreen />);

    expect(await screen.findByText("No registrations match these filters.")).toBeTruthy();
    const narrowing = { priority: "STAT", delivery: "UNSENT", doctorId: "d-1" };
    expect(api.lists[0]).toMatchObject({ ...narrowing, stage: "SIGNED_OFF", sort: "URGENT" });
    expect(api.summaries[0]).toMatchObject(narrowing);
    expect(api.summaries[0]).not.toHaveProperty("stage");
  });
});
