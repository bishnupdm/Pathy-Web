// @vitest-environment jsdom

import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

/**
 * The bill's context rail.
 *
 * What is pinned here is the behaviour that makes a rail which starts
 * **minimised** honest, rather than the look of it:
 *
 * 1. Minimised, it still names every section it holds — one labelled
 *    control each — and shows none of their contents.
 * 2. Opening it from a section's control opens that section, so a reader
 *    who went looking for the patient is not handed a list to search.
 * 3. A section with nothing behind it is **absent, not empty**: no
 *    `report:read` means no reports row at all, and the same for a list
 *    that came back empty or failed.
 * 4. "Referred by" is always listed, because "Self" is an answer.
 */

/** Set per test. */
let permissions: string[] = [];
let earlierBills: unknown[] = [];
let reports: unknown[] = [];

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (code: string) => permissions.includes(code) }),
}));

vi.mock("@/lib/api-client", () => ({
  apiRequest: (path: string) =>
    path.endsWith("/reports")
      ? Promise.resolve({ data: reports })
      : Promise.resolve({ data: earlierBills }),
}));

const patient = {
  id: "p-1",
  patientCode: "PAT-2026-00044",
  firstName: "Ramesh",
  lastName: "Kumar",
  gender: "MALE",
  phone: "9876543210",
};

const invoice = {
  id: "i-1",
  invoiceNumber: "INV-2026-00231",
  orderId: "o-1",
  balanceAmount: "650.00",
  status: "PARTIALLY_PAID" as const,
  order: {
    id: "o-1",
    orderNumber: "ORD-2026-00891",
    visit: { id: "v-1", doctor: { id: "d-1", name: "Dr Anita Rao" } },
  },
};

/**
 * The rail with its own collapse state, as the page gives it: the page owns
 * the preference because it sizes a grid track from it, so a test that held
 * the prop fixed would not exercise the open-from-minimised path at all.
 */
const order = {
  id: "o-1",
  orderNumber: "ORD-2026-00891",
  items: [
    {
      id: "it-1",
      testId: "t-1",
      packageId: null,
      status: "PENDING",
      price: "350.00",
      discount: "0.00",
      netAmount: "350.00",
      test: { id: "t-1", name: "Complete Blood Count", code: "CBC" },
    },
  ],
  visit: { id: "v-1" },
};

function Harness({
  startCollapsed = true,
  withOrder = false,
}: {
  startCollapsed?: boolean;
  withOrder?: boolean;
}) {
  const [collapsed, setCollapsed] = useState(startCollapsed);
  const { BillContext } = mod;

  return (
    <BillContext
      invoice={invoice as never}
      order={withOrder ? (order as never) : null}
      patient={patient as never}
      collapsed={collapsed}
      onToggleCollapsed={() => setCollapsed((value) => !value)}
    />
  );
}

let mod: typeof import("./bill-context");

beforeEach(async () => {
  permissions = [];
  earlierBills = [];
  reports = [];
  mod = await import("./bill-context");
});

afterEach(cleanup);

async function mount(props: { startCollapsed?: boolean; withOrder?: boolean } = {}) {
  await act(async () => {
    render(<Harness {...props} />);
  });
}

describe("the context rail", () => {
  it("starts as a strip that names its sections and shows none of them", async () => {
    earlierBills = [
      {
        id: "i-0",
        invoiceNumber: "INV-2026-00119",
        status: "PAID",
        balanceAmount: "0.00",
        createdAt: "2026-11-30T05:00:00.000Z",
      },
    ];
    await mount();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Billing history (1)" })).toBeTruthy();
    });

    expect(screen.getByRole("button", { name: "Patient info" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Referring doctor" })).toBeTruthy();
    // Named, not opened: no detail from any section is on the page.
    expect(screen.queryByText("Ramesh Kumar")).toBeNull();
    expect(screen.queryByText("Dr Anita Rao")).toBeNull();
    expect(screen.queryByText("INV-2026-00119")).toBeNull();
  });

  it("opens on the section whose control was pressed", async () => {
    await mount();

    await act(async () => {
      await userEvent.click(screen.getByRole("button", { name: "Patient info" }));
    });

    const row = screen.getByRole("button", { name: /Patient info/ });
    expect(row.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Ramesh Kumar")).toBeTruthy();

    // And the rail is open rather than the section merely being marked so.
    expect(screen.getByRole("button", { name: "Minimise details" })).toBeTruthy();
  });

  it("leaves every section shut when the rail itself is opened", async () => {
    await mount();

    await act(async () => {
      await userEvent.click(screen.getByRole("button", { name: "Show details" }));
    });

    const row = screen.getByRole("button", { name: /Patient info/ });
    expect(row.getAttribute("aria-expanded")).toBe("false");
    // Rendered for `aria-controls`, but hidden — not readable, not in the
    // accessibility tree.
    expect(screen.getByText("Ramesh Kumar").closest("[hidden]")).not.toBeNull();
  });

  it("omits the reports section entirely without report:read", async () => {
    reports = [
      {
        id: "r-1",
        reportNumber: "REP-1",
        status: "RELEASED",
        orderId: "o-1",
        createdAt: "2026-12-01T05:00:00.000Z",
      },
    ];
    await mount();

    // The permission gate holds even though the stub would answer.
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Patient info" })).toBeTruthy();
    });
    expect(screen.queryByRole("button", { name: /Recent lab reports/ })).toBeNull();
  });

  it("lists the reports section with report:read and reports to show", async () => {
    permissions = ["report:read"];
    reports = [
      {
        id: "r-1",
        reportNumber: "REP-1",
        status: "RELEASED",
        orderId: "o-1",
        createdAt: "2026-12-01T05:00:00.000Z",
      },
    ];
    await mount();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Recent lab reports (1)" })).toBeTruthy();
    });
  });

  it("carries the charged lines, which are the readable copy of the paper", async () => {
    permissions = ["order:read"];
    await mount({ withOrder: true });

    await act(async () => {
      await userEvent.click(screen.getByRole("button", { name: "What was charged (1)" }));
    });

    expect(screen.getByText("Complete Blood Count")).toBeTruthy();
    // The server's own decimal string, formatted — never recomputed.
    expect(screen.getByText("₹350.00")).toBeTruthy();
  });

  it("omits the charges section without order:read", async () => {
    await mount({ withOrder: true });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Patient info" })).toBeTruthy();
    });
    expect(screen.queryByRole("button", { name: /What was charged/ })).toBeNull();
  });

  it("omits a section whose list came back empty", async () => {
    permissions = ["report:read"];
    await mount();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Patient info" })).toBeTruthy();
    });
    expect(screen.queryByRole("button", { name: /Billing history/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Recent lab reports/ })).toBeNull();
    // The referring doctor is never omitted: Self is an answer.
    expect(screen.getByRole("button", { name: "Referring doctor" })).toBeTruthy();
  });
});
