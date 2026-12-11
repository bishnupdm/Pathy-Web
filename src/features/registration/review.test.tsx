// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { OrderableTest } from "@/features/orders/types";

/**
 * Stage ③ — Review & Confirm, Phase UI-13.3.
 *
 * The screen has two states and these cases are mostly about the boundary
 * between them. What they pin, in order of how much it matters:
 *
 * 1. **One order per gesture.** Two clicks in the same tick send one
 *    `POST /api/v1/orders`, with the body the standalone screen sends.
 * 2. **A refusal loses nothing.** The selection is still there and the
 *    action is live again.
 * 3. **Before the order there are no specimen records**, so no barcode and
 *    no status — only requirements. After it, the real tubes, read from
 *    `GET /orders/:id/samples`.
 * 4. **Payment gates nothing**: billing can be skipped, part-paid or left
 *    outstanding, and the order stands in every case.
 * 5. A half-finished combined action says what stands rather than looking
 *    like a failure.
 */

// ------------------------------------------------------------------ harness

const calls: string[] = [];
const writes: { call: string; body: unknown }[] = [];

/** Answers for everything but the two paginated catalogue lists. */
const answers: { current: Record<string, unknown> } = { current: {} };

/** The two catalogues, paginated and searched the way the API does. */
const catalogue: {
  tests: OrderableTest[];
  packages: { id: string; name: string; code: string; price: string }[];
  fail: boolean;
} = { tests: [], packages: [], fail: false };

function answerFor(path: string): unknown {
  const keys = Object.keys(answers.current);
  const key =
    keys.find((candidate) => candidate === path) ??
    keys.filter((candidate) => path.startsWith(candidate)).sort((a, b) => b.length - a.length)[0];
  return key === undefined ? null : answers.current[key];
}

/** `search`, `page` and `pageSize`, as `CatalogueQueryDto` applies them. */
function paginate<T extends { name: string; code: string }>(
  rows: readonly T[],
  query: Record<string, unknown> = {},
): { data: T[]; meta: { total: number } } {
  const search = String(query.search ?? "").toLowerCase();
  const matched =
    search === ""
      ? rows
      : rows.filter(
          (row) =>
            row.name.toLowerCase().includes(search) || row.code.toLowerCase().includes(search),
        );

  const page = Number(query.page ?? 1);
  const size = Number(query.pageSize ?? 25);
  return { data: matched.slice((page - 1) * size, page * size), meta: { total: matched.length } };
}

function refuse(call: string): FakeApiError | null {
  const refusal = refusals.current[call];
  if (refusal === undefined) return null;
  if (refusal.once === true) delete refusals.current[call];
  return new FakeApiError(refusal.status, refusal.message);
}

function record(path: string, options?: { method?: string; body?: unknown }): string {
  const method = options?.method ?? "GET";
  const call = `${method} ${path}`;
  calls.push(call);
  if (method !== "GET") writes.push({ call, body: options?.body });
  return call;
}

vi.mock("@/lib/api-client", () => ({
  apiRequest: (
    path: string,
    options?: { method?: string; body?: unknown; query?: Record<string, unknown> },
  ) => {
    const refused = refuse(record(path, options));
    if (refused) return Promise.reject(refused);

    if (path === "/api/v1/tests" || path === "/api/v1/packages") {
      if (catalogue.fail) return Promise.reject(new FakeApiError(503, "Service unavailable"));
      const rows = path === "/api/v1/tests" ? catalogue.tests : catalogue.packages;
      return Promise.resolve(paginate(rows, options?.query));
    }

    const answer = answerFor(path);
    return Promise.resolve(
      answer === null
        ? { data: [], meta: { total: 0 } }
        : { data: answer, meta: { total: Array.isArray(answer) ? answer.length : 1 } },
    );
  },
  apiData: (path: string, options?: { method?: string; body?: unknown }) => {
    const refused = refuse(record(path, options));
    if (refused) return Promise.reject(refused);

    const answer = answerFor(path);
    return answer === null
      ? Promise.reject(new FakeApiError(404, "Not found"))
      : Promise.resolve(answer);
  },
  ApiError: FakeApiError,
}));

class FakeApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
  get details() {
    return [];
  }
}

const RECEPTIONIST = [
  "masterdata:read",
  "doctor:read",
  "patient:create",
  "patient:read",
  "patient:update",
  "visit:create",
  "visit:read",
  "order:create",
  "order:read",
  "billing:read",
  "billing:create",
  "payment:read",
  "payment:create",
];

const permissions = { current: [] as readonly string[] };
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: {
      userId: "u1",
      email: "r.nair@example.test",
      activeTenant: {
        tenantCode: "LAB",
        branches: [{ id: "b-1", name: "Andheri", code: "AND" }],
      },
    },
    loading: false,
    can: (permission: string) => permissions.current.includes(permission),
  }),
}));

const route = { params: new URLSearchParams() };
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/registration",
  useSearchParams: () => route.params,
}));

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), dismiss: vi.fn() };
vi.mock("@/lib/use-toast", () => ({ useToast: () => toast }));

// jsdom has no layout engine, so `offsetParent` is null for everything and
// the dialog's tabbable filter would see an empty panel.
Object.defineProperty(HTMLElement.prototype, "offsetParent", {
  configurable: true,
  get() {
    return this.parentNode as HTMLElement | null;
  },
});

afterEach(() => {
  cleanup();
  calls.length = 0;
  writes.length = 0;
  answers.current = {};
  refusals.current = {};
  catalogue.tests = [];
  catalogue.packages = [];
  catalogue.fail = false;
  permissions.current = [];
  route.params = new URLSearchParams();
  vi.restoreAllMocks();
});

// --------------------------------------------------------------- the records

const patient = {
  id: "p-1",
  patientCode: "P-2026-004821",
  firstName: "Ramesh",
  lastName: "Kulkarni",
  dateOfBirth: "1984-02-01",
  dobIsEstimated: false,
  gender: "MALE",
  phone: "9820000000",
  email: null,
  address: null,
  bloodGroup: null,
  version: 1,
  createdAt: "2026-12-01T04:00:00.000Z",
};

const visit = {
  id: "v-1",
  visitNumber: "V-2026-00412",
  branchId: "b-1",
  patientId: "p-1",
  doctorId: null,
  visitDate: "2026-12-01T04:05:00.000Z",
  status: "OPEN",
  notes: null,
  version: 1,
  branch: { id: "b-1", name: "Andheri", code: "AND" },
};

const aTest = (
  overrides: Partial<OrderableTest> & { id: string; name: string },
): OrderableTest => ({
  code: overrides.id.toUpperCase(),
  price: "100.00",
  departmentId: null,
  requiresSpecimen: true,
  sampleTypeId: "serum",
  containerId: "gold",
  resultType: "QUANTITATIVE",
  turnaroundTime: null,
  ...overrides,
});

const CBC = aTest({
  id: "t-cbc",
  name: "Complete blood count",
  code: "CBC",
  price: "300.00",
  departmentId: "d-haem",
  sampleTypeId: "edta",
  containerId: "lavender",
});

const LFT = aTest({
  id: "t-lft",
  name: "Liver function test",
  code: "LFT",
  price: "500.00",
  departmentId: "d-bio",
});

/** Declared as needing no specimen at all — a configuration choice. */
const CONSULT = aTest({
  id: "t-con",
  name: "Consultation",
  code: "CON",
  price: "200.00",
  requiresSpecimen: false,
  sampleTypeId: null,
  containerId: null,
});

/** Needs a specimen and names no type: a misconfiguration, not a choice. */
const UNCONFIGURED = aTest({
  id: "t-vitd",
  name: "Vitamin D",
  code: "VITD",
  price: "900.00",
  departmentId: "d-bio",
  requiresSpecimen: true,
  sampleTypeId: null,
  containerId: null,
});

function seedMasters() {
  answers.current["/api/v1/departments"] = [
    { id: "d-bio", name: "Biochemistry", code: "BIO" },
    { id: "d-haem", name: "Haematology", code: "HAEM" },
  ];
  answers.current["/api/v1/sample-types"] = [
    { id: "serum", name: "Serum", code: "SER" },
    { id: "edta", name: "EDTA whole blood", code: "EDTA" },
  ];
  answers.current["/api/v1/containers"] = [
    { id: "gold", name: "Gold-top SST", code: "SST" },
    { id: "lavender", name: "Lavender EDTA", code: "LAV" },
    { id: "citrate", name: "Citrate", code: "CIT" },
  ];
  answers.current["/api/v1/patients/p-1"] = patient;
  answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [visit] };
  answers.current["/api/v1/visits/v-1"] = visit;
}

/** The workspace, at whichever stage the URL asks for. */
async function renderWorkspace(query: string, codes: readonly string[] = RECEPTIONIST) {
  permissions.current = codes;
  seedMasters();
  route.params = new URLSearchParams(query);

  // The workspace keeps its state in the URL, so the URL is what these
  // cases read back. `replaceState` is what it writes with.
  vi.spyOn(window.history, "replaceState").mockImplementation(
    (_data: unknown, _unused: string, url?: string | URL | null) => {
      route.params = new URLSearchParams(String(url ?? "").split("?")[1] ?? "");
    },
  );

  const { default: RegistrationPage } = await import("@/app/(app)/registration/page");
  return render(<RegistrationPage />);
}

/**
 * The review, reached the way a receptionist reaches it: through the
 * catalogue.
 *
 * There is no shortcut, and that is the point — a selection is held in the
 * browser, so the only way to a review of one is to have chosen it. A
 * reload lands back on the catalogue instead, which `resolveStep` decides
 * and the rail suite pins.
 */
async function openReview(names: readonly RegExp[] = [/Liver function test/]) {
  catalogue.tests = [LFT, CBC, CONSULT, UNCONFIGURED];
  await renderWorkspace("patient=p-1&visit=v-1&step=tests");
  await screen.findByRole("listbox", { name: "Tests and packages" });

  for (const name of names) {
    await userEvent.click(screen.getByRole("option", { name }));
  }

  await userEvent.click(screen.getByRole("button", { name: /Review Registration/ }));
  await screen.findByRole("heading", { name: "Patient and visit" });
}

/** The order the server answers with, and the one the workspace re-reads. */
function seedOrder(over: Record<string, unknown> = {}) {
  const placed = {
    id: "o-1",
    orderNumber: "ORD-2026-00982",
    branchId: "b-1",
    patientId: "p-1",
    visitId: "v-1",
    status: "CONFIRMED",
    priority: "ROUTINE",
    totalAmount: "500.00",
    discountAmount: "0.00",
    netAmount: "500.00",
    version: 1,
    createdAt: "2026-12-01T04:10:00.000Z",
    items: [
      {
        id: "oi-1",
        testId: "t-lft",
        packageId: null,
        price: "500.00",
        discount: "0.00",
        netAmount: "500.00",
        status: "PENDING",
        test: { id: "t-lft", name: "Liver function test", code: "LFT" },
        package: null,
      },
    ],
    ...over,
  };

  answers.current["/api/v1/orders"] = placed;
  answers.current["/api/v1/orders/o-1"] = placed;
  answers.current["/api/v1/orders/o-1/samples"] = [];
  return placed;
}

const anInvoice = (over: Record<string, unknown> = {}) => ({
  id: "i-1",
  invoiceNumber: "INV-2026-00231",
  branchId: "b-1",
  orderId: "o-1",
  subtotal: "500.00",
  discount: "0.00",
  tax: "0.00",
  total: "500.00",
  paidAmount: "0.00",
  balanceAmount: "500.00",
  status: "ISSUED",
  version: 1,
  createdAt: "2026-12-01T04:12:00.000Z",
  order: { id: "o-1", orderNumber: "ORD-2026-00982", patientId: "p-1" },
  branch: { id: "b-1", name: "Andheri" },
  ...over,
});

/** A refusal the server should answer one request with, keyed `METHOD /path`. */
const refusals: { current: Record<string, { status: number; message: string; once?: boolean }> } = {
  current: {},
};

// ----------------------------------------------------------------- the cases

/** The summary column, which is where the money and the act both live. */
const summary = () => screen.getByRole("complementary", { name: "Order and billing summary" });

/** The emphasised row of a `MoneySummary` — the figure read out loud. */
function totalOf(label: string): string {
  const block = within(summary()).getByLabelText(label);
  return within(block).getAllByRole("definition").at(-1)?.textContent ?? "";
}

describe("the review, before the order exists", () => {
  it("summarises the patient, the visit, the tests and the money", async () => {
    await openReview();

    // Section ① — the seven facts the brief names, from the records.
    const identity = screen.getByRole("region", { name: "Patient and visit" });
    expect(within(identity).getByText("P-2026-004821")).toBeTruthy();
    expect(within(identity).getByText("Ramesh Kulkarni")).toBeTruthy();
    expect(within(identity).getByText("Male · 42y")).toBeTruthy();
    expect(within(identity).getByText("9820000000")).toBeTruthy();
    expect(within(identity).getByText("Andheri")).toBeTruthy();
    expect(within(identity).getByText("Walk-in")).toBeTruthy();
    expect(within(identity).getByText("V-2026-00412")).toBeTruthy();

    // Section ② — the line, with its department, and what it comes to.
    const tests = screen.getByRole("region", { name: "Tests to be ordered" });
    expect(within(tests).getByRole("columnheader", { name: "Department" })).toBeTruthy();
    expect(within(tests).getByText("Biochemistry (BIO)")).toBeTruthy();
    expect(within(tests).getByText("Liver function test")).toBeTruthy();
    expect(within(tests).getByText(/Priority: Routine/)).toBeTruthy();

    // Section ④ — totals worked out in integer paise, and the two figures
    // that cannot exist yet said to be absent rather than shown as zero.
    expect(totalOf("Order totals")).toBe("₹500.00");
    expect(within(summary()).getByText(/Nothing is received or outstanding yet/)).toBeTruthy();

    expect(writes).toHaveLength(0);
  });

  it("shows requirements, not records, while no specimen exists", async () => {
    await openReview();

    const specimens = screen.getByRole("region", { name: "Specimens" });
    expect(within(specimens).getByText(/No specimen record exists yet/)).toBeTruthy();
    expect(within(specimens).getByText("Serum (SER)")).toBeTruthy();
    expect(within(specimens).getByText("Tube 1")).toBeTruthy();
    // Nothing has been drawn, so there is nothing to draw: no barcode, no
    // collection status, and no request for either.
    expect(within(specimens).queryByText(/Awaiting collection/)).toBeNull();
    expect(calls.some((call) => call.includes("/samples"))).toBe(false);
  });

  it("returns to the patient and to the tests to be edited", async () => {
    await openReview();

    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("tab", { name: /1. Patient & Visit/ })).toHaveProperty(
      "ariaSelected",
      "true",
    );

    await userEvent.click(screen.getByRole("tab", { name: /3. Review & Confirm/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Edit Tests" }));
    expect(screen.getByRole("tab", { name: /2. Tests/ })).toHaveProperty("ariaSelected", "true");
    // And the selection survived both detours.
    expect(
      within(await screen.findByRole("region", { name: /^Selected/ })).getByRole("heading", {
        name: "Selected (1)",
      }),
    ).toBeTruthy();
  });

  it("places the order with the body the standalone screen sends", async () => {
    await openReview();
    seedOrder();

    await userEvent.click(screen.getByRole("button", { name: "Place Order" }));

    await waitFor(() => {
      expect(writes.map((write) => write.call)).toEqual(["POST /api/v1/orders"]);
    });
    // The visit names the patient and the branch, and no amount travels
    // with it (`CreateOrderDto`).
    expect(writes[0]?.body).toEqual({
      visitId: "v-1",
      priority: "ROUTINE",
      items: [{ testId: "t-lft" }],
    });
    // The id is saved where a refresh will find it.
    expect(route.params.get("order")).toBe("o-1");
    expect(route.params.get("step")).toBe("review");
  });

  it("sends one order however many times the button is pressed", async () => {
    // `saving` disables the control, but state is asynchronous: two clicks
    // dispatched in the same tick both see it false. The cost of that is a
    // patient charged twice and a second set of tubes to draw.
    await openReview();
    seedOrder();

    const place = screen.getByRole("button", { name: "Place Order" });
    fireEvent.click(place);
    fireEvent.click(place);

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    expect(writes.filter((write) => write.call === "POST /api/v1/orders")).toHaveLength(1);
  });

  it("keeps the selection when the order is refused, and places it on the retry", async () => {
    await openReview();
    refusals.current["POST /api/v1/orders"] = {
      status: 400,
      message: "Choose the branch this visit takes place at.",
      once: true,
    };

    await userEvent.click(screen.getByRole("button", { name: "Place Order" }));

    // The server's own words, in the summary column where the action is.
    expect(await screen.findByText("Choose the branch this visit takes place at.")).toBeTruthy();
    expect(route.params.get("order")).toBeNull();
    // The line is still there, and the action is live again.
    const tests = screen.getByRole("region", { name: "Tests to be ordered" });
    expect(within(tests).getByText("Liver function test")).toBeTruthy();

    seedOrder();
    await userEvent.click(screen.getByRole("button", { name: "Place Order" }));

    await waitFor(() => {
      expect(writes.filter((write) => write.call === "POST /api/v1/orders")).toHaveLength(2);
    });
    expect(route.params.get("order")).toBe("o-1");
  });

  it("offers the combined action only where both halves are permitted", async () => {
    await openReview();
    expect(screen.getByRole("button", { name: /Place Order & Record Payment/ })).toBeTruthy();

    cleanup();
    await openReviewAs(RECEPTIONIST.filter((code) => code !== "payment:create"));
    expect(screen.queryByRole("button", { name: /Place Order & Record Payment/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Place Order" })).toBeTruthy();
  });

  it("places the order, bills it and opens the drawer in one gesture", async () => {
    await openReview();
    seedOrder();
    answers.current["/api/v1/invoices"] = anInvoice();
    answers.current["/api/v1/invoices/i-1"] = anInvoice();
    answers.current["/api/v1/invoices/i-1/payments"] = [];

    await userEvent.click(screen.getByRole("button", { name: /Place Order & Record Payment/ }));

    await waitFor(() => {
      expect(writes.map((write) => write.call)).toEqual([
        "POST /api/v1/orders",
        "POST /api/v1/invoices",
      ]);
    });
    // The invoice carries no amount: it bills the order in SQL.
    expect(writes[1]?.body).toEqual({ orderId: "o-1" });
    // Both ids are in the URL, and the payment drawer is open on the invoice.
    expect(route.params.get("order")).toBe("o-1");
    expect(route.params.get("invoice")).toBe("i-1");
    expect(await screen.findByRole("dialog", { name: "Record payment" })).toBeTruthy();
  });

  it("keeps the order when the invoice half of that gesture fails", async () => {
    // Two requests, and the first one stands on its own. Inventing a
    // rollback for a placed order would be worse than saying what happened.
    await openReview();
    seedOrder();
    refusals.current["POST /api/v1/invoices"] = { status: 500, message: "Billing is unavailable." };

    await userEvent.click(screen.getByRole("button", { name: /Place Order & Record Payment/ }));

    expect(await screen.findByText("The order is placed")).toBeTruthy();
    expect(screen.getByText(/ORD-2026-00982 is placed and the laboratory has it/)).toBeTruthy();
    expect(route.params.get("order")).toBe("o-1");
    expect(route.params.get("invoice")).toBeNull();
    // And the ordinary way to bill it is offered.
    expect(screen.getByRole("button", { name: "Raise the invoice" })).toBeTruthy();
  });
});

/** The review, opened by a caller holding a narrower set of codes. */
async function openReviewAs(codes: readonly string[]) {
  catalogue.tests = [LFT];
  await renderWorkspace("patient=p-1&visit=v-1&step=tests", codes);
  await screen.findByRole("listbox", { name: "Tests and packages" });
  await userEvent.click(screen.getByRole("option", { name: /Liver function test/ }));
  await userEvent.click(screen.getByRole("button", { name: /Review Registration/ }));
  await screen.findByRole("heading", { name: "Patient and visit" });
}

describe("the review, once the order exists", () => {
  it("reads the order, its specimens, its invoice and its payments from the URL", async () => {
    // Acceptance 3, and the brief's recovery contract: patient, visit, order
    // and invoice all resume from their ids.
    seedOrder();
    answers.current["/api/v1/orders/o-1/samples"] = [
      {
        id: "s-1",
        barcode: "SMP-00041",
        status: "COLLECTED",
        collectedAt: "2026-12-01T04:30:00.000Z",
        sampleType: { id: "serum", name: "Serum", code: "SER" },
        container: { id: "gold", name: "Gold-top SST", code: "SST" },
        items: [{ id: "si-1", orderItemId: "oi-1", orderItem: { test: { name: "LFT" } } }],
      },
    ];
    answers.current["/api/v1/invoices/i-1"] = anInvoice({
      paidAmount: "200.00",
      balanceAmount: "300.00",
      status: "PARTIALLY_PAID",
    });
    answers.current["/api/v1/invoices/i-1/payments"] = [];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review", [
      ...RECEPTIONIST,
      "sample:read",
    ]);

    // The real tube, with the barcode and the status the laboratory holds.
    expect(await screen.findByText("SMP-00041")).toBeTruthy();
    expect(screen.getByText("Collected")).toBeTruthy();
    expect(calls).toContain("GET /api/v1/orders/o-1/samples");

    // Every record re-read from its id rather than carried in memory.
    for (const call of [
      "GET /api/v1/patients/p-1",
      "GET /api/v1/visits/v-1",
      "GET /api/v1/orders/o-1",
      "GET /api/v1/invoices/i-1",
    ]) {
      expect(calls).toContain(call);
    }

    // What is still owed, from the server's own generated column.
    expect(totalOf("Invoice")).toBe("₹300.00");
    expect(writes).toHaveLength(0);
  });

  it("points an amendment at the order rather than offering one here", async () => {
    // "Do not allow an already billed order to be silently modified": the
    // rules about a billed order and an already-drawn specimen are enforced
    // on the order's own screen, and a second set of controls here is how
    // they get bypassed.
    seedOrder();

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&step=review");

    const tests = await screen.findByRole("region", { name: "Ordered tests" });
    const link = within(tests).getByRole("link", { name: "Amend on the order screen" });
    expect(link.getAttribute("href")).toBe("/orders/o-1");
    expect(within(tests).queryByRole("button", { name: "Edit Tests" })).toBeNull();
    // The figures are the order's own, including its generated net amount.
    expect(within(tests).getByText("ORD-2026-00982")).toBeTruthy();
    expect(within(tests).getAllByText("₹500.00").length).toBeGreaterThan(0);
  });

  it("raises an invoice from the order, with no amount of its own", async () => {
    seedOrder();
    answers.current["/api/v1/invoices"] = anInvoice();
    answers.current["/api/v1/invoices/i-1"] = anInvoice();
    answers.current["/api/v1/invoices/i-1/payments"] = [];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&step=review");

    await userEvent.click(await screen.findByRole("button", { name: "Raise the invoice" }));

    await waitFor(() => {
      expect(writes.map((write) => write.call)).toEqual(["POST /api/v1/invoices"]);
    });
    expect(writes[0]?.body).toEqual({ orderId: "o-1" });
    expect(route.params.get("invoice")).toBe("i-1");
    // Twice over, in fact: the summary and the receipt behind it, which is
    // hidden by `@media print` rules jsdom does not load.
    expect((await screen.findAllByText("INV-2026-00231")).length).toBeGreaterThan(0);
  });

  it("leaves the billing for later without writing anything", async () => {
    // Safety rule 6: payment gates nothing clinical, and skipping is the
    // absence of a request.
    seedOrder();

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&step=review");

    await userEvent.click(await screen.findByRole("button", { name: "Skip for now" }));

    expect(screen.getByText("Payment left for later")).toBeTruthy();
    expect(screen.getByText(/does not wait for payment to draw a specimen/)).toBeTruthy();
    expect(writes).toHaveLength(0);
    // And the order is untouched.
    expect(route.params.get("order")).toBe("o-1");
  });

  it("takes the whole balance, and sends the server's own figure", async () => {
    seedOrder();
    answers.current["/api/v1/invoices/i-1"] = anInvoice();
    answers.current["/api/v1/invoices/i-1/payments"] = [];
    answers.current["/api/v1/payments"] = {
      id: "pay-1",
      paymentNumber: "PAY-2026-00119",
      amount: "500.00",
      method: "CASH",
      status: "COMPLETED",
      invoiceId: "i-1",
      branchId: "b-1",
      reference: null,
      paidAt: "2026-12-01T04:15:00.000Z",
      createdAt: "2026-12-01T04:15:00.000Z",
    };

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review");

    await userEvent.click(await screen.findByRole("button", { name: "Record payment" }));
    const drawer = await screen.findByRole("dialog");
    await userEvent.click(within(drawer).getByRole("button", { name: "Record payment" }));

    await waitFor(() => {
      expect(writes.map((write) => write.call)).toEqual(["POST /api/v1/payments"]);
    });
    // The invoice's own balance string, passed through untouched.
    expect(writes[0]?.body).toEqual({
      invoiceId: "i-1",
      amount: "500.00",
      method: "CASH",
    });
  });

  it("takes part of the balance, in the method the server accepts", async () => {
    seedOrder();
    answers.current["/api/v1/invoices/i-1"] = anInvoice();
    answers.current["/api/v1/invoices/i-1/payments"] = [];
    answers.current["/api/v1/payments"] = { id: "pay-2", paymentNumber: "PAY-2026-00120" };

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review");

    await userEvent.click(await screen.findByRole("button", { name: "Record payment" }));
    const drawer = await screen.findByRole("dialog");

    await userEvent.click(within(drawer).getByRole("radio", { name: "Part payment" }));
    const amount = within(drawer).getByLabelText(/Amount/);
    await userEvent.clear(amount);
    await userEvent.type(amount, "200.00");
    // What will still be owed — the question somebody taking a deposit is
    // actually answering.
    expect(within(drawer).getByText("₹300.00 will still be owed after this.")).toBeTruthy();

    await userEvent.selectOptions(within(drawer).getByLabelText(/Method/), "UPI");
    await userEvent.click(within(drawer).getByRole("button", { name: "Record payment" }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    expect(writes[0]?.body).toEqual({ invoiceId: "i-1", amount: "200.00", method: "UPI" });
  });

  it("refuses more than is owed, exactly, before it is sent", async () => {
    seedOrder();
    answers.current["/api/v1/invoices/i-1"] = anInvoice({
      paidAmount: "200.00",
      balanceAmount: "300.00",
      status: "PARTIALLY_PAID",
    });
    answers.current["/api/v1/invoices/i-1/payments"] = [];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review");

    await userEvent.click(await screen.findByRole("button", { name: "Record payment" }));
    const drawer = await screen.findByRole("dialog");
    await userEvent.click(within(drawer).getByRole("radio", { name: "Part payment" }));
    const amount = within(drawer).getByLabelText(/Amount/);
    await userEvent.clear(amount);
    await userEvent.type(amount, "300.01");

    expect(within(drawer).getByText("That is more than the ₹300.00 still owed.")).toBeTruthy();
    expect(within(drawer).getByRole("button", { name: "Record payment" })).toHaveProperty(
      "disabled",
      true,
    );
    expect(writes).toHaveLength(0);
  });

  it("derives the tubes for a caller who cannot read specimen records", async () => {
    // The default Receptionist holds `masterdata:read` and not
    // `sample:read`, so the section says which of the two it is showing —
    // a barcode and an expectation are different things to tell a patient.
    seedOrder();
    answers.current["/api/v1/tests/t-lft"] = LFT;

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&step=review");

    expect(await screen.findByText("What this order needs, from the test catalogue")).toBeTruthy();
    expect(screen.getByText("Serum (SER)")).toBeTruthy();
    expect(calls).not.toContain("GET /api/v1/orders/o-1/samples");
  });
});

// -------------------------------------------------------- the completion

const WITH_SAMPLES = [...RECEPTIONIST, "sample:read"];

/** The specimens a placed order was planned, as the server answers them. */
const TUBE = {
  id: "s-1",
  barcode: "SMP-00041",
  status: "PENDING",
  sampleType: { id: "serum", name: "Serum", code: "SER" },
  container: { id: "gold", name: "Gold-top SST", code: "SST" },
  items: [{ id: "si-1", orderItemId: "oi-1", orderItem: { test: { name: "LFT" } } }],
};

const completion = () => screen.getByRole("region", { name: "Registration complete" });

/** One labelled fact of a `DescriptionList` — the `<dd>` beside its `<dt>`. */
function fact(container: HTMLElement, label: string): string {
  const term = within(container).getByText(label);
  return term.nextElementSibling?.textContent ?? "";
}

describe("the completion screen", () => {
  it("says what was registered, from the records", async () => {
    seedOrder();
    answers.current["/api/v1/orders/o-1/samples"] = [TUBE];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&step=review", WITH_SAMPLES);

    const done = await screen.findByRole("region", { name: "Registration complete" });
    expect(within(done).getByText("ORD-2026-00982")).toBeTruthy();
    expect(within(done).getByText("V-2026-00412")).toBeTruthy();
    expect(within(done).getByText("Ramesh Kulkarni")).toBeTruthy();
    expect(within(done).getByText("P-2026-004821")).toBeTruthy();
    // The order's own timestamp, not this screen's clock.
    expect(within(done).getByText(/1 Dec 2026/)).toBeTruthy();
    // What was ordered, counted and named.
    expect(within(done).getByText("Liver function test")).toBeTruthy();

    expect(fact(done, "Tests ordered")).toBe("1");

    // The specimen count is a count of records, read once for the panel and
    // the section beneath it.
    await waitFor(() => {
      expect(fact(completion(), "Specimens")).toBe("1");
    });
    expect(calls.filter((call) => call === "GET /api/v1/orders/o-1/samples")).toHaveLength(1);

    // No invoice yet, said as the fact it is rather than shown as zero.
    expect(within(completion()).getByText("Not raised")).toBeTruthy();
    expect(within(completion()).queryByRole("button", { name: "Print receipt" })).toBeNull();
    // And nothing is left offering to place an order that already exists.
    expect(screen.queryByRole("button", { name: "Place Order" })).toBeNull();
    expect(writes).toHaveLength(0);
  });

  it("shows the payment state the server reports, once an invoice exists", async () => {
    seedOrder();
    answers.current["/api/v1/orders/o-1/samples"] = [TUBE];
    answers.current["/api/v1/invoices/i-1"] = anInvoice({
      paidAmount: "200.00",
      balanceAmount: "300.00",
      status: "PARTIALLY_PAID",
    });
    answers.current["/api/v1/invoices/i-1/payments"] = [];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review", WITH_SAMPLES);

    const done = await screen.findByRole("region", { name: "Registration complete" });
    expect(within(done).getByText("INV-2026-00231")).toBeTruthy();
    // `invoices.status`, which is a SQL function of the payments against it
    // — never something this screen concludes from a figure.
    expect(within(done).getByText("Part paid")).toBeTruthy();
    expect(within(done).getByText("₹300.00 owed")).toBeTruthy();
  });

  it("prints the receipt the page already carries, and nothing else", async () => {
    seedOrder();
    answers.current["/api/v1/invoices/i-1"] = anInvoice();
    answers.current["/api/v1/invoices/i-1/payments"] = [];

    const print = vi.fn();
    vi.stubGlobal("print", print);

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review");

    await userEvent.click(await screen.findByRole("button", { name: "Print receipt" }));
    expect(print).toHaveBeenCalledTimes(1);

    // The sheet is on the page and is **not** inside a `.no-print` subtree:
    // `display: none` on an ancestor would hide it from the printer too.
    const sheet = screen.getByText("Payment receipt").closest("section");
    expect(sheet).toBeTruthy();
    expect(sheet?.className).toContain("receipt-sheet");
    expect(sheet?.closest(".no-print")).toBeNull();

    // While the screen around it is.
    expect(completion().closest(".no-print")).toBeTruthy();
    // It is a print, not a stored document: nothing was written or fetched.
    expect(writes).toHaveLength(0);
    expect(calls.some((call) => call.includes("/files"))).toBe(false);
  });

  it("sends the label sheet and the collection queue this order's id", async () => {
    seedOrder();
    answers.current["/api/v1/orders/o-1/samples"] = [TUBE];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&step=review", WITH_SAMPLES);

    const done = await screen.findByRole("region", { name: "Registration complete" });

    // The existing label sheet, by the route it already accepts. The
    // barcodes it prints are the server's `samples.barcode` — this screen
    // mints none and shows none.
    expect(
      within(done)
        .getByRole("link", { name: /Print labels/ })
        .getAttribute("href"),
    ).toBe("/samples/labels?orderId=o-1");
    expect(within(done).queryByText("SMP-00041")).toBeNull();

    // The collection screen, narrowed by `orderId` — which `GET /samples`
    // has always accepted — and `status=ALL` so a tube already drawn is
    // still listed.
    expect(
      within(done)
        .getByRole("link", { name: /Go to sample collection/ })
        .getAttribute("href"),
    ).toBe("/samples?orderId=o-1&status=ALL");

    // The order record itself.
    expect(within(done).getByRole("link", { name: "View the order" }).getAttribute("href")).toBe(
      "/orders/o-1",
    );
  });

  it("offers only the actions the caller's grants reach", async () => {
    // A control that would land on a refusal is absent, not disabled: the
    // label sheet and the collection list both need `sample:read`, which the
    // default Receptionist role does not hold.
    seedOrder();
    answers.current["/api/v1/tests/t-lft"] = LFT;

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&step=review");

    const done = await screen.findByRole("region", { name: "Registration complete" });
    expect(within(done).queryByRole("link", { name: /Print labels/ })).toBeNull();
    expect(within(done).queryByRole("link", { name: /Go to sample collection/ })).toBeNull();
    // And the count of records it cannot read is omitted rather than zeroed.
    expect(within(done).queryByText("Specimens")).toBeNull();
    expect(calls).not.toContain("GET /api/v1/orders/o-1/samples");

    // The order link needs `order:read`.
    cleanup();
    await renderWorkspace(
      "patient=p-1&visit=v-1&order=o-1&step=review",
      RECEPTIONIST.filter((code) => code !== "order:read"),
    );
    const second = await screen.findByRole("region", { name: "Registration complete" });
    expect(within(second).queryByRole("link", { name: "View the order" })).toBeNull();
  });

  it("clears the whole workspace for the next patient", async () => {
    seedOrder();
    answers.current["/api/v1/invoices/i-1"] = anInvoice();
    answers.current["/api/v1/invoices/i-1/payments"] = [];
    answers.current["/api/v1/orders/o-1/samples"] = [TUBE];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review", WITH_SAMPLES);

    const done = await screen.findByRole("region", { name: "Registration complete" });
    await userEvent.click(within(done).getByRole("button", { name: "Start another registration" }));

    // Every id gone from the URL — which is where the workspace keeps them,
    // so there is nothing else to clear.
    for (const key of ["patient", "visit", "order", "invoice"]) {
      expect(route.params.get(key)).toBeNull();
    }

    // And nothing of the previous registration is left on screen.
    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "Registration complete" })).toBeNull();
    });
    for (const gone of [
      "P-2026-004821",
      "Ramesh Kulkarni",
      "V-2026-00412",
      "ORD-2026-00982",
      "INV-2026-00231",
      "SMP-00041",
    ]) {
      expect(screen.queryByText(gone)).toBeNull();
    }
    // The next registration starts where the first one did.
    expect(screen.getByRole("combobox", { name: "Find the patient" })).toBeTruthy();
    expect(writes).toHaveLength(0);
  });

  it("survives a refresh of the finished registration", async () => {
    // The completion screen is not a state this workspace holds — it is what
    // four ids in the URL mean. A reload has to land on the same thing.
    seedOrder();
    answers.current["/api/v1/orders/o-1/samples"] = [TUBE];
    answers.current["/api/v1/invoices/i-1"] = anInvoice();
    answers.current["/api/v1/invoices/i-1/payments"] = [];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review", WITH_SAMPLES);

    expect(await screen.findByRole("region", { name: "Registration complete" })).toBeTruthy();
    expect(within(completion()).getByText("ORD-2026-00982")).toBeTruthy();
    expect(within(completion()).getByText("INV-2026-00231")).toBeTruthy();
    // The real tube, with the barcode and status the laboratory holds.
    expect(await screen.findByText("SMP-00041")).toBeTruthy();
    // Nothing was re-created by arriving here again.
    expect(writes).toHaveLength(0);
  });
});
