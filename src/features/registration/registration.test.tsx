// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { REGISTRATION_STEPS, isStepReachable, resolveStep, visibleSteps } from "./steps";

/**
 * The registration workspace — docs/UI_IMPLEMENTATION_PLAN.md §S.6.1,
 * Phase UI-13 acceptance.
 *
 * The phase's own risk note (R-1) is the thing these tests exist for:
 * **multi-step state is where domain rules get accidentally bypassed.** So
 * the properties pinned here are, in order of how much they matter:
 *
 * 1. The workspace creates patient → visit → order → invoice → payment, in
 *    that order, each with the body the standalone screen sends. Nothing is
 *    created ahead of its parent.
 * 2. Step ④ writes nothing at all.
 * 3. Skipping payment leaves the order placed and nothing clinical changed.
 * 4. A step the caller may never use is absent; a step whose parent does not
 *    exist yet is present and disabled.
 * 5. The whole of it resumes from the URL.
 * 6. Identity is on screen at every step.
 */

// ------------------------------------------------------------------ steps

const canFrom = (permissions: readonly string[]) => (permission: string) =>
  permissions.includes(permission);

const RECEPTIONIST = [
  "masterdata:read",
  "doctor:read",
  "patient:create",
  "patient:read",
  "patient:update",
  "visit:create",
  "visit:read",
  "visit:update",
  "order:create",
  "order:read",
  "billing:read",
  "billing:create",
  "payment:read",
  "payment:create",
  "report:read",
  "report:deliver",
];

describe("the step rail", () => {
  it("offers a receptionist all five steps", () => {
    expect(visibleSteps(canFrom(RECEPTIONIST)).map((step) => step.id)).toEqual([
      "patient",
      "visit",
      "tests",
      "specimens",
      "payment",
    ]);
  });

  it("offers four steps, not a broken fifth, without billing:create", () => {
    const without = RECEPTIONIST.filter((code) => code !== "billing:create");
    expect(visibleSteps(canFrom(without)).map((step) => step.id)).toEqual([
      "patient",
      "visit",
      "tests",
      "specimens",
    ]);
  });

  it("offers the specimen step to either kind of caller", () => {
    // The real tubes need `sample:read`; the derived plan needs
    // `masterdata:read`. Either answers the step, neither alone is required.
    const ids = (codes: readonly string[]) => visibleSteps(canFrom(codes)).map((step) => step.id);

    expect(ids(["patient:read", "sample:read"])).toContain("specimens");
    expect(ids(["patient:read", "masterdata:read"])).toContain("specimens");
    expect(ids(["patient:read"])).not.toContain("specimens");
  });

  it("holds a step shut until its parent exists", () => {
    const step = (id: string) => REGISTRATION_STEPS.find((candidate) => candidate.id === id);

    const tests = step("tests");
    expect(tests).toBeDefined();
    if (!tests) return;

    expect(isStepReachable(tests, { patient: {}, visit: null, order: null })).toBe(false);
    expect(isStepReachable(tests, { patient: {}, visit: {}, order: null })).toBe(true);
  });

  it("answers a URL asking for a step that cannot be opened yet", () => {
    // A query string is user input, and a shared link outlives the state it
    // was shared from. The answer is where the work actually stands.
    const can = canFrom(RECEPTIONIST);

    expect(resolveStep("payment", can, { patient: null, visit: null, order: null })).toBe(
      "patient",
    );
    expect(resolveStep("payment", can, { patient: {}, visit: {}, order: null })).toBe("tests");
    expect(resolveStep("payment", can, { patient: {}, visit: {}, order: {} })).toBe("payment");
    expect(resolveStep("not-a-step", can, { patient: {}, visit: null, order: null })).toBe("visit");
  });

  it("never resolves to a step the caller cannot see", () => {
    const without = canFrom(RECEPTIONIST.filter((code) => code !== "billing:create"));
    expect(resolveStep("payment", without, { patient: {}, visit: {}, order: {} })).toBe(
      "specimens",
    );
  });
});

// ------------------------------------------------------------- the screen

/** Every request, as `METHOD path`, in order. */
const calls: string[] = [];
/** Every mutating request with its body, which is what R-1 is about. */
const writes: { call: string; body: unknown }[] = [];

const answers: { current: Record<string, unknown> } = { current: {} };

function answerFor(path: string): unknown {
  const keys = Object.keys(answers.current);
  const key =
    keys.find((candidate) => candidate === path) ??
    keys.filter((candidate) => path.startsWith(candidate)).sort((a, b) => b.length - a.length)[0];
  return key === undefined ? null : answers.current[key];
}

function record(path: string, options?: { method?: string; body?: unknown }) {
  const method = options?.method ?? "GET";
  const call = `${method} ${path}`;
  calls.push(call);
  if (method !== "GET") writes.push({ call, body: options?.body });
}

vi.mock("@/lib/api-client", () => ({
  apiRequest: (path: string, options?: { method?: string; body?: unknown }) => {
    record(path, options);
    const answer = answerFor(path);
    return Promise.resolve(
      answer === null ? { data: [], meta: { total: 0 } } : { data: answer, meta: { total: 1 } },
    );
  },
  apiData: (path: string, options?: { method?: string; body?: unknown }) => {
    record(path, options);
    const answer = answerFor(path);
    return answer === null
      ? Promise.reject(new FakeApiError(404, "Not found"))
      : Promise.resolve(answer);
  },
  ApiError: class extends Error {},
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
// the drawer's tabbable filter would see an empty panel.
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
  permissions.current = [];
  route.params = new URLSearchParams();
  toast.success.mockReset();
  vi.restoreAllMocks();
});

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

const test = {
  id: "t-1",
  name: "Lipid profile",
  code: "LIPID",
  price: "600.00",
  departmentId: "d-bio",
  sampleTypeId: "serum",
  containerId: "gold",
  resultType: "QUANTITATIVE",
  turnaroundTime: 240,
};

const order = {
  id: "o-1",
  orderNumber: "ORD-2026-00982",
  branchId: "b-1",
  patientId: "p-1",
  visitId: "v-1",
  status: "CONFIRMED",
  priority: "ROUTINE",
  totalAmount: "600.00",
  discountAmount: "0.00",
  netAmount: "600.00",
  version: 1,
  createdAt: "2026-12-01T04:10:00.000Z",
  items: [
    {
      id: "oi-1",
      testId: "t-1",
      packageId: null,
      price: "600.00",
      discount: "0.00",
      netAmount: "600.00",
      status: "PENDING",
      test: { id: "t-1", name: "Lipid profile", code: "LIPID", resultType: "QUANTITATIVE" },
      package: null,
    },
  ],
};

const invoice = {
  id: "i-1",
  invoiceNumber: "INV-2026-00231",
  branchId: "b-1",
  orderId: "o-1",
  subtotal: "600.00",
  discount: "0.00",
  tax: "0.00",
  total: "600.00",
  paidAmount: "0.00",
  balanceAmount: "600.00",
  status: "ISSUED",
  version: 1,
  createdAt: "2026-12-01T04:12:00.000Z",
  order: { id: "o-1", orderNumber: "ORD-2026-00982", patientId: "p-1" },
  branch: { id: "b-1", name: "Andheri" },
};

async function renderWorkspace(codes: readonly string[] = RECEPTIONIST) {
  permissions.current = codes;
  const { default: RegistrationPage } = await import("@/app/(app)/registration/page");
  return render(<RegistrationPage />);
}

/** The URL the workspace last wrote, as a query string. */
function watchUrl() {
  return vi
    .spyOn(window.history, "replaceState")
    .mockImplementation((_data: unknown, _unused: string, url?: string | URL | null) => {
      route.params = new URLSearchParams(String(url ?? "").split("?")[1] ?? "");
    });
}

describe("the registration workspace", () => {
  it("creates patient, visit, order, invoice and payment in that order", async () => {
    // The headline property: the same five requests the five standalone
    // screens send, in the same order, with the same bodies — and nothing
    // created ahead of its parent (acceptance 1, R-1).
    watchUrl();
    answers.current["/api/v1/patients"] = [];
    answers.current["/api/v1/tests"] = [test];
    answers.current["/api/v1/packages"] = [];
    answers.current["/api/v1/departments"] = [{ id: "d-bio", name: "Biochemistry", code: "BIO" }];
    answers.current["/api/v1/sample-types"] = [{ id: "serum", name: "Serum", code: "SER" }];
    answers.current["/api/v1/containers"] = [{ id: "gold", name: "Gold-top SST", code: "SST" }];
    answers.current["/api/v1/doctors"] = [];

    await renderWorkspace();

    // ① Register the patient, through `PatientForm` itself.
    await userEvent.click(screen.getByRole("button", { name: "Register a new patient" }));
    await userEvent.type(screen.getByLabelText(/First name/), "Ramesh");
    answers.current["/api/v1/patients"] = patient;
    answers.current["/api/v1/patients/p-1"] = patient;
    await userEvent.click(screen.getByRole("button", { name: "Register" }));

    // ② The visit, through `VisitForm` itself.
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Create the visit" })).toBeTruthy();
    });
    await userEvent.click(screen.getByRole("button", { name: "Create the visit" }));
    answers.current["/api/v1/visits"] = visit;
    answers.current["/api/v1/visits/v-1"] = visit;
    await userEvent.click(screen.getByRole("button", { name: "Create visit" }));

    // ③ The order, through `OrderBuilder` itself.
    await waitFor(() => {
      expect(screen.getByLabelText("Search the catalogue")).toBeTruthy();
    });
    await userEvent.click(await screen.findByRole("button", { name: /Lipid profile/ }));
    answers.current["/api/v1/orders"] = order;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/orders/o-1/samples"] = [];
    answers.current["/api/v1/tests/t-1"] = test;
    await userEvent.click(screen.getByRole("button", { name: "Place order" }));

    // ⑤ The invoice and the money.
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: /5. Payment/ })).toBeTruthy();
    });
    await userEvent.click(screen.getByRole("tab", { name: /5. Payment/ }));

    answers.current["/api/v1/invoices"] = invoice;
    answers.current["/api/v1/invoices/i-1"] = invoice;
    answers.current["/api/v1/invoices/i-1/payments"] = [];
    await userEvent.click(await screen.findByRole("button", { name: "Raise the invoice" }));

    await userEvent.click(await screen.findByRole("button", { name: "Record payment" }));
    answers.current["/api/v1/payments"] = {
      id: "pay-1",
      paymentNumber: "PAY-2026-00119",
      amount: "600.00",
      method: "CASH",
      status: "COMPLETED",
      invoiceId: "i-1",
      branchId: "b-1",
      reference: null,
      paidAt: "2026-12-01T04:15:00.000Z",
      createdAt: "2026-12-01T04:15:00.000Z",
    };
    // The drawer's own submit, not the step's button that opened it: the
    // receipt and the step both carry the invoice's words.
    const drawer = await screen.findByRole("dialog");
    await userEvent.click(within(drawer).getByRole("button", { name: "Record payment" }));

    await waitFor(() => {
      expect(writes.map((write) => write.call)).toEqual([
        "POST /api/v1/patients",
        "POST /api/v1/visits",
        "POST /api/v1/orders",
        "POST /api/v1/invoices",
        "POST /api/v1/payments",
      ]);
    });

    // And each body is the standalone screen's own. In particular the
    // invoice carries **no amount**: it bills the order in SQL
    // (docs/PHASES.md §15), and the order names its visit rather than a
    // patient.
    expect(writes[1]?.body).toMatchObject({ patientId: "p-1" });
    expect(writes[2]?.body).toMatchObject({ visitId: "v-1", items: [{ testId: "t-1" }] });
    expect(writes[3]?.body).toEqual({ orderId: "o-1" });
    expect(writes[4]?.body).toMatchObject({ invoiceId: "i-1", amount: "600.00", method: "CASH" });
  });

  it("writes nothing on the specimen step", async () => {
    // Acceptance 5. Specimens are planned by the server inside the
    // transaction that wrote the order; there is nothing here to submit.
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/orders/o-1/samples"] = [
      {
        id: "s-1",
        barcode: "SMP-00041",
        status: "PENDING",
        sampleType: { id: "serum", name: "Serum", code: "SER" },
        container: { id: "gold", name: "Gold-top SST", code: "SST" },
        items: [
          { id: "si-1", orderItemId: "oi-1", orderItem: { test: { name: "Lipid profile" } } },
        ],
      },
    ];
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&step=specimens");

    await renderWorkspace([...RECEPTIONIST, "sample:read"]);

    expect(await screen.findByText("SMP-00041")).toBeTruthy();
    expect(writes).toHaveLength(0);
  });

  it("derives the specimen plan for a role that cannot read specimens", async () => {
    // The default Receptionist holds no `sample:read` (§S.5.1), so the step
    // falls back to the catalogue — and says that is what it is showing.
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/tests/t-1"] = test;
    answers.current["/api/v1/sample-types"] = [{ id: "serum", name: "Serum", code: "SER" }];
    answers.current["/api/v1/containers"] = [{ id: "gold", name: "Gold-top SST", code: "SST" }];
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&step=specimens");

    await renderWorkspace();

    expect(await screen.findByText("What this order needs, from the test catalogue")).toBeTruthy();
    expect(await screen.findByText(/Serum \(SER\)/)).toBeTruthy();
    expect(calls).toContain("GET /api/v1/tests/t-1");
    // Never the specimen records, which this role would be refused.
    expect(calls).not.toContain("GET /api/v1/orders/o-1/samples");
    expect(writes).toHaveLength(0);
  });

  it("resumes the whole workspace from the URL", async () => {
    // Acceptance 3: no step's state exists only in memory.
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/invoices/i-1"] = invoice;
    answers.current["/api/v1/invoices/i-1/payments"] = [];
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=payment");

    await renderWorkspace();

    // Twice over, in fact: the step and the receipt behind it. The receipt
    // is hidden by `@media print` rules jsdom does not load, which is why
    // this counts rather than expecting one.
    await waitFor(() => {
      expect(screen.getAllByText("INV-2026-00231").length).toBeGreaterThan(0);
    });
    // Every record re-read from its id rather than carried in memory.
    expect(calls).toContain("GET /api/v1/patients/p-1");
    expect(calls).toContain("GET /api/v1/visits/v-1");
    expect(calls).toContain("GET /api/v1/orders/o-1");
    expect(calls).toContain("GET /api/v1/invoices/i-1");
  });

  it("keeps identity and the money on screen at every step", async () => {
    // Acceptance 8, and the reason it exists: correct work filed against
    // the wrong person is the worst thing this product can produce.
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/orders/o-1/samples"] = [];
    answers.current["/api/v1/tests/t-1"] = test;
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&step=specimens");

    await renderWorkspace();

    const bar = await screen.findByRole("complementary", { name: "This registration" });
    expect(within(bar).getByText("Ramesh Kulkarni")).toBeTruthy();
    expect(within(bar).getByText("P-2026-004821")).toBeTruthy();
    expect(within(bar).getByText("V-2026-00412")).toBeTruthy();
    expect(within(bar).getByText("ORD-2026-00982")).toBeTruthy();
    expect(within(bar).getByText("₹600.00")).toBeTruthy();
  });

  it("offers no payment step to a caller who cannot raise an invoice", async () => {
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/tests/t-1"] = test;
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&step=payment");

    await renderWorkspace(RECEPTIONIST.filter((code) => code !== "billing:create"));

    await waitFor(() => {
      expect(screen.getAllByRole("tab")).toHaveLength(4);
    });
    expect(screen.queryByRole("tab", { name: /Payment/ })).toBeNull();
    // And the URL asking for it lands on the last step they do have.
    expect(screen.getByRole("tab", { name: /4. Specimens/ })).toHaveProperty(
      "ariaSelected",
      "true",
    );
  });

  it("shows a step that is not ready yet, and will not open it", async () => {
    answers.current["/api/v1/patients"] = [];
    await renderWorkspace();

    const tests = screen.getByRole("tab", { name: /3. Tests/ });
    expect(tests).toHaveProperty("ariaDisabled", "true");

    await userEvent.click(tests);
    expect(screen.getByRole("tab", { name: /1. Patient/ })).toHaveProperty("ariaSelected", "true");
  });

  it("says that payment can be left, and leaves the order alone when it is", async () => {
    // Acceptance 6, and safety rule 6: payment gates nothing clinical.
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&step=payment");

    await renderWorkspace();

    expect(
      await screen.findByText(/laboratory will work this order whether or not it is billed/),
    ).toBeTruthy();
    expect(writes).toHaveLength(0);
  });

  it("drops everything downstream when the patient changes", async () => {
    // The one way a workspace like this files work against the wrong
    // person: keeping a visit id while the patient moves on.
    const replaceState = watchUrl();
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/orders/o-1/samples"] = [];
    answers.current["/api/v1/tests/t-1"] = test;
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&step=specimens");

    await renderWorkspace();

    await userEvent.click(await screen.findByRole("tab", { name: /1. Patient/ }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Choose a different patient" }),
    );

    const written = String(replaceState.mock.calls.at(-1)?.[2]);
    expect(written).not.toContain("visit=");
    expect(written).not.toContain("order=");
    expect(written).not.toContain("patient=p-1");
  });
});

// -------------------------------------------------------------- the receipt

describe("the counter receipt", () => {
  it("prints the invoice the server returned, and is called a receipt", async () => {
    // Acceptance 7. Not a laboratory document: no letterhead, no stored
    // file, no number of its own (R-8).
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/invoices/i-1"] = invoice;
    answers.current["/api/v1/invoices/i-1/payments"] = [];
    answers.current["/api/v1/tests/t-1"] = test;
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=payment");

    const print = vi.fn();
    vi.stubGlobal("print", print);

    await renderWorkspace();

    const sheet = await screen.findByText("Payment receipt");
    const receipt = sheet.closest("section");
    expect(receipt).toBeTruthy();
    if (!receipt) return;

    // The server's figures, formatted and not recomputed.
    expect(within(receipt).getByText("INV-2026-00231")).toBeTruthy();
    expect(within(receipt).getByText("Ramesh Kulkarni · P-2026-004821")).toBeTruthy();
    expect(within(receipt).getAllByText("₹600.00").length).toBeGreaterThan(0);
    // It says what it is not, rather than leaving somebody to assume.
    expect(
      within(receipt).getByText(/Results are issued separately as a laboratory report/),
    ).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Print the receipt" }));
    expect(print).toHaveBeenCalled();

    vi.unstubAllGlobals();
  });
});
