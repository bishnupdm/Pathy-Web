// @vitest-environment jsdom

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";

import { ORDER_ITEM_LABEL, orderItemStatusLabel } from "./types";
import type { OrderItemStatus } from "./types";

/**
 * How an ordered test's status reads on the order screen (PRA-016).
 *
 * `ItemStatus` rendered `item.status.toLowerCase()`, so the one column that
 * answers "where is this test" showed the schema's own identifier — a line
 * in progress read `in_progress`, underscore included. Every other status on
 * that page already resolved through a `*_LABEL` map.
 *
 * Two things are pinned here:
 *
 * 1. The four members map to the four words, and the **stored values are
 *    untouched** — the labels are a reading of the enum, never a rename of
 *    it.
 * 2. A value this build does not know is shown as it came, rather than
 *    blank. A lookup miss used to be invisible; silence in a status column
 *    is worse than an unfamiliar word in it.
 */

describe("ORDER_ITEM_LABEL", () => {
  it("reads each stored value as a person would say it", () => {
    expect(ORDER_ITEM_LABEL.PENDING).toBe("Pending");
    expect(ORDER_ITEM_LABEL.IN_PROGRESS).toBe("In progress");
    expect(ORDER_ITEM_LABEL.COMPLETED).toBe("Completed");
    expect(ORDER_ITEM_LABEL.CANCELLED).toBe("Cancelled");
  });

  it("covers every member of the enum, so no status can fall through", () => {
    const members: OrderItemStatus[] = ["PENDING", "IN_PROGRESS", "COMPLETED", "CANCELLED"];
    expect(Object.keys(ORDER_ITEM_LABEL).sort()).toEqual([...members].sort());
  });

  it("never shows the stored value itself for a known status", () => {
    for (const [stored, label] of Object.entries(ORDER_ITEM_LABEL)) {
      expect(label).not.toBe(stored);
      expect(label).not.toContain("_");
    }
  });
});

describe("orderItemStatusLabel", () => {
  it("resolves all four known statuses", () => {
    expect(orderItemStatusLabel("PENDING")).toBe("Pending");
    expect(orderItemStatusLabel("IN_PROGRESS")).toBe("In progress");
    expect(orderItemStatusLabel("COMPLETED")).toBe("Completed");
    expect(orderItemStatusLabel("CANCELLED")).toBe("Cancelled");
  });

  it("shows an unrecognised status as it came, rather than nothing", () => {
    // A member a later server adds. Blank would say the line has no state;
    // a guessed label would be worse still.
    expect(orderItemStatusLabel("AWAITING_REFERRAL")).toBe("AWAITING_REFERRAL");
    expect(orderItemStatusLabel("awaiting_referral")).toBe("awaiting_referral");
  });

  it("does not trim an unrecognised status — it is returned exactly as it came", () => {
    expect(orderItemStatusLabel("  AWAITING_REFERRAL  ")).toBe("  AWAITING_REFERRAL  ");
  });

  it("names a missing status rather than rendering an empty cell", () => {
    // Returning "" as it came is the one case where honesty says nothing:
    // an empty cell reads as a rendering fault, not as absent data.
    expect(orderItemStatusLabel("")).toBe("Unknown status");
  });

  it("treats a whitespace-only status as missing too", () => {
    // Indistinguishable from empty once rendered, so it must not be
    // distinguishable here either.
    expect(orderItemStatusLabel(" ")).toBe("Unknown status");
    expect(orderItemStatusLabel("   ")).toBe("Unknown status");
    expect(orderItemStatusLabel("\t")).toBe("Unknown status");
    expect(orderItemStatusLabel("\n")).toBe("Unknown status");
    expect(orderItemStatusLabel(" \t\n ")).toBe("Unknown status");
  });
});

// --------------------------------------------------------- on the screen

const order = {
  id: "o-1",
  orderNumber: "ORD-2026-00891",
  branchId: "b-1",
  patientId: "p-1",
  visitId: "v-1",
  status: "IN_PROGRESS" as const,
  priority: "ROUTINE" as const,
  totalAmount: "1150.00",
  discountAmount: "0.00",
  netAmount: "1150.00",
  version: 1,
  createdAt: "2026-12-12T04:12:00.000Z",
  patient: null,
  visit: { id: "v-1", visitNumber: "V-2026-00412" },
  branch: { id: "b-1", name: "Andheri" },
  items: [
    {
      id: "oi-1",
      testId: "t-1",
      packageId: null,
      price: "450.00",
      discount: "0.00",
      netAmount: "450.00",
      // The value this issue is about.
      status: "IN_PROGRESS" as const,
      test: { id: "t-1", name: "Lipid Profile", code: "LIPID" },
      package: null,
    },
    {
      id: "oi-2",
      testId: "t-2",
      packageId: null,
      price: "350.00",
      discount: "0.00",
      netAmount: "350.00",
      status: "PENDING" as const,
      test: { id: "t-2", name: "Complete Blood Count", code: "CBC" },
      package: null,
    },
    {
      id: "oi-3",
      testId: "t-3",
      packageId: null,
      price: "350.00",
      discount: "0.00",
      netAmount: "350.00",
      status: "COMPLETED" as const,
      test: { id: "t-3", name: "Liver Function", code: "LFT" },
      package: null,
    },
    {
      id: "oi-4",
      testId: "t-4",
      packageId: null,
      price: "0.00",
      discount: "0.00",
      netAmount: "0.00",
      status: "CANCELLED" as const,
      test: { id: "t-4", name: "Erythrocyte Sedimentation Rate", code: "ESR" },
      package: null,
    },
  ],
};

vi.mock("@/lib/api-client", () => ({
  ApiError: class extends Error {},
  apiRequest: (path: string) => {
    if (path.endsWith("/samples")) return Promise.resolve({ data: [] });
    // No report generated yet — the header's button renders its offer rather
    // than a link to one.
    if (path.endsWith("/report")) return Promise.resolve({ data: null });
    if (path.startsWith("/api/v1/invoices")) return Promise.resolve({ data: [] });
    return Promise.resolve({ data: order });
  },
  apiData: () => Promise.resolve({}),
  apiBlob: () => Promise.resolve(new Blob()),
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: () => true, user: { email: "a@lab.test" } }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/orders/o-1",
  useSearchParams: () => new URLSearchParams(),
}));

// The report button in the header reaches for the toast host, which lives in
// the shell this test does not mount.
vi.mock("@/lib/use-toast", () => ({
  useToast: () => ({ show: () => "", success: () => "", error: () => "", dismiss: () => {} }),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(cleanup);

async function openOrder() {
  const { default: OrderDetailPage } = await import("@/app/(app)/orders/[orderId]/page");

  // Stable across renders: `use()` suspends on the promise it is handed.
  const params = Promise.resolve({ orderId: "o-1" });

  await act(async () => {
    render(
      <Suspense fallback={null}>
        <OrderDetailPage params={params} />
      </Suspense>,
    );
  });

  await screen.findByText("Lipid Profile");
}

/** The status cell of the row naming this test. */
function statusOf(testName: string): string {
  const cell = screen.getByText(testName).closest("td");
  const row = cell?.closest("tr");
  if (!row) throw new Error(`no row found for ${testName}`);
  // Second cell is Status — the table is Test · Status · Price · Results.
  const cells = within(row).getAllByRole("cell");
  return cells[1]?.textContent?.trim() ?? "";
}

describe("the order screen's status column", () => {
  it("never prints a raw enum", async () => {
    await openOrder();

    const table = screen.getByRole("table");
    // The defect, exactly: `in_progress` reaching the screen.
    expect(table.textContent).not.toContain("in_progress");
    expect(table.textContent).not.toMatch(/\b[a-z]+_[a-z]+\b/);
  });

  it("reads each line's status in words", async () => {
    await openOrder();

    expect(statusOf("Lipid Profile")).toContain("In progress");
    expect(statusOf("Complete Blood Count")).toContain("Pending");
    expect(statusOf("Liver Function")).toContain("Completed");
    expect(statusOf("Erythrocyte Sedimentation Rate")).toContain("Cancelled");
  });

  it("leaves the order's own status alone", async () => {
    await openOrder();
    // `ORDER_LABEL` already governed this one; the fix must not disturb it.
    expect(screen.getAllByText("In progress").length).toBeGreaterThan(0);
  });
});
