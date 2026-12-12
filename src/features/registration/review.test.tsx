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
    if (hanging.paths.includes(path)) return new Promise(() => undefined);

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
  hanging.paths = [];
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
  // The records a case has already answered for itself win: a case about a
  // patient with no phone number has to be able to say so before the
  // workspace reads one.
  answers.current["/api/v1/patients/p-1"] ??= patient;
  answers.current["/api/v1/patients/p-1/history"] ??= { patient, visits: [visit] };
  answers.current["/api/v1/visits/v-1"] ??= visit;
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

/**
 * Paths whose read never answers.
 *
 * The only way to pin what the panel shows **while** it is waiting on the
 * specimen read: a request that resolves in a microtask has no observable
 * in-flight state.
 */
const hanging: { paths: string[] } = { paths: [] };

// ----------------------------------------------------------------- the cases

/** The summary column, which is where the money and the act both live. */
const summary = () => screen.getByRole("complementary", { name: "Order and billing summary" });

/** The emphasised row of a `MoneySummary` — the figure read out loud. */
function totalOf(label: string): string {
  const block = within(summary()).getByLabelText(label);
  return within(block).getAllByRole("definition").at(-1)?.textContent ?? "";
}

/** Every figure of a `MoneySummary`, in the order it states them. */
function rowsOf(block: HTMLElement): string[] {
  return within(block)
    .getAllByRole("definition")
    .map((row) => row.textContent ?? "");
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
    const row = screen.getByText("SMP-00041").closest("li");
    expect(row).toBeTruthy();
    if (row) expect(within(row as HTMLElement).getByText("Collected")).toBeTruthy();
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

    await userEvent.click(await screen.findByRole("button", { name: "Continue without payment" }));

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

    await userEvent.click(await screen.findByRole("button", { name: "Record Payment" }));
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

    await userEvent.click(await screen.findByRole("button", { name: "Record Payment" }));
    const drawer = await screen.findByRole("dialog");

    await userEvent.click(within(drawer).getByRole("radio", { name: "Part payment" }));
    const amount = within(drawer).getByLabelText(/Amount/);
    await userEvent.clear(amount);
    await userEvent.type(amount, "200.00");
    // What will still be owed, with both operands of the subtraction — the
    // question somebody taking a deposit is actually answering.
    expect(rowsOf(within(drawer).getByLabelText("After this payment"))).toEqual([
      "₹500.00",
      "−₹200.00",
      "₹300.00",
    ]);

    await userEvent.selectOptions(within(drawer).getByLabelText(/Method/), "UPI");
    await userEvent.click(within(drawer).getByRole("button", { name: "Record payment" }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    expect(writes[0]?.body).toEqual({ invoiceId: "i-1", amount: "200.00", method: "UPI" });
  });

  it("takes instalment after instalment, each against the balance the server holds", async () => {
    // An invoice may be part paid as many times as the patient brings money
    // in. What this pins is that each instalment is offered the **server's**
    // balance after the last one, never a figure the browser carried
    // forward: `paidAmount` is a SQL sum and `balanceAmount` is generated
    // from it, and the drawer is re-read from both.
    seedOrder();
    answers.current["/api/v1/invoices/i-1"] = anInvoice();
    answers.current["/api/v1/invoices/i-1/payments"] = [];
    answers.current["/api/v1/payments"] = { id: "pay-1", paymentNumber: "PAY-2026-00119" };

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review");

    // ① ₹600 of ₹1,100 — except this order comes to ₹500, so ₹200 of it.
    await userEvent.click(await screen.findByRole("button", { name: "Record Payment" }));
    let drawer = await screen.findByRole("dialog");
    await userEvent.click(within(drawer).getByRole("radio", { name: "Part payment" }));
    const amount = within(drawer).getByLabelText(/Amount/);
    await userEvent.clear(amount);
    await userEvent.type(amount, "200.00");

    // The invoice the server will hold once that lands. Staged before the
    // request, because what the screen shows next has to come from the
    // **re-read** rather than from anything the browser worked out: the
    // whole point of `onSettled` is that it refetches.
    answers.current["/api/v1/invoices/i-1"] = anInvoice({
      paidAmount: "200.00",
      balanceAmount: "300.00",
      status: "PARTIALLY_PAID",
    });
    answers.current["/api/v1/payments"] = { id: "pay-2", paymentNumber: "PAY-2026-00120" };

    await userEvent.click(within(drawer).getByRole("button", { name: "Record payment" }));

    await waitFor(() => {
      expect(totalOf("Invoice")).toBe("₹300.00");
    });
    expect(rowsOf(within(summary()).getByLabelText("Invoice"))).toEqual([
      "₹500.00",
      "₹200.00",
      "₹300.00",
    ]);
    expect(within(completion()).getByText("Part paid")).toBeTruthy();
    expect(within(completion()).getByText("₹300.00 owed")).toBeTruthy();

    // ② The rest, offered as the balance that now stands — not the ₹500 the
    // invoice was raised for.
    await userEvent.click(screen.getByRole("button", { name: "Record Payment" }));
    drawer = await screen.findByRole("dialog");
    // Twice over, and that is the assertion: what is outstanding and what is
    // about to be taken are the same figure, and it is the one the server
    // now holds.
    expect(within(drawer).getAllByText("₹300.00")).toHaveLength(2);

    answers.current["/api/v1/invoices/i-1"] = anInvoice({
      paidAmount: "500.00",
      balanceAmount: "0.00",
      status: "PAID",
    });

    await userEvent.click(within(drawer).getByRole("button", { name: "Record payment" }));

    await waitFor(() => {
      expect(within(completion()).getByText("Paid")).toBeTruthy();
    });
    // Two payments, two amounts, each the figure that was owed at the time.
    expect(writes.map((write) => write.body)).toEqual([
      { invoiceId: "i-1", amount: "200.00", method: "CASH" },
      { invoiceId: "i-1", amount: "300.00", method: "CASH" },
    ]);
    // Settled, so there is nothing left to take and no control offering to.
    expect(totalOf("Invoice")).toBe("₹0.00");
    expect(screen.queryByRole("button", { name: "Record Payment" })).toBeNull();
  });

  it("reports a refused payment as refused, and changes nothing on screen", async () => {
    // The one thing a payment screen must never do is look like it worked.
    // The invoice's figures are the server's, so a refusal leaves every one
    // of them exactly as it found them.
    seedOrder();
    answers.current["/api/v1/invoices/i-1"] = anInvoice();
    answers.current["/api/v1/invoices/i-1/payments"] = [];
    refusals.current["POST /api/v1/payments"] = {
      status: 409,
      message: "That payment is more than the outstanding balance on this invoice.",
      once: true,
    };

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review");

    await userEvent.click(await screen.findByRole("button", { name: "Record Payment" }));
    const drawer = await screen.findByRole("dialog");
    // Counted rather than asserted absent: `toast` is one module-level mock
    // for the whole file, so what this case can honestly claim is that the
    // refusal added no success of its own.
    const announced = toast.success.mock.calls.length;
    await userEvent.click(within(drawer).getByRole("button", { name: "Record payment" }));

    // The server's own words, in the drawer that is still open on the amount.
    expect(
      await within(drawer).findByText(
        "That payment is more than the outstanding balance on this invoice.",
      ),
    ).toBeTruthy();
    expect(toast.success.mock.calls).toHaveLength(announced);
    expect(totalOf("Invoice")).toBe("₹500.00");
    expect(within(completion()).getByText("Unpaid")).toBeTruthy();

    // And the gesture is live again: the lock comes off on a refusal.
    answers.current["/api/v1/payments"] = { id: "pay-9", paymentNumber: "PAY-2026-00121" };
    await userEvent.click(within(drawer).getByRole("button", { name: "Record payment" }));

    await waitFor(() => {
      expect(writes).toHaveLength(2);
    });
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

    await userEvent.click(await screen.findByRole("button", { name: "Record Payment" }));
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

const completion = () => screen.getByRole("region", { name: "Order placed successfully" });

/** One labelled fact of a `DescriptionList` — the `<dd>` beside its `<dt>`. */
function fact(container: HTMLElement, label: string): string {
  const term = within(container).getByText(label);
  return term.nextElementSibling?.textContent ?? "";
}

describe("the completion screen", () => {
  it("states identity once, with four independent statuses", async () => {
    seedOrder();
    answers.current["/api/v1/orders/o-1/samples"] = [TUBE];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&step=review", WITH_SAMPLES);

    const done = await screen.findByRole("region", { name: "Order placed successfully" });

    // The four things read back across the counter, and nothing else: the
    // patient's mobile, branch and referrer live in the section below, and
    // repeating them here was the duplication this rework removed.
    expect(within(done).getByText("Ramesh Kulkarni")).toBeTruthy();
    expect(within(done).getByText("P-2026-004821")).toBeTruthy();
    expect(within(done).getByText("ORD-2026-00982")).toBeTruthy();
    expect(within(done).getByText(/1 Dec 2026/)).toBeTruthy();
    expect(within(done).queryByText("9820000000")).toBeNull();
    expect(within(done).queryByText("Andheri")).toBeNull();

    // Four facts, four labelled badges — never rolled into one status.
    expect(fact(done, "Registration")).toContain("Completed");
    expect(fact(done, "Order")).toContain("Confirmed");
    expect(fact(done, "Payment")).toContain("Not invoiced");
    await waitFor(() => {
      expect(fact(completion(), "Specimens")).toContain("Awaiting collection");
    });
    expect(fact(completion(), "Specimens")).toContain("0 of 1 drawn");

    expect(writes).toHaveLength(0);
  });

  it("never lets an unpaid invoice make the registration look unfinished", async () => {
    // Safety rule 6, as a property of the screen: payment gates nothing
    // clinical, so an unpaid invoice leaves the registration complete and
    // the order confirmed.
    seedOrder();
    answers.current["/api/v1/orders/o-1/samples"] = [TUBE];
    answers.current["/api/v1/invoices/i-1"] = anInvoice();
    answers.current["/api/v1/invoices/i-1/payments"] = [];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review", WITH_SAMPLES);

    const done = await screen.findByRole("region", { name: "Order placed successfully" });
    expect(fact(done, "Payment")).toContain("Unpaid");
    expect(fact(done, "Payment")).toContain("₹500.00 owed");
    expect(fact(done, "Registration")).toContain("Completed");
    expect(fact(done, "Order")).toContain("Confirmed");
  });

  it("reports the payment state the server holds, once money has arrived", async () => {
    seedOrder();
    answers.current["/api/v1/orders/o-1/samples"] = [TUBE];
    answers.current["/api/v1/invoices/i-1"] = anInvoice({
      paidAmount: "200.00",
      balanceAmount: "300.00",
      status: "PARTIALLY_PAID",
    });
    answers.current["/api/v1/invoices/i-1/payments"] = [];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review", WITH_SAMPLES);

    const done = await screen.findByRole("region", { name: "Order placed successfully" });
    // The number is the billing column's, once — the completion panel
    // carries the state, not a second copy of the invoice.
    expect(within(summary()).getByRole("link", { name: "INV-2026-00231" })).toBeTruthy();
    expect(within(done).queryByText("INV-2026-00231")).toBeNull();
    // `invoices.status` — a SQL function of the payments against it, never
    // something this screen concludes from a figure.
    expect(fact(done, "Payment")).toContain("Part paid");
    expect(fact(done, "Payment")).toContain("₹300.00 owed");
  });

  it("leads with collection while a tube is waiting, and keeps the money beside it", async () => {
    // The headline UX change: at a pathology desk the next operational act
    // with a tube outstanding is the collection room, not the till.
    seedOrder();
    answers.current["/api/v1/orders/o-1/samples"] = [TUBE];
    answers.current["/api/v1/invoices/i-1"] = anInvoice();
    answers.current["/api/v1/invoices/i-1/payments"] = [];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review", WITH_SAMPLES);

    const done = await screen.findByRole("region", { name: "Order placed successfully" });
    // The action row arrives with the specimen answer, never before it.
    const collect = await within(done).findByRole("button", { name: /Go to Sample Collection/ });
    const pay = within(done).getByRole("button", { name: /Record Payment/ });
    // Primary is a filled control; the money is one step quieter.
    expect(collect.className).toContain("bg-primary");
    expect(pay.className).not.toContain("bg-primary");

    expect(
      within(done)
        .getByRole("link", { name: /Go to Sample Collection/ })
        .getAttribute("href"),
    ).toBe("/samples?orderId=o-1&status=ALL");
    // And the money is still one click away, which is all it has to be.
    await userEvent.click(pay);
    expect(await screen.findByRole("dialog", { name: "Record payment" })).toBeTruthy();
  });

  it("offers no action at all until it knows whether a tube is waiting", async () => {
    // Committing early meant `Record Payment` sat in the primary slot for
    // as long as the specimen read took, then swapped to collection
    // underneath whoever was reaching for it.
    seedOrder();
    answers.current["/api/v1/invoices/i-1"] = anInvoice();
    answers.current["/api/v1/invoices/i-1/payments"] = [];
    hanging.paths = ["/api/v1/orders/o-1/samples"];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review", WITH_SAMPLES);

    const done = await screen.findByRole("region", { name: "Order placed successfully" });
    expect(within(done).getByText("Checking what the laboratory needs next…")).toBeTruthy();
    expect(within(done).queryByRole("button", { name: /Record Payment/ })).toBeNull();
    expect(within(done).queryByRole("button", { name: /Go to Sample Collection/ })).toBeNull();
    // The three statuses it does know are shown; the fourth is not guessed.
    expect(fact(done, "Registration")).toContain("Completed");
    expect(within(done).queryByText("Specimens")).toBeNull();
  });

  it("still offers the work that is left when the specimen read fails", async () => {
    seedOrder();
    answers.current["/api/v1/invoices/i-1"] = anInvoice();
    answers.current["/api/v1/invoices/i-1/payments"] = [];
    refusals.current["GET /api/v1/orders/o-1/samples"] = {
      status: 500,
      message: "Service unavailable",
    };

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review", WITH_SAMPLES);

    // The specimen section says so plainly…
    expect(await screen.findByText("The specimens could not be read")).toBeTruthy();
    // …and the panel falls through to the money rather than waiting for ever
    // on an answer that is not coming.
    const done = screen.getByRole("region", { name: "Order placed successfully" });
    expect(within(done).queryByText("Checking what the laboratory needs next…")).toBeNull();
    expect(within(done).getByRole("button", { name: /Record Payment/ })).toBeTruthy();
    // And it claims nothing about the tubes it could not read.
    expect(within(done).queryByText("Specimens")).toBeNull();
  });

  it("promotes the money once every tube is drawn", async () => {
    seedOrder();
    answers.current["/api/v1/orders/o-1/samples"] = [{ ...TUBE, status: "COLLECTED" }];
    answers.current["/api/v1/invoices/i-1"] = anInvoice();
    answers.current["/api/v1/invoices/i-1/payments"] = [];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review", WITH_SAMPLES);

    const done = await screen.findByRole("region", { name: "Order placed successfully" });
    await waitFor(() => {
      expect(fact(completion(), "Specimens")).toContain("Collected");
    });

    const pay = within(done).getByRole("button", { name: /Record Payment/ });
    expect(pay.className).toContain("bg-primary");
    // Collection stays reachable, as a link rather than the lead action.
    expect(within(done).queryByRole("button", { name: /Go to Sample Collection/ })).toBeNull();
    expect(within(done).getByRole("link", { name: /Sample collection/ })).toBeTruthy();
  });

  it("promotes the next patient once nothing is waiting and nothing is owed", async () => {
    seedOrder();
    answers.current["/api/v1/orders/o-1/samples"] = [{ ...TUBE, status: "RECEIVED" }];
    answers.current["/api/v1/invoices/i-1"] = anInvoice({
      paidAmount: "500.00",
      balanceAmount: "0.00",
      status: "PAID",
    });
    answers.current["/api/v1/invoices/i-1/payments"] = [];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review", WITH_SAMPLES);

    const done = await screen.findByRole("region", { name: "Order placed successfully" });
    await waitFor(() => {
      expect(fact(completion(), "Payment")).toContain("Paid");
    });

    const next = within(done).getByRole("button", { name: /Start Another Registration/ });
    expect(next.className).toContain("bg-primary");
    expect(within(done).queryByRole("button", { name: /Record Payment/ })).toBeNull();
  });

  it("omits the specimen status it was never told", async () => {
    // Without `sample:read` the screen does not know how many tubes exist,
    // so it says nothing about them rather than deriving a different claim
    // from the catalogue — and asks for nothing.
    seedOrder();
    answers.current["/api/v1/tests/t-lft"] = LFT;

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&step=review");

    const done = await screen.findByRole("region", { name: "Order placed successfully" });
    expect(within(done).queryByText("Specimens")).toBeNull();
    expect(within(done).queryByRole("button", { name: /Go to Sample Collection/ })).toBeNull();
    expect(within(done).queryByRole("link", { name: /Sample collection/ })).toBeNull();
    expect(calls).not.toContain("GET /api/v1/orders/o-1/samples");
  });

  it("offers a payment receipt only once a payment exists", async () => {
    // The sheet is titled "Payment receipt" and records money received.
    // Offering it against an invoice nobody has paid invites somebody to
    // hand a patient a receipt for nothing — and there is no invoice
    // document in this product to print instead (class-B item B-18).
    seedOrder();
    answers.current["/api/v1/invoices/i-1"] = anInvoice();
    answers.current["/api/v1/invoices/i-1/payments"] = [];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review");

    await screen.findByRole("region", { name: "Order placed successfully" });
    expect(screen.queryByRole("button", { name: /receipt/i })).toBeNull();

    cleanup();
    answers.current["/api/v1/invoices/i-1"] = anInvoice({
      paidAmount: "500.00",
      balanceAmount: "0.00",
      status: "PAID",
    });

    const print = vi.fn();
    vi.stubGlobal("print", print);

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review");

    await userEvent.click(await screen.findByRole("button", { name: "Print payment receipt" }));
    expect(print).toHaveBeenCalledTimes(1);

    // The sheet is on the page and is **not** inside a `.no-print` subtree:
    // `display: none` on an ancestor would hide it from the printer too.
    const sheet = screen.getByText("Payment receipt").closest("section");
    expect(sheet?.className).toContain("receipt-sheet");
    expect(sheet?.closest(".no-print")).toBeNull();
    expect(completion().closest(".no-print")).toBeTruthy();
    // A print, not a stored document: nothing written, nothing fetched.
    expect(writes).toHaveLength(0);
    expect(calls.some((call) => call.includes("/files"))).toBe(false);
  });

  it("sends the label sheet and the collection queue this order's id", async () => {
    seedOrder();
    answers.current["/api/v1/orders/o-1/samples"] = [TUBE];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&step=review", WITH_SAMPLES);

    // The label sheet has one home — beside the tubes it prints.
    const labels = await screen.findByRole("link", { name: /Print the labels/ });
    expect(labels.getAttribute("href")).toBe("/samples/labels?orderId=o-1");
    // The barcodes it prints are the server's; this screen mints none and
    // the completion panel shows none.
    expect(within(completion()).queryByText("SMP-00041")).toBeNull();

    // The collection screen, narrowed by `orderId` — which `GET /samples`
    // has always accepted — and `status=ALL` so a drawn tube is still listed.
    expect(
      within(completion())
        .getByRole("link", { name: /Go to Sample Collection/ })
        .getAttribute("href"),
    ).toBe("/samples?orderId=o-1&status=ALL");

    expect(
      within(completion()).getByRole("link", { name: "View order" }).getAttribute("href"),
    ).toBe("/orders/o-1");
  });

  it("retires the stepper once the order is placed, and brings it back on Edit", async () => {
    // A stepper still reading "you are completing Review & Confirm" under a
    // panel saying the order is placed is two screens disagreeing.
    seedOrder();
    answers.current["/api/v1/orders/o-1/samples"] = [TUBE];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&step=review", WITH_SAMPLES);

    await screen.findByRole("region", { name: "Order placed successfully" });
    expect(screen.queryAllByRole("tab")).toHaveLength(0);

    // The way back to a stage is the section's own Edit, and the rail is
    // there again once there is work in progress to show.
    await userEvent.click(
      within(screen.getByRole("region", { name: "Patient and visit" })).getByRole("button", {
        name: "Edit",
      }),
    );
    expect(await screen.findByRole("tab", { name: /1. Patient & Visit/ })).toBeTruthy();
  });

  it("states no balance in the bar that the summary column already states", async () => {
    seedOrder();
    answers.current["/api/v1/invoices/i-1"] = anInvoice();
    answers.current["/api/v1/invoices/i-1/payments"] = [];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review");

    const bar = await screen.findByRole("complementary", { name: "This registration" });
    // The identifiers stay — that is what the bar is for.
    expect(within(bar).getByText("P-2026-004821")).toBeTruthy();
    expect(within(bar).getByText("ORD-2026-00982")).toBeTruthy();
    // The figure does not: the summary column states it a few centimetres up.
    expect(within(bar).queryByText("₹500.00")).toBeNull();
    expect(totalOf("Invoice")).toBe("₹500.00");
  });

  it("clears the whole workspace for the next patient", async () => {
    seedOrder();
    answers.current["/api/v1/invoices/i-1"] = anInvoice();
    answers.current["/api/v1/invoices/i-1/payments"] = [];
    answers.current["/api/v1/orders/o-1/samples"] = [TUBE];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review", WITH_SAMPLES);

    const done = await screen.findByRole("region", { name: "Order placed successfully" });
    await userEvent.click(within(done).getByRole("button", { name: /Start [Aa]nother/ }));

    // Every id gone from the URL — which is where the workspace keeps them,
    // so there is nothing else to clear.
    for (const key of ["patient", "visit", "order", "invoice"]) {
      expect(route.params.get(key)).toBeNull();
    }

    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "Order placed successfully" })).toBeNull();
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
    expect(screen.getByRole("combobox", { name: "Find the patient" })).toBeTruthy();
    expect(writes).toHaveLength(0);
  });

  it("renders a patient and visit with the optional fields missing", async () => {
    // A walk-in with no phone and no referrer is an ordinary registration,
    // not an error state: an absent value is an em dash, and an absent
    // referrer is the fact "Walk-in" (docs/DESIGN.md §24).
    answers.current["/api/v1/patients/p-1"] = {
      ...patient,
      phone: null,
      email: null,
      dateOfBirth: null,
      bloodGroup: null,
    };
    answers.current["/api/v1/visits/v-1"] = { ...visit, doctor: null, branch: null };
    seedOrder();

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&step=review");

    const details = await screen.findByRole("region", { name: "Patient and visit" });
    expect(fact(details, "Mobile")).toBe("—");
    expect(fact(details, "Branch")).toBe("—");
    expect(fact(details, "Referring doctor")).toBe("Walk-in");
    // No date of birth means no age to state, and the sex still stands.
    expect(fact(details, "Sex · Age")).toBe("Male");
    // And the registration is still complete.
    expect(fact(completion(), "Registration")).toContain("Completed");
  });

  it("offers one way to start the next registration, not two", async () => {
    seedOrder();
    answers.current["/api/v1/orders/o-1/samples"] = [TUBE];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&step=review", WITH_SAMPLES);

    await screen.findByRole("region", { name: "Order placed successfully" });
    // The header's copy stands down while the completion panel carries it.
    expect(screen.getAllByRole("button", { name: /Start another registration/i })).toHaveLength(1);
  });

  it("offers a way out that is not a way on, and keeps the work in front", async () => {
    // The order of the row is the claim: with a tube still waiting the
    // collection room is the bright control, the money is one step quieter,
    // and leaving is quieter still — but present, which it was not.
    seedOrder();
    answers.current["/api/v1/orders/o-1/samples"] = [TUBE];
    answers.current["/api/v1/invoices/i-1"] = anInvoice();
    answers.current["/api/v1/invoices/i-1/payments"] = [];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review", WITH_SAMPLES);

    const done = await screen.findByRole("region", { name: "Order placed successfully" });
    // Awaited, not read: the row offers nothing at all until the specimen
    // read answers, which is the case below this one.
    await within(done).findByRole("button", { name: "Go to Sample Collection" });

    expect(
      within(done)
        .getAllByRole("button")
        .map((control) => control.textContent),
    ).toEqual([
      "Go to Sample Collection",
      "Record Payment",
      "Close Registration",
      "Start another registration",
    ]);

    // The honest "registration list" in this product: a visit *is* the
    // registration, and it is the list this one just joined.
    expect(
      within(done).getByRole("link", { name: "Close Registration" }).getAttribute("href"),
    ).toBe("/visits");
    // And the two endings are told apart in words rather than by their names.
    expect(within(done).getByText(/nothing is cancelled, collected or paid/)).toBeTruthy();
  });

  it("closes without writing anything, and leaves every record standing", async () => {
    // The whole safety claim of the control: there is no request behind it.
    // Nothing is cancelled, no specimen is marked drawn, no payment is taken
    // — and the ids are still in the URL it is leaving, because closing is
    // not clearing.
    seedOrder();
    answers.current["/api/v1/orders/o-1/samples"] = [TUBE];
    answers.current["/api/v1/invoices/i-1"] = anInvoice();
    answers.current["/api/v1/invoices/i-1/payments"] = [];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review", WITH_SAMPLES);

    const done = await screen.findByRole("region", { name: "Order placed successfully" });
    await userEvent.click(await within(done).findByRole("link", { name: "Close Registration" }));

    expect(writes).toHaveLength(0);
    expect(route.params.get("order")).toBe("o-1");
    expect(route.params.get("invoice")).toBe("i-1");
    // The tube is where it was: `PENDING`, and said so.
    expect(within(completion()).getByText("Awaiting collection")).toBeTruthy();
    expect(within(completion()).getByText("Unpaid")).toBeTruthy();
  });

  it("closes to a list the caller can actually open", async () => {
    // Every other control in this panel is gated on the grant its
    // destination needs. This one picks its destination the same way, rather
    // than landing a receptionist on a refusal.
    seedOrder();
    answers.current["/api/v1/tests/t-lft"] = LFT;

    // Without `sample:read`, so the panel is not waiting on a specimen read
    // while this case is asking about a destination.
    const withoutVisits = RECEPTIONIST.filter((code) => code !== "visit:read");
    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&step=review", [
      ...withoutVisits,
      "dashboard:read",
    ]);

    expect(
      within(await screen.findByRole("region", { name: "Order placed successfully" }))
        .getByRole("link", { name: "Close Registration" })
        .getAttribute("href"),
    ).toBe("/dashboard");

    cleanup();

    // Neither list: the floor beneath both, which the workspace's own gate
    // guarantees is reachable.
    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&step=review", withoutVisits);

    expect(
      within(await screen.findByRole("region", { name: "Order placed successfully" }))
        .getByRole("link", { name: "Close Registration" })
        .getAttribute("href"),
    ).toBe("/patients");
  });

  it("holds the way out back until it knows what the laboratory needs next", async () => {
    // Same reason `Record Payment` is held back: a row that gains a control
    // and then rearranges itself moves the thing somebody is reaching for.
    seedOrder();
    hanging.paths = ["/api/v1/orders/o-1/samples"];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&step=review", WITH_SAMPLES);

    const done = await screen.findByRole("region", { name: "Order placed successfully" });
    expect(within(done).getByRole("status").textContent).toContain("Checking what the laboratory");
    expect(within(done).queryByRole("link", { name: "Close Registration" })).toBeNull();
  });

  it("shows a discount column only where something is discounted", async () => {
    // A column of ₹0.00 down every row never says anything, and costs the
    // rows that do the width they need.
    seedOrder();

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&step=review");

    const tests = await screen.findByRole("region", { name: "Ordered tests" });
    expect(within(tests).queryByRole("columnheader", { name: "Discount" })).toBeNull();
    expect(within(tests).getByRole("columnheader", { name: "Amount" })).toBeTruthy();
    // And the department column is gone once the order exists: the API's
    // order lines do not carry one.
    expect(within(tests).queryByRole("columnheader", { name: "Department" })).toBeNull();
  });

  it("survives a refresh of the finished registration", async () => {
    seedOrder();
    answers.current["/api/v1/orders/o-1/samples"] = [TUBE];
    answers.current["/api/v1/invoices/i-1"] = anInvoice();
    answers.current["/api/v1/invoices/i-1/payments"] = [];

    await renderWorkspace("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review", WITH_SAMPLES);

    expect(await screen.findByRole("region", { name: "Order placed successfully" })).toBeTruthy();
    expect(within(completion()).getByText("ORD-2026-00982")).toBeTruthy();
    expect(within(summary()).getByRole("link", { name: "INV-2026-00231" })).toBeTruthy();
    expect(await screen.findByText("SMP-00041")).toBeTruthy();
    expect(writes).toHaveLength(0);
  });
});
