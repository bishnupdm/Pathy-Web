// @vitest-environment jsdom

import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { CaseData } from "./use-case";

/**
 * The case sidebar — docs/UI_IMPLEMENTATION_PLAN.md §AC.
 *
 * The guarantee this pins is the one the instruction asked for: **for one
 * case the rail is the same everywhere**. It is tested at the panel, which
 * is the only thing any screen renders, so "the same on the bill and on the
 * result sheet" is a property of there being nothing else to render.
 *
 * Five properties:
 *
 * 1. Six sections, in one order, with one set of labels.
 * 2. Minimised, it names every section it holds and shows none of them.
 * 3. A section with nothing behind it is **absent, not empty** — and a
 *    failed read is not "nothing", which is why the hooks answer `null`
 *    rather than `[]`.
 * 4. **Money follows the grant, not the screen.** Without `billing:read`
 *    the Tests section lists what was ordered and no amounts, and there is
 *    no Billing section — on every screen.
 * 5. "Referred by" is always listed, because "Self" is an answer.
 */

/** Granted per test. */
let permissions: string[] = [];

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (code: string) => permissions.includes(code) }),
}));

/**
 * The panel takes its data as a prop and asks for nothing, but the module
 * it lives in imports `use-case.ts`, which imports the client — and the
 * client reads `NEXT_PUBLIC_API_URL` at import time. Stubbed so the graph
 * loads; neither function is reached from these tests.
 */
vi.mock("@/lib/api-client", () => ({
  apiData: () => Promise.resolve(null),
  apiRequest: () => Promise.resolve({ data: [] }),
  ApiError: class extends Error {},
}));

const patient = {
  id: "p-1",
  patientCode: "P-2026-000008",
  firstName: "Devtosh",
  lastName: "Maity",
  dateOfBirth: "1992-04-11",
  dobIsEstimated: false,
  gender: "MALE",
  phone: "9876543210",
  email: null,
  address: null,
  bloodGroup: "O+",
  version: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
};

const order = {
  id: "o-1",
  orderNumber: "ORD-2026-000021",
  branchId: "b-1",
  patientId: "p-1",
  visitId: "v-1",
  status: "IN_PROGRESS",
  priority: "ROUTINE",
  totalAmount: "350.00",
  discountAmount: "0.00",
  netAmount: "350.00",
  version: 1,
  createdAt: "2026-12-20T04:30:00.000Z",
  visit: { id: "v-1", visitNumber: "VIS-1", doctor: null },
  branch: { id: "b-1", name: "Main branch" },
  items: [
    {
      id: "it-1",
      testId: "t-1",
      packageId: null,
      price: "350.00",
      discount: "0.00",
      netAmount: "350.00",
      status: "PENDING",
      test: { id: "t-1", name: "Complete Blood Count", code: "CBC" },
      package: null,
    },
  ],
};

const sample = {
  id: "s-1",
  barcode: "S-2026-000026",
  branchId: "b-1",
  orderId: "o-1",
  sampleTypeId: "st-1",
  containerId: null,
  status: "COLLECTED",
  collectedAt: "2026-12-20T05:00:00.000Z",
  receivedAt: null,
  rejectedAt: null,
  rejectionReason: null,
  replacesSampleId: null,
  version: 1,
  createdAt: "2026-12-20T04:40:00.000Z",
  items: [],
};

const invoice = {
  id: "i-1",
  invoiceNumber: "INV-2026-00231",
  branchId: "b-1",
  orderId: "o-1",
  subtotal: "350.00",
  discount: "0.00",
  tax: "0.00",
  total: "350.00",
  paidAmount: "0.00",
  balanceAmount: "350.00",
  status: "ISSUED",
  version: 1,
  createdAt: "2026-12-20T04:35:00.000Z",
};

const report = {
  id: "r-1",
  reportNumber: "REP-2026-00031",
  branchId: "b-1",
  patientId: "p-1",
  orderId: "o-1",
  status: "RELEASED",
  currentVersionId: "v-1",
  currentVersionNumber: 1,
  releasedAt: "2026-12-21T07:00:00.000Z",
  createdAt: "2026-12-21T06:00:00.000Z",
  updatedAt: "2026-12-21T07:00:00.000Z",
};

function caseData(over: Partial<CaseData> = {}): CaseData {
  return {
    patient: patient as never,
    order: order as never,
    samples: [sample] as never,
    invoices: [invoice] as never,
    reports: [report] as never,
    ...over,
  };
}

function Harness({ data }: { data: CaseData }) {
  const [collapsed, setCollapsed] = useState(true);
  const { CaseContextPanel } = mod;

  return (
    <CaseContextPanel
      data={data}
      collapsed={collapsed}
      onToggleCollapsed={() => setCollapsed((value) => !value)}
    />
  );
}

let mod: typeof import("./case-context");

beforeEach(async () => {
  permissions = ["patient:read", "order:read", "sample:read", "billing:read", "report:read"];
  mod = await import("./case-context");
});

afterEach(cleanup);

async function mount(data: CaseData = caseData()) {
  await act(async () => {
    render(<Harness data={data} />);
  });
  return screen.getByRole("complementary", { name: "About this case" });
}

/** The tiles, in the order the strip renders them. */
function tiles(rail: HTMLElement): string[] {
  return within(rail)
    .getAllByRole("button")
    .map((button) => button.getAttribute("aria-label") ?? "")
    .filter((label) => label !== "Show details" && label !== "Minimise details");
}

describe("the case sidebar", () => {
  it("is six sections in one order, whatever screen it is on", async () => {
    const rail = await mount();

    expect(tiles(rail)).toEqual([
      "Patient",
      "Registration",
      "Tests (1)",
      "Specimens (1)",
      "Billing (1)",
      "Reports (1)",
    ]);
  });

  it("names its sections while minimised and shows none of them", async () => {
    const rail = await mount();

    expect(rail.textContent).not.toContain("Devtosh Maity");
    expect(rail.textContent).not.toContain("S-2026-000026");
    expect(rail.textContent).not.toContain("INV-2026-00231");
  });

  it("opens on the patient, with the case's own facts", async () => {
    await mount();

    await act(async () => {
      await userEvent.click(screen.getByRole("button", { name: "Show details" }));
    });

    const row = screen.getByRole("button", { name: /^Patient/ });
    expect(row.getAttribute("aria-expanded")).toBe("true");

    expect(screen.getByText("Devtosh Maity")).toBeTruthy();
    expect(screen.getByText("P-2026-000008")).toBeTruthy();
    // Age as at the registration, not as at today.
    expect(screen.getByText("34 y / Male")).toBeTruthy();
    expect(screen.getByText("11 Apr 1992")).toBeTruthy();
    expect(screen.getByText("9876543210")).toBeTruthy();
    expect(screen.getByText("O+")).toBeTruthy();
  });

  it("shows amounts only to a reader who may see money", async () => {
    await mount();
    await act(async () => {
      await userEvent.click(screen.getByRole("button", { name: "Tests (1)" }));
    });
    expect(screen.getByText("₹350.00")).toBeTruthy();

    cleanup();

    // The same rail, same case, a technologist reading it: the test is
    // listed and its price is not, and the Billing section is absent.
    permissions = ["patient:read", "order:read", "sample:read"];
    const rail = await mount(caseData({ invoices: null, reports: null }));

    expect(tiles(rail)).toEqual(["Patient", "Registration", "Tests (1)", "Specimens (1)"]);

    await act(async () => {
      await userEvent.click(screen.getByRole("button", { name: "Tests (1)" }));
    });
    expect(screen.getByText("Complete Blood Count")).toBeTruthy();
    expect(screen.queryByText("₹350.00")).toBeNull();
  });

  it("says Self rather than nothing when nobody referred the patient", async () => {
    await mount();

    await act(async () => {
      await userEvent.click(screen.getByRole("button", { name: "Registration" }));
    });

    expect(screen.getByText("ORD-2026-000021")).toBeTruthy();
    expect(screen.getByText("Self")).toBeTruthy();
  });

  it("omits a section with nothing behind it rather than opening on nothing", async () => {
    // Null is "not asked, in flight or failed"; the rail cannot tell those
    // apart and must not claim the patient has no reports because of any of
    // them.
    const rail = await mount(caseData({ samples: null, invoices: [], reports: null }));

    expect(tiles(rail)).toEqual(["Patient", "Registration", "Tests (1)"]);
  });

  it("marks the bill and the report that belong to this case", async () => {
    await mount();

    await act(async () => {
      await userEvent.click(screen.getByRole("button", { name: "Billing (1)" }));
    });
    // Both the bill and the report for this registration are marked, so a
    // reader can tell them from the patient's earlier visits. Two, because
    // a closed section's body is rendered and hidden rather than unmounted.
    expect(screen.getAllByText(/This case/)).toHaveLength(2);
    expect(screen.getByText("₹350.00 due")).toBeTruthy();
  });
});
