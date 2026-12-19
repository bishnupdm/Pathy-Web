// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

import { NextInWorklist, sheetHrefWithContext, worklistContextQuery } from "./next-in-worklist";
import type { WorklistRow } from "./types";

/**
 * "Next in the worklist" — docs/UI_UX.md §4.4,
 * docs/UI_IMPLEMENTATION_PLAN.md §S.10 criterion 5.
 *
 * Three properties, and all three are about honesty rather than appearance:
 *
 * 1. It offers the next job in **the queue being worked**, which means the
 *    filters the list had, and the server's ordering — never a queue the
 *    browser re-derived.
 * 2. It appears only after a submission. A sheet somebody has merely opened,
 *    or opened from an order or a sample, has no queue to be next in and
 *    asks for nothing.
 * 3. It never offers the sheet it is on.
 */

const requested: string[] = [];
const rows: { current: WorklistRow[] } = { current: [] };

vi.mock("@/lib/api-client", () => ({
  apiRequest: (path: string, options?: { query?: Record<string, unknown> }) => {
    const query = Object.entries(options?.query ?? {})
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => `${key}=${String(value)}`)
      .join("&");
    requested.push(query === "" ? path : `${path}?${query}`);
    return Promise.resolve({ data: rows.current });
  },
  apiData: () => Promise.resolve({}),
  ApiError: class extends Error {},
}));

const searchParams = { current: new URLSearchParams() };
vi.mock("next/navigation", () => ({
  useSearchParams: () => searchParams.current,
}));

vi.mock("@/lib/branch-context", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/branch-context")>();
  return { ...actual, useBranch: () => ({ branchId: "branch-7" }) };
});

afterEach(() => {
  cleanup();
  requested.length = 0;
  rows.current = [];
  searchParams.current = new URLSearchParams();
});

function row(overrides: Partial<WorklistRow> = {}): WorklistRow {
  return {
    orderItemId: "oi-2",
    orderId: "o-2",
    orderNumber: "ORD-2026-00983",
    priority: "ROUTINE",
    branchId: "branch-7",
    stage: "PENDING",
    test: { id: "t-2", name: "Haemoglobin", code: "HB", resultType: "QUANTITATIVE" },
    department: { id: "d-1", name: "Haematology" },
    patient: { id: "p-2", name: "Priya Sharma", code: "P-2026-004822" },
    sample: { id: "s-2", barcode: "SMP-00042", receivedAt: null },
    elapsedMinutes: 20,
    turnaroundTarget: 60,
    breached: false,
    ...overrides,
  };
}

describe("worklistContextQuery", () => {
  it("carries only the filters that are set", () => {
    expect(worklistContextQuery({ stage: "PENDING", departmentId: "", search: undefined })).toEqual(
      { stage: "PENDING" },
    );
  });

  it("carries nothing from an unfiltered worklist", () => {
    expect(worklistContextQuery({})).toEqual({});
  });
});

describe("sheetHrefWithContext", () => {
  it("routes on the discipline, as resultHref does", () => {
    expect(sheetHrefWithContext("oi-1", "MICROBIOLOGY", {})).toBe("/results/oi-1/microbiology");
    expect(sheetHrefWithContext("oi-1", "NARRATIVE", {})).toBe("/results/oi-1/narrative");
    expect(sheetHrefWithContext("oi-1", "QUANTITATIVE", {})).toBe("/results/oi-1");
    expect(sheetHrefWithContext("oi-1", undefined, {})).toBe("/results/oi-1");
  });

  it("appends the worklist's filters, and nothing when there are none", () => {
    expect(sheetHrefWithContext("oi-1", "QUANTITATIVE", { stage: "PENDING" })).toBe(
      "/results/oi-1?stage=PENDING",
    );
    expect(sheetHrefWithContext("oi-1", "QUANTITATIVE", {})).toBe("/results/oi-1");
  });
});

describe("NextInWorklist", () => {
  it("asks for nothing, and renders nothing, before a submission", async () => {
    render(<NextInWorklist orderItemId="oi-1" submissions={0} />);

    // Long enough that a request would have been recorded.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(requested).toEqual([]);
    expect(screen.queryByLabelText("Next in the worklist")).toBeNull();
  });

  it("asks the same question the list asked, with the branch from the shell", async () => {
    searchParams.current = new URLSearchParams({ stage: "PENDING", departmentId: "d-1" });
    rows.current = [row()];

    render(<NextInWorklist orderItemId="oi-1" submissions={1} />);

    await waitFor(() => {
      expect(requested.length).toBe(1);
    });

    const [path] = requested;
    expect(path).toContain("/api/v1/worklist");
    expect(path).toContain("stage=PENDING");
    expect(path).toContain("departmentId=d-1");
    // The branch is shell context, not a carried filter.
    expect(path).toContain("branchId=branch-7");
  });

  it("offers the first row the server returned, by name", async () => {
    rows.current = [row()];
    render(<NextInWorklist orderItemId="oi-1" submissions={1} />);

    await waitFor(() => {
      expect(screen.getByText(/Haemoglobin/)).toBeTruthy();
    });

    const link = screen.getByRole("link", { name: /Open next/ });
    expect(link.getAttribute("href")).toBe("/results/oi-2");
  });

  it("never offers the sheet it is on", async () => {
    // The filter still includes this line — stage "All", say — so the head
    // of the queue is the sheet already open.
    rows.current = [
      row({
        orderItemId: "oi-1",
        test: { id: "t-1", name: "Glucose", code: "GLU", resultType: "QUANTITATIVE" },
      }),
      row(),
    ];

    render(<NextInWorklist orderItemId="oi-1" submissions={1} />);

    await waitFor(() => {
      expect(screen.getByText(/Haemoglobin/)).toBeTruthy();
    });
    expect(screen.queryByText(/Glucose/)).toBeNull();
  });

  it("says the queue is clear rather than hiding itself", async () => {
    rows.current = [];
    render(<NextInWorklist orderItemId="oi-1" submissions={1} />);

    await waitFor(() => {
      expect(screen.getByText("Nothing else is waiting in this queue.")).toBeTruthy();
    });
    expect(screen.getByRole("link", { name: "Back to the worklist" })).toBeTruthy();
  });

  it("keeps the filters on the way back to the list", async () => {
    searchParams.current = new URLSearchParams({ stage: "AWAITING_VERIFICATION" });
    rows.current = [];

    render(<NextInWorklist orderItemId="oi-1" submissions={1} />);

    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Back to the worklist" })).toBeTruthy();
    });
    expect(screen.getByRole("link", { name: "Back to the worklist" }).getAttribute("href")).toBe(
      "/operations?tab=laboratory&stage=AWAITING_VERIFICATION",
    );
  });

  it("states a priority in words, never by colour alone", async () => {
    rows.current = [row({ priority: "STAT" })];
    render(<NextInWorklist orderItemId="oi-1" submissions={1} />);

    await waitFor(() => {
      expect(screen.getByText(/Stat/)).toBeTruthy();
    });
  });

  it("re-asks on a second submission rather than reusing the first answer", async () => {
    rows.current = [row()];
    const { rerender } = render(<NextInWorklist orderItemId="oi-1" submissions={1} />);

    await waitFor(() => {
      expect(requested.length).toBe(1);
    });

    rerender(<NextInWorklist orderItemId="oi-1" submissions={2} />);
    await waitFor(() => {
      expect(requested.length).toBe(2);
    });
  });
});
