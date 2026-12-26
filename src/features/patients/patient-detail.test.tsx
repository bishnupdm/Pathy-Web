// @vitest-environment jsdom

import { Suspense, act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import PatientDetailPage from "@/app/(app)/patients/[patientId]/page";

/**
 * The patient screen: what an edit sends, and what the history says when it
 * is long, partly unreadable or could not be loaded.
 */

const patient = {
  id: "p-1",
  patientCode: "P10001",
  firstName: "Asha",
  lastName: "Rao",
  dateOfBirth: "1992-04-11",
  dobIsEstimated: true,
  gender: "FEMALE",
  phone: "9000000000",
  email: "asha@example.com",
  address: "12 Sample Street",
  bloodGroup: null,
  version: 3,
  createdAt: "2026-12-01T05:00:00.000Z",
};
const visit = (id: string, registrations?: unknown[], status = "OPEN") => ({
  id,
  visitNumber: `VIS-${id}`,
  visitDate: "2026-12-20T05:00:00.000Z",
  status,
  doctor: null,
  branch: { id: "b-1", name: "Main", code: "MAIN" },
  ...(registrations === undefined ? {} : { registrations }),
});
const registration = (id: string, extra: object = {}) => ({
  orderId: id,
  orderNumber: `26-${id}`,
  registeredAt: "2026-12-20T05:00:00.000Z",
  priority: "ROUTINE",
  orderStatus: "CONFIRMED",
  lines: { total: 1, reported: 0 },
  items: [
    {
      orderItemId: `${id}-x`,
      testId: "t",
      name: "CBC",
      code: "CBC",
      resultType: "QUANTITATIVE",
      status: "PENDING",
    },
  ],
  netAmount: "800.00",
  stage: "NEW",
  report: null,
  bill: null,
  ...extra,
});
const bill = {
  id: "i-1",
  invoiceNumber: "INV-1",
  status: "PARTIALLY_PAID",
  total: "800.00",
  paidAmount: "300.00",
  balanceAmount: "500.00",
};
const report = {
  id: "r-1",
  reportNumber: "REP-1",
  status: "RELEASED",
  versionNumber: 1,
  releasedAt: "2026-12-21T05:00:00.000Z",
  delivered: false,
};

const { api, denied, push, consents } = vi.hoisted(() => ({
  api: {
    history: {} as Record<string, unknown>,
    total: 1,
    fails: false,
    reads: [] as { path: string; query?: Record<string, unknown> }[],
    writes: [] as { path: string; body: unknown }[],
  },
  denied: new Set<string>(),
  push: vi.fn(),
  consents: [
    { channel: "COUNTER", granted: true, recorded: false, updatedAt: null },
    { channel: "EMAIL", granted: false, recorded: false, updatedAt: null },
    { channel: "WHATSAPP", granted: true, recorded: true, updatedAt: "2026-12-20T05:00:00.000Z" },
  ],
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/patients/p-1",
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ push, replace: vi.fn() }),
}));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (code: string) => !denied.has(code) }),
}));
vi.mock("@/lib/branch-context", () => ({
  branchFilter: () => undefined,
  useBranch: () => ({ branchId: "", canChoose: false, selected: null }),
}));
vi.mock("@/features/visits/visit-form", () => ({ VisitForm: () => null }));
vi.mock("@/lib/use-toast", () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/lib/api-client", () => {
  class ApiError extends Error {
    status = 500;
  }
  return {
    ApiError,
    apiRequest: (path: string, options?: { query?: Record<string, unknown> }) => {
      api.reads.push({ path, query: options?.query });
      return api.fails
        ? Promise.reject(new ApiError("down"))
        : Promise.resolve({
            data: path.endsWith("/history") ? api.history : patient,
            meta: { page: 1, pageSize: 25, total: api.total },
          });
    },
    apiData: (path: string, options?: { method?: string; body?: unknown }) => {
      if (options?.method) {
        api.writes.push({ path, body: options.body });
        return Promise.resolve(path.endsWith("consent") ? consents : patient);
      }
      api.reads.push({ path });
      return Promise.resolve(path.endsWith("consent") ? consents : patient);
    },
  };
});

async function open() {
  // One promise for the page's life: `use` suspends again on a new one.
  const params = Promise.resolve({ patientId: "p-1" });
  await act(async () => {
    render(
      <Suspense fallback={null}>
        <PatientDetailPage params={params} />
      </Suspense>,
    );
    await params;
  });
}

describe("the patient screen", () => {
  beforeEach(() => {
    api.history = { patient, dueAmount: "500.00", visits: [visit("v-1", [registration("o-1")])] };
    api.total = 1;
    api.fails = false;
    api.reads = [];
    api.writes = [];
    denied.clear();
    push.mockClear();
  });
  afterEach(cleanup);

  it("names the patient once, with everything on record and what they owe", async () => {
    await open();
    expect(await screen.findAllByText("Asha Rao")).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Asha Rao" })).toBeTruthy();
    expect(screen.getByText("asha@example.com")).toBeTruthy();
    expect(screen.getByText("12 Sample Street")).toBeTruthy();
    expect(screen.getByText("Amount due").parentElement?.textContent).toContain("₹500.00");
  });

  it("shows an age somebody stated, and not the birth date worked out from it", async () => {
    await open();
    expect((await screen.findByText(/ y \/ F$/)).textContent).not.toContain("≈");
    expect(screen.queryByText(/Date of birth/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Edit patient" }));
    expect((await screen.findByLabelText<HTMLInputElement>(/^Date of birth/)).value).toBe("");
    expect(screen.getByText(/Not recorded\. The age on record is/)).toBeTruthy();
    cleanup();

    api.history.patient = { ...patient, dobIsEstimated: false };
    await open();
    expect(await screen.findByText("11 Apr 1992")).toBeTruthy();
  });

  it("opens Quick Bill with this patient", async () => {
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "New bill" }));
    expect(push).toHaveBeenCalledWith("/quickbill?patient=p-1");
  });

  it("sends null for a detail that was emptied, and nothing that was not touched", async () => {
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Edit patient" }));
    fireEvent.change(await screen.findByLabelText(/^Phone/), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => expect(api.writes).toHaveLength(1));
    const body = api.writes[0]!.body as Record<string, unknown>;
    expect(body.phone).toBeNull();
    // An estimated age stays estimated: saying the date again makes it exact.
    for (const key of ["dateOfBirth", "age", "ageUnit", "email", "firstName"]) {
      expect(body).not.toHaveProperty(key);
    }
  });

  it("forgets an edit that was cancelled", async () => {
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Edit patient" }));
    fireEvent.change(await screen.findByLabelText(/^First name/), { target: { value: "Wrong" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit patient" }));
    expect((await screen.findByLabelText<HTMLInputElement>(/^First name/)).value).toBe("Asha");
    expect(api.writes).toHaveLength(0);
  });

  it("lists each registration, and a visit with no tests, on its own line", async () => {
    api.history.visits = [
      visit("v-0", []),
      visit("v-1", [
        registration("o-1", { bill, report, stage: "SIGNED_OFF" }),
        registration("o-2"),
      ]),
    ];
    await open();
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(4);
    expect(screen.getByRole("link", { name: "Order tests" }).getAttribute("href")).toBe(
      "/visits/v-0/order",
    );
    expect(screen.getByRole("link", { name: "View bill" }).getAttribute("href")).toBe(
      "/billing/i-1",
    );
    expect(screen.getByRole("link", { name: "View report" }).getAttribute("href")).toBe(
      "/reports/r-1",
    );
    expect(within(table).getByText("₹500.00")).toBeTruthy();
    expect(within(table).getByText("Not billed")).toBeTruthy();
    // The status opens the report, or the results still to be entered.
    expect(screen.getByTitle("Open the report").getAttribute("href")).toBe("/reports/r-1");
    expect(screen.getByTitle("Open the results").getAttribute("href")).toBe("/results/o-2-x");
  });

  it("asks for the next page of a long history", async () => {
    api.total = 60;
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Next page" }));
    await waitFor(() =>
      expect(api.reads.filter((read) => read.path.endsWith("/history")).at(-1)?.query?.page).toBe(
        "2",
      ),
    );
  });

  it("says a failed load failed, and tries again", async () => {
    api.fails = true;
    await open();
    expect(await screen.findByText("Could not load this patient")).toBeTruthy();
    expect(screen.queryByText("Nothing has happened yet.")).toBeNull();
    api.fails = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("26-o-1")).toBeTruthy();
  });

  it("leaves out what the caller may not read", async () => {
    const bare = registration("o-1") as Record<string, unknown>;
    delete bare.bill;
    delete bare.stage;
    delete bare.report;
    api.history = { patient, visits: [visit("v-1", [bare])] };
    denied.add("billing:create");
    await open();
    await screen.findByText("26-o-1");
    for (const name of ["Due", "Report", "Actions"]) {
      expect(screen.queryByRole("columnheader", { name })).toBeNull();
    }
    expect(screen.queryByText("Amount due")).toBeNull();
    expect(screen.queryByRole("button", { name: "New bill" })).toBeNull();
  });

  it("does not ask for a history it would be refused", async () => {
    denied.add("visit:read");
    await open();
    expect(await screen.findByText(/do not have permission to view/)).toBeTruthy();
    expect(api.reads.some((read) => read.path.endsWith("/history"))).toBe(false);
  });

  it("records an agreement and a refusal", async () => {
    await open();
    const email = await screen.findByRole("switch", { name: "Email" });
    expect(email.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(email);
    await waitFor(() =>
      expect(api.writes.at(-1)?.body).toEqual({ channel: "EMAIL", granted: true }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Patient declined Email" }));
    await waitFor(() =>
      expect(api.writes.at(-1)?.body).toEqual({ channel: "EMAIL", granted: false }),
    );
  });
});
