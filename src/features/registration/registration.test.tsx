// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  REGISTRATION_STEPS,
  canonicalStep,
  isStepReachable,
  resolveStep,
  visibleSteps,
} from "./steps";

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

/** The four things reachability asks about, with nothing chosen. */
const NOTHING = { patient: null, visit: null, order: null, hasSelection: false };

describe("the step rail", () => {
  it("offers a receptionist three stages", () => {
    // Three, having been five. Patient and Visit are one stage because
    // finding somebody and opening their attendance is one thing a
    // receptionist does (UI-13.1); Specimens and Payment are sections of
    // Review & Confirm because both are views of a placed order (UI-13.3).
    expect(visibleSteps(canFrom(RECEPTIONIST)).map((step) => step.id)).toEqual([
      "patient",
      "tests",
      "review",
    ]);
  });

  it("still offers the review without billing:create", () => {
    // The review is one screen for every caller: placing the order is
    // `order:create`, and the invoice, the money and the specimen records
    // are gated inside it rather than by withholding the stage. Withholding
    // it would leave a receptionist who cannot bill with nowhere to place an
    // order at all.
    const without = RECEPTIONIST.filter((code) => code !== "billing:create");
    expect(visibleSteps(canFrom(without)).map((step) => step.id)).toEqual([
      "patient",
      "tests",
      "review",
    ]);
  });

  it("offers the review to a caller who can only bill", () => {
    // How a billing desk reaches a registration from a link: no
    // `order:create`, so no catalogue, but the review of an order that
    // already exists is theirs.
    const ids = (codes: readonly string[]) => visibleSteps(canFrom(codes)).map((step) => step.id);

    expect(ids(["patient:read", "billing:create"])).toEqual(["patient", "review"]);
    expect(ids(["patient:read", "order:create"])).toEqual(["patient", "tests", "review"]);
    expect(ids(["patient:read"])).toEqual(["patient"]);
  });

  it("holds a stage shut until its parent exists", () => {
    const step = (id: string) => REGISTRATION_STEPS.find((candidate) => candidate.id === id);

    const tests = step("tests");
    expect(tests).toBeDefined();
    if (!tests) return;

    expect(isStepReachable(tests, { ...NOTHING, patient: {} })).toBe(false);
    expect(isStepReachable(tests, { ...NOTHING, patient: {}, visit: {} })).toBe(true);
  });

  it("opens the review on a selection as well as on an order", () => {
    // The review has two states and must be reachable in both: a proposal
    // held in the browser before the order exists, and the record after.
    const review = REGISTRATION_STEPS.find((candidate) => candidate.id === "review");
    expect(review).toBeDefined();
    if (!review) return;

    expect(isStepReachable(review, { ...NOTHING, patient: {}, visit: {} })).toBe(false);
    expect(
      isStepReachable(review, { ...NOTHING, patient: {}, visit: {}, hasSelection: true }),
    ).toBe(true);
    expect(isStepReachable(review, { ...NOTHING, patient: {}, visit: {}, order: {} })).toBe(true);
  });

  it("answers a URL asking for a stage that cannot be opened yet", () => {
    // A query string is user input, and a shared link outlives the state it
    // was shared from. The answer is where the work actually stands.
    const can = canFrom(RECEPTIONIST);

    expect(resolveStep("review", can, NOTHING)).toBe("patient");
    expect(resolveStep("review", can, { ...NOTHING, patient: {}, visit: {} })).toBe("tests");
    expect(resolveStep("review", can, { ...NOTHING, patient: {}, visit: {}, order: {} })).toBe(
      "review",
    );
    expect(resolveStep("not-a-step", can, { ...NOTHING, patient: {} })).toBe("patient");
  });

  it("resolves the step names earlier builds wrote", () => {
    // `?step=visit`, `?step=specimens` and `?step=payment` are in shared
    // links and browser histories. Each has to keep meaning the work it
    // named rather than falling back to wherever the registration happens to
    // stand — the record ids in the URL are unchanged, so a resumed
    // registration is the same registration.
    const can = canFrom(RECEPTIONIST);

    expect(canonicalStep("visit")).toBe("patient");
    expect(canonicalStep("specimens")).toBe("review");
    expect(canonicalStep("payment")).toBe("review");
    expect(canonicalStep("tests")).toBe("tests");
    expect(canonicalStep(null)).toBeNull();
    expect(canonicalStep("not-a-step")).toBe("not-a-step");

    expect(resolveStep("visit", can, { ...NOTHING, patient: {} })).toBe("patient");
    expect(resolveStep("specimens", can, { ...NOTHING, patient: {}, visit: {}, order: {} })).toBe(
      "review",
    );
    expect(resolveStep("payment", can, { ...NOTHING, patient: {}, visit: {}, order: {} })).toBe(
      "review",
    );
  });

  it("never resolves to a stage the caller cannot see", () => {
    const without = canFrom(["patient:read"]);
    expect(resolveStep("review", without, { ...NOTHING, patient: {}, visit: {}, order: {} })).toBe(
      "patient",
    );
  });
});

// ------------------------------------------------------------- the screen

/** Every request, as `METHOD path`, in order. */
const calls: string[] = [];
/** Every mutating request with its body, which is what R-1 is about. */
const writes: { call: string; body: unknown }[] = [];

const answers: { current: Record<string, unknown> } = { current: {} };

/**
 * `meta.total` for a path whose answer is not itself the list.
 *
 * A list answer counts itself, which is what every paginated screen reads.
 * `GET /patients/:id/history` is the exception — it returns a record *and* a
 * page of visits — and the count of the patient's visits is the figure the
 * stage reports, so a case that cares has to be able to say what it is.
 */
const totals: { current: Record<string, number> } = { current: {} };

function answerFor(path: string): unknown {
  const keys = Object.keys(answers.current);
  const key =
    keys.find((candidate) => candidate === path) ??
    keys.filter((candidate) => path.startsWith(candidate)).sort((a, b) => b.length - a.length)[0];
  return key === undefined ? null : answers.current[key];
}

function record(path: string, options?: { method?: string; body?: unknown }): string {
  const method = options?.method ?? "GET";
  const call = `${method} ${path}`;
  calls.push(call);
  if (method !== "GET") writes.push({ call, body: options?.body });
  return call;
}

/**
 * A refusal the server should answer one request with, keyed by
 * `METHOD /path`.
 *
 * Two of this phase's cases are about what the screen does when the server
 * says no — the patient list that cannot be read, and the duplicate the
 * registration has to turn into a decision — and neither is reachable
 * through the answer table, which only knows how to succeed. `once` is what
 * the duplicate needs: refused, then accepted on the re-submission that
 * carries `allowDuplicate`.
 */
interface Refusal {
  status: number;
  message: string;
  once?: boolean;
}

const refusals: { current: Record<string, Refusal> } = { current: {} };

/**
 * Paths whose read never answers.
 *
 * The one way to pin what a screen shows **while** it is waiting: the answer
 * table only knows how to succeed, and a request that resolves in a
 * microtask has no observable in-flight state at all.
 */
const hanging: { paths: string[] } = { paths: [] };

function refusalFor(call: string): Refusal | null {
  const refusal = refusals.current[call];
  if (refusal === undefined) return null;
  if (refusal.once === true) delete refusals.current[call];
  return refusal;
}

vi.mock("@/lib/api-client", () => ({
  apiRequest: (
    path: string,
    options?: { method?: string; body?: unknown; query?: Record<string, unknown> },
  ) => {
    const refusal = refusalFor(record(path, options));
    if (refusal) return Promise.reject(new FakeApiError(refusal.status, refusal.message));
    if (hanging.paths.includes(path)) return new Promise(() => undefined);

    const answer = answerFor(path);
    if (answer === null) return Promise.resolve({ data: [], meta: { total: 0 } });

    // The two orderable catalogues narrow by `search`, because that is what
    // the server does — and a scenario that corrects a test's configuration
    // needs a way to tell a fresh read from the rows still on screen.
    if ((path === "/api/v1/tests" || path === "/api/v1/packages") && Array.isArray(answer)) {
      const search = String(options?.query?.search ?? "").toLowerCase();
      const rows =
        search === ""
          ? answer
          : (answer as { name: string; code: string }[]).filter((row) =>
              `${row.name} ${row.code}`.toLowerCase().includes(search),
            );
      return Promise.resolve({ data: rows, meta: { total: rows.length } });
    }

    return Promise.resolve({
      data: answer,
      meta: { total: totals.current[path] ?? (Array.isArray(answer) ? answer.length : 1) },
    });
  },
  apiData: (path: string, options?: { method?: string; body?: unknown }) => {
    const refusal = refusalFor(record(path, options));
    if (refusal) return Promise.reject(new FakeApiError(refusal.status, refusal.message));
    if (hanging.paths.includes(path)) return new Promise(() => undefined);

    const answer = answerFor(path);
    return answer === null
      ? Promise.reject(new FakeApiError(404, "Not found"))
      : Promise.resolve(answer);
  },
  // The harness's own refusals are the class the screens test against, so
  // `caught instanceof ApiError` is true of them — which is what carries a
  // 409's message into the duplicate decision rather than into the generic
  // "could not save" path.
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

const permissions = { current: [] as readonly string[] };

/**
 * This membership's authorised branches.
 *
 * Configurable because the branch field only exists where there is a choice
 * to make: one branch and the server fills it in, several and the stage has
 * to ask before it can open the visit (docs/MULTI_TENANCY.md §11).
 */
const ANDHERI = { id: "b-1", name: "Andheri", code: "AND" };
const BANDRA = { id: "b-2", name: "Bandra", code: "BAN" };
const branches = { current: [ANDHERI] as readonly { id: string; name: string; code: string }[] };

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: {
      userId: "u1",
      email: "r.nair@example.test",
      activeTenant: {
        tenantCode: "LAB",
        branches: branches.current,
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
  totals.current = {};
  refusals.current = {};
  hanging.paths = [];
  permissions.current = [];
  branches.current = [ANDHERI];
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
    await userEvent.click(screen.getByRole("button", { name: "Register New Patient" }));
    await userEvent.type(screen.getByLabelText(/First name/), "Ramesh");
    answers.current["/api/v1/patients"] = patient;
    answers.current["/api/v1/patients/p-1"] = patient;
    await userEvent.click(screen.getByRole("button", { name: "Register" }));

    // ① continued — the visit, on the same stage, through the fields
    // `VisitForm`'s own drawer uses. Continuing is what opens it: one
    // gesture, and still its own request in its own position.
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Continue to Test Selection/ })).toBeTruthy();
    });
    answers.current["/api/v1/visits"] = visit;
    answers.current["/api/v1/visits/v-1"] = visit;
    await userEvent.click(screen.getByRole("button", { name: /Continue to Test Selection/ }));

    // ② The tests, on the selection stage — which writes nothing.
    await waitFor(() => {
      expect(screen.getByLabelText("Search the catalogue")).toBeTruthy();
    });
    await userEvent.click(await screen.findByRole("option", { name: /Lipid profile/ }));
    answers.current["/api/v1/orders"] = order;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/orders/o-1/samples"] = [];
    answers.current["/api/v1/tests/t-1"] = test;
    await userEvent.click(screen.getByRole("button", { name: "Review Registration" }));

    // ③ The review places the order (UI-13.3).
    await userEvent.click(await screen.findByRole("button", { name: "Place Order" }));

    // ③ continued — the invoice and the money, in the same stage's summary.
    answers.current["/api/v1/invoices"] = invoice;
    answers.current["/api/v1/invoices/i-1"] = invoice;
    answers.current["/api/v1/invoices/i-1/payments"] = [];
    await userEvent.click(await screen.findByRole("button", { name: "Raise the invoice" }));

    // Taking the money is the completion panel's control now (UI-13.6).
    await userEvent.click(await screen.findByRole("button", { name: "Record Payment" }));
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

  it("writes nothing on the specimens of a placed order, reached by its old link", async () => {
    // Acceptance 5. Specimens are planned by the server inside the
    // transaction that wrote the order; there is nothing here to submit.
    //
    // Reached through `?step=specimens`, which is what earlier builds wrote
    // and what is still in shared links — end to end, not only in
    // `canonicalStep`.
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
    // The superseded link still lands on the review — which, with an order
    // placed, has retired the rail for its completion panel (UI-13.6).
    expect(screen.getByRole("region", { name: "Order placed successfully" })).toBeTruthy();
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
    expect(writes).toHaveLength(0);
  });

  it("counts the tubes and says where each one stands", async () => {
    // The step showed a barcode, a specimen type and a list of tests, and
    // nothing else — so it could not answer either of the two questions
    // actually asked at the counter: how many tubes is this, and has any of
    // them been drawn already. `SAMPLE_LABEL` and `SAMPLE_TONE` exist and
    // every other surface showing a tube uses them.
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/orders/o-1/samples"] = [
      {
        id: "s-1",
        barcode: "SMP-00041",
        status: "PENDING",
        collectedAt: null,
        sampleType: { id: "serum", name: "Serum", code: "SER" },
        container: { id: "gold", name: "Gold-top SST", code: "SST" },
        items: [
          { id: "si-1", orderItemId: "oi-1", orderItem: { test: { name: "Lipid profile" } } },
        ],
      },
      {
        id: "s-2",
        barcode: "SMP-00042",
        status: "COLLECTED",
        collectedAt: "2026-12-01T04:20:00.000Z",
        sampleType: { id: "edta", name: "EDTA whole blood", code: "EDTA" },
        container: null,
        items: [],
      },
    ];
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&step=review");

    await renderWorkspace([...RECEPTIONIST, "sample:read"]);

    // The figure read out to the patient, before the list rather than
    // discovered by counting it.
    expect(await screen.findByText("2 specimens")).toBeTruthy();
    // The tally, in lifecycle order and omitting the statuses nobody is in.
    expect(screen.getByText("1 awaiting collection")).toBeTruthy();
    expect(screen.getByText("1 collected")).toBeTruthy();
    expect(screen.queryByText(/received/)).toBeNull();

    // And per tube, in the business-status vocabulary.
    expect(screen.getByText("Awaiting collection")).toBeTruthy();
    expect(screen.getByText("Collected")).toBeTruthy();
    // Which tests ride on the tube, labelled rather than left as a bare
    // comma list under a barcode.
    expect(screen.getByText("Tests: Lipid profile")).toBeTruthy();

    // Still read-only (acceptance 5).
    expect(writes).toHaveLength(0);
  });

  it("names a recollection rather than tidying it out of the row", async () => {
    // A tube exists because an earlier one was rejected, and `/samples` and
    // the order detail both say so. Hiding it here would make this the one
    // screen where a redrawn tube looks like an original.
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/orders/o-1/samples"] = [
      {
        id: "s-9",
        barcode: "SMP-00099",
        status: "PENDING",
        replacesSampleId: "s-1",
        sampleType: { id: "serum", name: "Serum", code: "SER" },
        container: null,
        items: [],
      },
    ];
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&step=review");

    await renderWorkspace([...RECEPTIONIST, "sample:read"]);

    expect(await screen.findByText(/recollection/)).toBeTruthy();
  });

  it("counts the tubes it derived for a role that cannot read the records", async () => {
    // The derived path gets the same panel and the same count — and
    // deliberately no status beside it, because it read the catalogue and
    // knows nothing about what has happened to any tube.
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/tests/t-1"] = test;
    answers.current["/api/v1/sample-types"] = [{ id: "serum", name: "Serum", code: "SER" }];
    answers.current["/api/v1/containers"] = [{ id: "gold", name: "Gold-top SST", code: "SST" }];
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&step=review");

    await renderWorkspace();

    expect(await screen.findByText("1 specimen")).toBeTruthy();
    expect(screen.queryByText(/awaiting collection/)).toBeNull();
  });

  it("derives the specimen plan for a role that cannot read specimens", async () => {
    // The default Receptionist holds no `sample:read` (§S.5.1), so the step
    // falls back to the catalogue — and says that is what it is showing.
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/tests/t-1"] = test;
    answers.current["/api/v1/sample-types"] = [{ id: "serum", name: "Serum", code: "SER" }];
    answers.current["/api/v1/containers"] = [{ id: "gold", name: "Gold-top SST", code: "SST" }];
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&step=review");

    await renderWorkspace();

    expect(await screen.findByText("What this order needs, from the test catalogue")).toBeTruthy();
    expect(await screen.findByText(/Serum \(SER\)/)).toBeTruthy();
    expect(calls).toContain("GET /api/v1/tests/t-1");
    // Never the specimen records, which this role would be refused.
    expect(calls).not.toContain("GET /api/v1/orders/o-1/samples");
    expect(writes).toHaveLength(0);
  });

  it("shows the tubes and the money on one screen", async () => {
    // What the merge is for. These were steps ④ and ⑤, so a receptionist with
    // a patient in front of them had to walk two tabs to answer "how many
    // tubes" and "how much" — and step ④ had no way on at all until one was
    // bolted to it. Both are sections of the review now.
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
        items: [],
      },
    ];
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&step=review");

    await renderWorkspace([...RECEPTIONIST, "sample:read"]);

    // The tube, with its real barcode and status.
    expect(await screen.findByText("SMP-00041")).toBeTruthy();
    const row = screen.getByText("SMP-00041").closest("li");
    expect(row).toBeTruthy();
    if (row) expect(within(row as HTMLElement).getByText("Awaiting collection")).toBeTruthy();
    // And the invoice, in the same stage's summary column.
    expect(screen.getByRole("button", { name: "Raise the invoice" })).toBeTruthy();
    // No navigation was needed to see both, and nothing was written.
    expect(writes).toHaveLength(0);
  });

  it("says who bills it when the caller cannot", async () => {
    // Payment used to be a tab that simply did not exist without
    // `billing:create`. The review is one screen for every caller, so the
    // gate moved inside it — and an empty summary column would read as one
    // that failed to load.
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/tests/t-1"] = test;
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&step=review");

    await renderWorkspace(RECEPTIONIST.filter((code) => code !== "billing:create"));

    expect(await screen.findByText("Not billed yet")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Raise the invoice" })).toBeNull();
    // The order stands either way, which is the whole point of saying it.
    expect(screen.getByText(/laboratory works this order either way/)).toBeTruthy();
    expect(writes).toHaveLength(0);
  });

  it("resumes the whole workspace from the URL", async () => {
    // Acceptance 3: no step's state exists only in memory.
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/invoices/i-1"] = invoice;
    answers.current["/api/v1/invoices/i-1/payments"] = [];
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review");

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

  it("keeps identity on screen at every stage, and the money where it belongs", async () => {
    // Acceptance 8, and the reason it exists: correct work filed against
    // the wrong person is the worst thing this product can produce. The
    // identifiers are pinned on every stage; the **figure** is pinned only
    // where no other panel states it, which the review's summary column
    // does a few centimetres above (UI-13.6).
    seedMasters();
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [] };
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/orders/o-1/samples"] = [];
    answers.current["/api/v1/tests"] = [test];
    answers.current["/api/v1/tests/t-1"] = test;
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&step=review");

    await renderWorkspace();

    const bar = await screen.findByRole("complementary", { name: "This registration" });
    expect(within(bar).getByText("Ramesh Kulkarni")).toBeTruthy();
    expect(within(bar).getByText("P-2026-004821")).toBeTruthy();
    expect(within(bar).getByText("V-2026-00412")).toBeTruthy();
    expect(within(bar).getByText("ORD-2026-00982")).toBeTruthy();
    // Not a second, louder demand for the same balance.
    expect(within(bar).queryByText("₹600.00")).toBeNull();

    // On a stage with no money panel of its own, the bar carries the figure.
    await userEvent.click(
      within(screen.getByRole("region", { name: "Patient and visit" })).getByRole("button", {
        name: "Edit",
      }),
    );
    const onStageOne = await screen.findByRole("complementary", { name: "This registration" });
    expect(within(onStageOne).getByText("₹600.00")).toBeTruthy();
  });

  it("keeps the review for a caller who cannot raise an invoice", async () => {
    // Three stages for everybody: withholding the review from somebody
    // without `billing:create` would leave them nowhere to place an order.
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/tests/t-1"] = test;
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&step=review");

    await renderWorkspace(RECEPTIONIST.filter((code) => code !== "billing:create"));

    // The review is theirs, and with an order placed it is the completion
    // panel they land on — the rail having retired (UI-13.6).
    expect(await screen.findByRole("region", { name: "Order placed successfully" })).toBeTruthy();
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
  });

  it("shows a step that is not ready yet, and will not open it", async () => {
    answers.current["/api/v1/patients"] = [];
    await renderWorkspace();

    const tests = screen.getByRole("tab", { name: /2. Tests/ });
    expect(tests).toHaveProperty("ariaDisabled", "true");

    await userEvent.click(tests);
    expect(screen.getByRole("tab", { name: /1. Patient & Visit/ })).toHaveProperty(
      "ariaSelected",
      "true",
    );
  });

  it("says that payment can be left, and leaves the order alone when it is", async () => {
    // Acceptance 6, and safety rule 6: payment gates nothing clinical.
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&step=review");

    await renderWorkspace();

    expect(
      await screen.findByText(/laboratory will work this order whether or not it is billed/),
    ).toBeTruthy();
    expect(writes).toHaveLength(0);
  });

  it("offers skipping the payment, and writes nothing when it is skipped", async () => {
    // Saying payment can be left while offering only `Raise the invoice`
    // left the one supported outcome as the only one with no control. The
    // skip is the **absence** of a request, which is what makes it safe to
    // offer at all (§Q.10 safety rule 6).
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&step=review");

    await renderWorkspace();

    await userEvent.click(await screen.findByRole("button", { name: "Continue without payment" }));

    expect(screen.getByText("Payment left for later")).toBeTruthy();
    // What is outstanding and who picks it up, rather than leaving "nothing
    // happened" to be inferred at the counter.
    expect(screen.getByText(/No invoice has been raised/)).toBeTruthy();
    expect(screen.getByText(/₹600.00 is still to be billed/)).toBeTruthy();
    // And the registration is said to be finished, in step ④'s own words.
    expect(screen.getByText(/That is this registration done/)).toBeTruthy();

    // The whole point: no invoice, no payment, no cancellation.
    expect(writes).toHaveLength(0);
  });

  it("takes the payment after all when the patient changes their mind", async () => {
    // Skipping is a decision made at a counter with the patient still
    // standing there, so reversing it has to cost one click and lose
    // nothing.
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&step=review");

    await renderWorkspace();

    await userEvent.click(await screen.findByRole("button", { name: "Continue without payment" }));
    expect(screen.queryByRole("button", { name: "Raise the invoice" })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Take the payment after all" }));

    expect(screen.getByRole("button", { name: "Raise the invoice" })).toBeTruthy();
    expect(screen.queryByText("Payment left for later")).toBeNull();
    expect(writes).toHaveLength(0);
  });

  it("skips a raised invoice without standing it down", async () => {
    // A raised invoice the patient is not paying today is the same outcome
    // as no invoice at all — and skipping must leave it exactly as raised.
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/invoices/i-1"] = invoice;
    answers.current["/api/v1/invoices/i-1/payments"] = [];
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review");

    await renderWorkspace();

    await userEvent.click(await screen.findByRole("button", { name: "Continue without payment" }));

    expect(screen.getByText(/INV-2026-00231 is raised and ₹600.00 is still owed/)).toBeTruthy();
    // The invoice identity and its figures stay on screen — skipping hides
    // the actions, not the record. (The number is also on the print-only
    // receipt, so this asks for the header's link specifically.)
    expect(screen.getByRole("link", { name: "INV-2026-00231" })).toBeTruthy();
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
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&step=review");

    await renderWorkspace();

    // The rail is gone in the completed state, so the way back to the
    // patient is the section's own Edit — which is what it is for.
    await userEvent.click(
      within(await screen.findByRole("region", { name: "Patient and visit" })).getByRole("button", {
        name: "Edit",
      }),
    );
    await userEvent.click(await screen.findByRole("button", { name: "Change patient" }));

    const written = String(replaceState.mock.calls.at(-1)?.[2]);
    expect(written).not.toContain("visit=");
    expect(written).not.toContain("order=");
    expect(written).not.toContain("patient=p-1");

    // And nothing of them is left on the screen either: the stage is back to
    // its search, with no identity, no history and no visit beside it.
    expect(screen.queryByText("P-2026-004821")).toBeNull();
    expect(screen.queryByText("V-2026-00412")).toBeNull();
  });
});

// ------------------------------------------------- the patient/visit stage

const doctor = { id: "d-1", name: "Dr A. Shah" };

const earlierVisit = {
  id: "v-0",
  visitNumber: "V-2026-00188",
  branchId: "b-1",
  patientId: "p-1",
  doctorId: "d-1",
  visitDate: "2026-10-04T05:30:00.000Z",
  status: "COMPLETED",
  notes: null,
  version: 2,
  branch: { id: "b-1", name: "Andheri", code: "AND" },
  doctor,
};

/**
 * Stage ① — Phase UI-13.1.
 *
 * What these pin, in order of how much they matter:
 *
 * 1. Merging the two screens merged no entity: the visit is still its own
 *    request, with the body `VisitForm`'s drawer sends, after the patient
 *    exists and before any order does.
 * 2. Continuing with a visit that already exists writes **nothing** and
 *    costs the registration none of its ids.
 * 3. The duplicate decision still belongs to the person at the desk.
 * 4. A field nobody can answer is absent; a stage nobody can finish says who
 *    finishes it.
 */
describe("the patient and visit stage", () => {
  it("searches for the patient and says how many matched", async () => {
    answers.current["/api/v1/patients"] = [patient];

    await renderWorkspace();

    // One box over code, name, phone and email — the receptionist has
    // something the patient said, not a field name.
    const box = screen.getByRole("combobox", { name: "Find the patient" });
    await userEvent.type(box, "kulkarni");

    const row = await screen.findByRole("option", { name: /Ramesh Kulkarni/ });
    // The five facts the counter identifies somebody by.
    expect(within(row).getByText("P-2026-004821")).toBeTruthy();
    expect(within(row).getByText("Male · 42y")).toBeTruthy();
    expect(within(row).getByText("9820000000")).toBeTruthy();

    expect(await screen.findByText("1 match")).toBeTruthy();
    expect(calls).toContain("GET /api/v1/patients");
    expect(writes).toHaveLength(0);
  });

  it("offers a retry when the patient list cannot be read", async () => {
    // A read that failed is not an empty laboratory, and the only recovery
    // that helps is asking again — not retyping a search that was never
    // going to answer.
    refusals.current["GET /api/v1/patients"] = { status: 500, message: "Service unavailable" };

    await renderWorkspace();

    expect(await screen.findByText("The patient list could not be read")).toBeTruthy();
    expect(screen.queryByRole("listbox", { name: "Matching patients" })).toBeNull();

    refusals.current = {};
    answers.current["/api/v1/patients"] = [patient];
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("option", { name: /Ramesh Kulkarni/ })).toBeTruthy();
  });

  it("selects a patient from the keyboard, without the mouse", async () => {
    // The rows were a table with a Choose button per row: usable with a
    // mouse, and only tabbable with a keyboard. They are a listbox now, and
    // focus never leaves the search box.
    watchUrl();
    answers.current["/api/v1/patients"] = [patient];
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [] };

    await renderWorkspace();

    const box = screen.getByRole("combobox", { name: "Find the patient" });
    await userEvent.click(box);
    await screen.findByRole("option", { name: /Ramesh Kulkarni/ });

    await userEvent.keyboard("{ArrowDown}");
    // The active row is announced, not merely coloured.
    expect(box.getAttribute("aria-activedescendant")).toBeTruthy();

    await userEvent.keyboard("{Enter}");

    expect(await screen.findByText("Visit")).toBeTruthy();
    // Acceptance 3: the choice is in the URL, not only in memory.
    expect(route.params.get("patient")).toBe("p-1");
  });

  it("shows what is coming, not the search box, while the patient is being read", async () => {
    // `patient` is null both before anybody is chosen and while the chosen
    // one is in flight, and those are different screens. Conflating them
    // flashed the search list back up after every click, and opened a
    // resumed registration as though its link had carried nothing.
    hanging.paths = ["/api/v1/patients/p-1"];
    route.params = new URLSearchParams("patient=p-1");

    await renderWorkspace();

    expect(screen.getByText("Reading the patient")).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Find the patient" })).toBeNull();
    // And the search is not being asked for behind it either.
    expect(calls).not.toContain("GET /api/v1/patients");
  });

  it("turns a duplicate refusal into a decision, and registers anyway on confirmation", async () => {
    // The one refusal in this product only a person at the desk can
    // resolve: twins sharing a birth date, a family sharing a phone. The
    // stage must never reimplement it — `PatientForm` is composed, so the
    // 409 and the `allowDuplicate` re-submission are the same ones
    // `/patients` sends (docs/PHASES.md §13).
    answers.current["/api/v1/patients"] = [];
    refusals.current["POST /api/v1/patients"] = {
      status: 409,
      message: "This looks like someone already registered here: Ramesh Kulkarni (P-2026-004821).",
      once: true,
    };

    await renderWorkspace();

    await userEvent.click(screen.getByRole("button", { name: "Register New Patient" }));
    await userEvent.type(screen.getByLabelText(/First name/), "Ramesh");
    await userEvent.click(screen.getByRole("button", { name: "Register" }));

    expect(await screen.findByText("Possible duplicate")).toBeTruthy();
    expect(screen.getByText(/already registered here/)).toBeTruthy();
    // Nothing was created by the refusal.
    expect(writes.filter((write) => write.call === "POST /api/v1/patients")).toHaveLength(1);
    expect(writes[0]?.body).not.toHaveProperty("allowDuplicate");

    answers.current["/api/v1/patients"] = patient;
    answers.current["/api/v1/patients/p-1"] = patient;
    await userEvent.click(
      screen.getByRole("button", { name: "This is a different person — register anyway" }),
    );

    await waitFor(() => {
      expect(writes.filter((write) => write.call === "POST /api/v1/patients")).toHaveLength(2);
    });
    // The judgement, recorded as the flag the server asks for.
    expect(writes[1]?.body).toMatchObject({ firstName: "Ramesh", allowDuplicate: true });
  });

  it("opens the visit with the referrer and notes the counter chose", async () => {
    // The fields are inline rather than behind a drawer, and the body is the
    // one `useVisitDraft` writes for both callers — so the stage and
    // `VisitForm` cannot drift.
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [] };
    answers.current["/api/v1/doctors"] = [doctor];
    route.params = new URLSearchParams("patient=p-1");

    await renderWorkspace();

    // Waited for by its option rather than by its field: the select renders
    // before `GET /doctors` answers, with only the walk-in choice in it.
    await screen.findByRole("option", { name: "Dr A. Shah" });
    await userEvent.selectOptions(screen.getByLabelText(/Referring doctor/), "d-1");
    await userEvent.type(screen.getByLabelText("Notes"), "Fasting since 8pm");

    answers.current["/api/v1/visits"] = visit;
    answers.current["/api/v1/visits/v-1"] = visit;
    await userEvent.click(screen.getByRole("button", { name: /Continue to Test Selection/ }));

    await waitFor(() => {
      expect(writes.map((write) => write.call)).toEqual(["POST /api/v1/visits"]);
    });
    // One branch in the grant, so it is contributed without a field — the
    // behaviour the drawer already had.
    expect(writes[0]?.body).toEqual({
      patientId: "p-1",
      branchId: "b-1",
      doctorId: "d-1",
      notes: "Fasting since 8pm",
    });
  });

  it("asks which branch before opening a visit where there is a choice", async () => {
    // `VisitsService.resolveBranch` answers 400 for exactly this, and stays
    // the authority; asking here only means nobody discovers it after
    // committing in front of a patient.
    branches.current = [ANDHERI, BANDRA];
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [] };
    answers.current["/api/v1/doctors"] = [];
    route.params = new URLSearchParams("patient=p-1");

    await renderWorkspace();

    await userEvent.click(
      await screen.findByRole("button", { name: /Continue to Test Selection/ }),
    );

    expect(screen.getByText("Choose the branch this visit takes place at.")).toBeTruthy();
    // Refused before the request, so nothing was written at all.
    expect(writes).toHaveLength(0);

    await userEvent.selectOptions(screen.getByLabelText(/Branch/), "b-2");
    answers.current["/api/v1/visits"] = { ...visit, branchId: "b-2" };
    answers.current["/api/v1/visits/v-1"] = { ...visit, branchId: "b-2" };
    await userEvent.click(screen.getByRole("button", { name: /Continue to Test Selection/ }));

    await waitFor(() => {
      expect(writes).toHaveLength(1);
    });
    expect(writes[0]?.body).toEqual({ patientId: "p-1", branchId: "b-2" });
  });

  it("continues without opening a second visit when one already exists", async () => {
    // Passing back through stage ① is how a resumed registration would lose
    // its order — or gain a duplicate visit. It does neither: continuing
    // with a visit that exists writes nothing and touches no id.
    watchUrl();
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [earlierVisit, visit] };
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&step=patient");

    await renderWorkspace();

    // The visit is a record now, not a form: no fields to answer twice.
    // Scoped to its own section — the context bar pins the same number at
    // the foot of every stage, which is the point of it.
    const section = await screen.findByRole("region", { name: "Visit" });
    expect(within(section).getByText("V-2026-00412")).toBeTruthy();
    expect(screen.queryByLabelText(/Referring doctor/)).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: /Continue to Test Selection/ }));

    expect(writes).toHaveLength(0);
    expect(route.params.get("step")).toBe("tests");
    expect(route.params.get("visit")).toBe("v-1");
    expect(route.params.get("order")).toBe("o-1");
  });

  it("shows the patient's earlier visits, and not the one just opened", async () => {
    // A receptionist arrives to do one of two things: start work, or check
    // what happened last time. The workspace could only answer the first.
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [earlierVisit, visit] };
    // Both of the patient's visits, as the server counts them — this one
    // and the one from October.
    totals.current["/api/v1/patients/p-1/history"] = 2;
    route.params = new URLSearchParams("patient=p-1&visit=v-1&step=patient");

    await renderWorkspace();

    expect(await screen.findByText("V-2026-00188")).toBeTruthy();
    expect(screen.getByText("1 earlier visit")).toBeTruthy();
    expect(screen.getByText("Dr A. Shah")).toBeTruthy();
    // The visit this registration opened is not one of them, and is counted
    // as neither.
    expect(screen.queryByText("2 earlier visits")).toBeNull();
    expect(calls).toContain("GET /api/v1/patients/p-1/history");
  });

  it("asks for no history without visit:read", async () => {
    // The endpoint demands `patient:read` **and** `visit:read`, so the stage
    // asks rather than discovering a refusal.
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/doctors"] = [];
    route.params = new URLSearchParams("patient=p-1");

    await renderWorkspace(RECEPTIONIST.filter((code) => code !== "visit:read"));

    expect(await screen.findByText("Visit")).toBeTruthy();
    expect(calls).not.toContain("GET /api/v1/patients/p-1/history");
  });

  it("offers no visit fields to a caller who cannot open one", async () => {
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [] };
    route.params = new URLSearchParams("patient=p-1");

    await renderWorkspace(RECEPTIONIST.filter((code) => code !== "visit:create"));

    // A field nobody can answer is absent, not disabled — and the stage says
    // who takes it from here rather than ending without a word.
    expect(await screen.findByText("Somebody else opens the visit")).toBeTruthy();
    expect(screen.queryByLabelText(/Referring doctor/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Continue to Test Selection/ })).toBeNull();
    expect(calls).not.toContain("GET /api/v1/doctors");
  });

  it("opens the visit and stops there for a caller who cannot order", async () => {
    // No Tests stage to continue to, so the primary action is the work it
    // actually does. A read-only end of the line still has to say so.
    watchUrl();
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [] };
    answers.current["/api/v1/doctors"] = [];
    route.params = new URLSearchParams("patient=p-1");

    await renderWorkspace(RECEPTIONIST.filter((code) => code !== "order:create"));

    answers.current["/api/v1/visits"] = visit;
    answers.current["/api/v1/visits/v-1"] = visit;
    await userEvent.click(await screen.findByRole("button", { name: "Open the visit" }));

    expect(await screen.findByText("Visit V-2026-00412 is open")).toBeTruthy();
    expect(writes.map((write) => write.call)).toEqual(["POST /api/v1/visits"]);
    expect(route.params.get("visit")).toBe("v-1");
  });

  it("resumes a patient and visit from the URL, including a pre-merge link", async () => {
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [visit] };
    // The step name earlier builds wrote for "open the visit".
    route.params = new URLSearchParams("patient=p-1&visit=v-1&step=visit");

    await renderWorkspace();

    expect(screen.getByRole("tab", { name: /1. Patient & Visit/ })).toHaveProperty(
      "ariaSelected",
      "true",
    );
    // Both records re-read from their ids rather than carried in memory.
    expect(calls).toContain("GET /api/v1/patients/p-1");
    expect(calls).toContain("GET /api/v1/visits/v-1");
    const section = await screen.findByRole("region", { name: "Visit" });
    expect(within(section).getByText("V-2026-00412")).toBeTruthy();
    expect(writes).toHaveLength(0);
  });
});

// -------------------------------------------------------------- the receipt

describe("the counter receipt", () => {
  it("prints the invoice the server returned, and is called a receipt", async () => {
    // Acceptance 7. Not a laboratory document: no letterhead, no stored
    // file, no number of its own (R-8).
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    // A receipt records money received, so this case has some: the control
    // is offered only once a payment exists (UI-13.6).
    answers.current["/api/v1/invoices/i-1"] = {
      ...invoice,
      paidAmount: "600.00",
      balanceAmount: "0.00",
      status: "PAID",
    };
    answers.current["/api/v1/invoices/i-1/payments"] = [];
    answers.current["/api/v1/tests/t-1"] = test;
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review");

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

    await userEvent.click(screen.getByRole("button", { name: "Print payment receipt" }));
    expect(print).toHaveBeenCalled();

    vi.unstubAllGlobals();
  });
});

// ------------------------------------------------- the receptionist's day

/**
 * The five workflows a front desk actually performs, end to end —
 * Phase UI-13.5.
 *
 * Everything above this point tests a property of a stage. These test the
 * **journeys**, because a registration is not a set of stages: it is one
 * task that crosses all three, and the defects that matter most live in the
 * seams — a draft lost on the way to the review, an order placed twice, a
 * patient swapped while a visit still points at the old one.
 *
 * Each scenario asserts the **request sequence** as well as the screen,
 * because the one invariant this workspace exists to protect is that
 * merging five screens into three merged no entity: patient, then visit,
 * then order, then invoice, then payment, each with the body its standalone
 * screen sends.
 */

/** A second serum test, in the same tube as `test`. */
const serumTest = {
  id: "t-2",
  name: "Liver function test",
  code: "LFT",
  price: "500.00",
  departmentId: "d-bio",
  requiresSpecimen: true,
  sampleTypeId: "serum",
  containerId: "gold",
  resultType: "QUANTITATIVE",
  turnaroundTime: 240,
};

/** A different sample type — so it cannot share the serum draw. */
const edtaTest = {
  id: "t-3",
  name: "Complete blood count",
  code: "CBC",
  price: "300.00",
  departmentId: "d-haem",
  requiresSpecimen: true,
  sampleTypeId: "edta",
  containerId: "lavender",
  resultType: "QUANTITATIVE",
  turnaroundTime: 60,
};

/** Needs a specimen and names no type: a misconfiguration, not a choice. */
const brokenTest = {
  id: "t-4",
  name: "Vitamin D",
  code: "VITD",
  price: "900.00",
  departmentId: "d-bio",
  requiresSpecimen: true,
  sampleTypeId: null,
  containerId: null,
  resultType: "QUANTITATIVE",
  turnaroundTime: null,
};

/** The master data every stage reads, and nothing a scenario does not need. */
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
  ];
  answers.current["/api/v1/packages"] = [];
  answers.current["/api/v1/doctors"] = [{ id: "d-1", name: "Dr A. Shah" }];
}

/** The order a scenario's selection produces, with the lines it chose. */
function placedOrder(
  items: readonly { id: string; testId: string; name: string; code: string; price: string }[],
  totals: { total: string; discount: string; net: string },
) {
  return {
    ...order,
    totalAmount: totals.total,
    discountAmount: totals.discount,
    netAmount: totals.net,
    items: items.map((item) => ({
      id: item.id,
      testId: item.testId,
      packageId: null,
      price: item.price,
      discount: "0.00",
      netAmount: item.price,
      status: "PENDING",
      test: { id: item.testId, name: item.name, code: item.code },
      package: null,
    })),
  };
}

const anInvoice = (over: Record<string, unknown> = {}) => ({ ...invoice, ...over });

describe("the receptionist's day", () => {
  it("A — registers, orders, bills, part-pays and prints", async () => {
    watchUrl();
    seedMasters();
    answers.current["/api/v1/patients"] = [];
    answers.current["/api/v1/tests"] = [test, serumTest];

    const print = vi.fn();
    vi.stubGlobal("print", print);

    await renderWorkspace();

    // ① A patient nobody has registered before.
    await userEvent.click(screen.getByRole("button", { name: "Register New Patient" }));
    await userEvent.type(screen.getByLabelText(/First name/), "Ramesh");
    answers.current["/api/v1/patients"] = patient;
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [] };
    await userEvent.click(screen.getByRole("button", { name: "Register" }));

    // ① continued — the visit, with the doctor who referred them.
    await screen.findByRole("option", { name: "Dr A. Shah" });
    await userEvent.selectOptions(screen.getByLabelText(/Referring doctor/), "d-1");
    answers.current["/api/v1/visits"] = visit;
    answers.current["/api/v1/visits/v-1"] = visit;
    await userEvent.click(screen.getByRole("button", { name: /Continue to Test Selection/ }));

    // ② Two tests, both serum, both in the same tube.
    await screen.findByRole("listbox", { name: "Tests and packages" });
    await userEvent.click(screen.getByRole("option", { name: /Lipid profile/ }));
    await userEvent.click(screen.getByRole("option", { name: /Liver function test/ }));

    const chosen = screen.getByRole("region", { name: /^Selected/ });
    expect(within(chosen).getByText("1 tube")).toBeTruthy();
    expect(within(chosen).getByText(/Shared by 2/)).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: /Review Registration/ }));

    // ③ The review, then the order.
    const placed = placedOrder(
      [
        { id: "oi-1", testId: "t-1", name: "Lipid profile", code: "LIPID", price: "600.00" },
        { id: "oi-2", testId: "t-2", name: "Liver function test", code: "LFT", price: "500.00" },
      ],
      { total: "1100.00", discount: "0.00", net: "1100.00" },
    );
    answers.current["/api/v1/orders"] = placed;
    answers.current["/api/v1/orders/o-1"] = placed;
    answers.current["/api/v1/tests/t-1"] = test;
    answers.current["/api/v1/tests/t-2"] = serumTest;

    expect(await screen.findByRole("region", { name: "Tests to be ordered" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Place Order" }));

    // The registration is finished, and says so.
    expect(await screen.findByRole("region", { name: "Order placed successfully" })).toBeTruthy();

    // ③ continued — the invoice, then part of the money.
    answers.current["/api/v1/invoices"] = anInvoice({ total: "1100.00", balanceAmount: "1100.00" });
    answers.current["/api/v1/invoices/i-1"] = anInvoice({
      total: "1100.00",
      balanceAmount: "1100.00",
    });
    answers.current["/api/v1/invoices/i-1/payments"] = [];
    await userEvent.click(screen.getByRole("button", { name: "Raise the invoice" }));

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
    // Taking the money is the completion panel's control now (UI-13.6).
    await userEvent.click(await screen.findByRole("button", { name: "Record Payment" }));
    const drawer = await screen.findByRole("dialog");
    await userEvent.click(within(drawer).getByRole("radio", { name: "Part payment" }));
    const amount = within(drawer).getByLabelText(/Amount/);
    await userEvent.clear(amount);
    await userEvent.type(amount, "600.00");

    // What the server will hold once the payment lands. `onSettled` re-reads
    // the invoice, so this is the answer that refetch gets.
    answers.current["/api/v1/invoices/i-1"] = anInvoice({
      total: "1100.00",
      paidAmount: "600.00",
      balanceAmount: "500.00",
      status: "PARTIALLY_PAID",
    });
    await userEvent.click(within(drawer).getByRole("button", { name: "Record payment" }));

    // The five requests, in order, each with the body its own screen sends.
    await waitFor(() => {
      expect(writes.map((write) => write.call)).toEqual([
        "POST /api/v1/patients",
        "POST /api/v1/visits",
        "POST /api/v1/orders",
        "POST /api/v1/invoices",
        "POST /api/v1/payments",
      ]);
    });
    expect(writes[1]?.body).toEqual({ patientId: "p-1", branchId: "b-1", doctorId: "d-1" });
    expect(writes[2]?.body).toEqual({
      visitId: "v-1",
      priority: "ROUTINE",
      items: [{ testId: "t-1" }, { testId: "t-2" }],
    });
    expect(writes[3]?.body).toEqual({ orderId: "o-1" });
    expect(writes[4]?.body).toEqual({
      invoiceId: "i-1",
      amount: "600.00",
      method: "CASH",
    });

    // Only now is a payment receipt a truthful thing to offer: ₹600 of the
    // ₹1,100 has actually been received (UI-13.6).
    await userEvent.click(await screen.findByRole("button", { name: "Print payment receipt" }));
    expect(print).toHaveBeenCalled();

    vi.unstubAllGlobals();
  });

  it("B — finds a returning patient, orders, skips the money and goes to collection", async () => {
    watchUrl();
    seedMasters();
    answers.current["/api/v1/patients"] = [patient];
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/tests"] = [edtaTest];

    const earlier = {
      ...visit,
      id: "v-0",
      visitNumber: "V-2026-00188",
      status: "COMPLETED",
      doctor: { id: "d-1", name: "Dr A. Shah" },
    };
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [earlier] };
    totals.current["/api/v1/patients/p-1/history"] = 1;

    await renderWorkspace([...RECEPTIONIST, "sample:read"]);

    // ① Found by what the patient said, not by a field name.
    await userEvent.type(screen.getByRole("combobox", { name: "Find the patient" }), "9820000000");
    await userEvent.click(await screen.findByRole("option", { name: /Ramesh Kulkarni/ }));

    // What happened last time, which is the other reason to be on this
    // screen at all.
    expect(await screen.findByText("V-2026-00188")).toBeTruthy();
    expect(screen.getByText("1 earlier visit")).toBeTruthy();

    answers.current["/api/v1/visits"] = visit;
    answers.current["/api/v1/visits/v-1"] = visit;
    await userEvent.click(screen.getByRole("button", { name: /Continue to Test Selection/ }));

    // ② One test.
    await screen.findByRole("listbox", { name: "Tests and packages" });
    await userEvent.click(screen.getByRole("option", { name: /Complete blood count/ }));
    await userEvent.click(screen.getByRole("button", { name: /Review Registration/ }));

    // ③ Placed, then left unbilled — which is a supported outcome.
    const placed = placedOrder(
      [{ id: "oi-1", testId: "t-3", name: "Complete blood count", code: "CBC", price: "300.00" }],
      { total: "300.00", discount: "0.00", net: "300.00" },
    );
    answers.current["/api/v1/orders"] = placed;
    answers.current["/api/v1/orders/o-1"] = placed;
    answers.current["/api/v1/orders/o-1/samples"] = [
      {
        id: "s-1",
        barcode: "SMP-00041",
        status: "PENDING",
        sampleType: { id: "edta", name: "EDTA whole blood", code: "EDTA" },
        container: { id: "lavender", name: "Lavender EDTA", code: "LAV" },
        items: [],
      },
    ];

    await userEvent.click(await screen.findByRole("button", { name: "Place Order" }));
    await userEvent.click(await screen.findByRole("button", { name: "Continue without payment" }));

    expect(screen.getByText("Payment left for later")).toBeTruthy();
    // Two requests only: the visit and the order. Nothing was billed.
    expect(writes.map((write) => write.call)).toEqual([
      "POST /api/v1/visits",
      "POST /api/v1/orders",
    ]);

    // The tube the laboratory now holds, and the way to the room that draws
    // it — the collection screen, narrowed to this order.
    const done = screen.getByRole("region", { name: "Order placed successfully" });
    expect(await screen.findByText("SMP-00041")).toBeTruthy();
    // With a tube waiting, collection is the **primary** action — not a
    // link beside the money (UI-13.6).
    expect(
      within(done)
        .getByRole("link", { name: /Go to Sample Collection/ })
        .getAttribute("href"),
    ).toBe("/samples?orderId=o-1&status=ALL");
    expect(within(done).getByRole("button", { name: /Go to Sample Collection/ })).toBeTruthy();
  });

  it("C — groups two draws, names a misconfigured test, and completes once it is fixed", async () => {
    watchUrl();
    seedMasters();
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [] };
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/tests"] = [test, serumTest, edtaTest, brokenTest];
    route.params = new URLSearchParams("patient=p-1&visit=v-1&step=tests");

    await renderWorkspace();

    await screen.findByRole("listbox", { name: "Tests and packages" });
    await userEvent.click(screen.getByRole("option", { name: /Lipid profile/ }));
    await userEvent.click(screen.getByRole("option", { name: /Liver function test/ }));
    await userEvent.click(screen.getByRole("option", { name: /Complete blood count/ }));

    // Two serum tests share one tube; the EDTA test gets its own.
    const chosen = screen.getByRole("region", { name: /^Selected/ });
    await waitFor(() => {
      expect(within(chosen).getByText("2 tubes")).toBeTruthy();
    });
    expect(within(chosen).getByText("Serum (SER)")).toBeTruthy();
    expect(within(chosen).getByText("EDTA whole blood (EDTA)")).toBeTruthy();

    // The misconfigured one is named and holds the registration shut.
    await userEvent.click(screen.getByRole("option", { name: /Vitamin D/ }));
    expect(await screen.findByText("1 test cannot be ordered yet")).toBeTruthy();
    expect(screen.getByText(/No specimen type is configured for Vitamin D/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Review Registration/ })).toHaveProperty(
      "disabled",
      true,
    );

    // Somebody with master-data access sets a specimen type. The fix reaches
    // this screen the way it reaches any other: the catalogue row changes,
    // and the line is taken off and put back on.
    await userEvent.click(within(chosen).getByRole("button", { name: "Remove Vitamin D" }));
    answers.current["/api/v1/tests"] = [
      test,
      serumTest,
      edtaTest,
      { ...brokenTest, sampleTypeId: "serum", containerId: "gold" },
    ];
    const search = screen.getByRole("combobox", { name: "Search the catalogue" });
    await userEvent.type(search, "vitamin");
    // Waited for by the count, not by the row: the rows on screen are the
    // previous query's until the debounced read lands, and clicking one of
    // those would add the version of the test that is still broken.
    expect(await screen.findByText("1 match")).toBeTruthy();
    await userEvent.click(screen.getByRole("option", { name: /Vitamin D/ }));

    await waitFor(() => {
      expect(screen.queryByText("1 test cannot be ordered yet")).toBeNull();
    });
    // And it joins the serum draw rather than adding a third tube.
    expect(
      within(screen.getByRole("region", { name: /^Selected/ })).getByText("2 tubes"),
    ).toBeTruthy();

    const placed = placedOrder(
      [
        { id: "oi-1", testId: "t-1", name: "Lipid profile", code: "LIPID", price: "600.00" },
        { id: "oi-2", testId: "t-2", name: "Liver function test", code: "LFT", price: "500.00" },
        { id: "oi-3", testId: "t-3", name: "Complete blood count", code: "CBC", price: "300.00" },
        { id: "oi-4", testId: "t-4", name: "Vitamin D", code: "VITD", price: "900.00" },
      ],
      { total: "2300.00", discount: "0.00", net: "2300.00" },
    );
    answers.current["/api/v1/orders"] = placed;
    answers.current["/api/v1/orders/o-1"] = placed;
    for (const row of [test, serumTest, edtaTest, brokenTest]) {
      answers.current[`/api/v1/tests/${row.id}`] = row;
    }

    await userEvent.click(screen.getByRole("button", { name: /Review Registration/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Place Order" }));

    expect(await screen.findByRole("region", { name: "Order placed successfully" })).toBeTruthy();
    expect(writes.map((write) => write.call)).toEqual(["POST /api/v1/orders"]);
    expect(writes[0]?.body).toMatchObject({
      items: [{ testId: "t-1" }, { testId: "t-2" }, { testId: "t-3" }, { testId: "t-4" }],
    });
  });

  it("D — resumes from the URL after an interruption, before and after the order", async () => {
    watchUrl();
    seedMasters();
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [] };
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/tests"] = [test];
    route.params = new URLSearchParams("patient=p-1&visit=v-1&step=tests");

    await renderWorkspace();
    await screen.findByRole("listbox", { name: "Tests and packages" });
    await userEvent.click(screen.getByRole("option", { name: /Lipid profile/ }));
    await userEvent.click(screen.getByRole("button", { name: /Review Registration/ }));
    await screen.findByRole("heading", { name: "Patient and visit" });

    // The counter is interrupted and the browser is reloaded.
    cleanup();
    await renderWorkspace();

    // The patient and the visit resume from their ids. The **selection**
    // does not: it was never a record, so there is nothing to resume, and
    // the workspace lands on the stage that builds one rather than on an
    // empty review.
    expect(await screen.findByRole("listbox", { name: "Tests and packages" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /2. Tests/ })).toHaveProperty("ariaSelected", "true");
    const bar = screen.getByRole("complementary", { name: "This registration" });
    expect(within(bar).getByText("P-2026-004821")).toBeTruthy();
    expect(within(bar).getByText("V-2026-00412")).toBeTruthy();
    expect(screen.getByRole("tab", { name: /3. Review & Confirm/ })).toHaveProperty(
      "ariaDisabled",
      "true",
    );

    // Re-chosen — and choosing does **not** move the screen, even though the
    // URL still asked for a review it could not open when this loaded.
    await userEvent.click(screen.getByRole("option", { name: /Lipid profile/ }));
    expect(screen.getByRole("tab", { name: /2. Tests/ })).toHaveProperty("ariaSelected", "true");
    expect(route.params.get("step")).toBe("tests");
    const placed = placedOrder(
      [{ id: "oi-1", testId: "t-1", name: "Lipid profile", code: "LIPID", price: "600.00" }],
      { total: "600.00", discount: "0.00", net: "600.00" },
    );
    answers.current["/api/v1/orders"] = placed;
    answers.current["/api/v1/orders/o-1"] = placed;
    answers.current["/api/v1/tests/t-1"] = test;
    await userEvent.click(screen.getByRole("button", { name: /Review Registration/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Place Order" }));
    await screen.findByRole("region", { name: "Order placed successfully" });

    // Interrupted again, after the order. Now there **is** a record, so the
    // whole finished registration comes back.
    cleanup();
    await renderWorkspace();

    const done = await screen.findByRole("region", { name: "Order placed successfully" });
    expect(within(done).getByText("ORD-2026-00982")).toBeTruthy();
    expect(route.params.get("order")).toBe("o-1");
    // One order, for all of that.
    expect(writes.filter((write) => write.call === "POST /api/v1/orders")).toHaveLength(1);
  });

  it("E — invalidates the visit, order and invoice when the patient changes", async () => {
    const replaceState = watchUrl();
    seedMasters();
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [] };
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/orders/o-1/samples"] = [];
    answers.current["/api/v1/invoices/i-1"] = invoice;
    answers.current["/api/v1/invoices/i-1/payments"] = [];
    answers.current["/api/v1/tests/t-1"] = test;
    answers.current["/api/v1/patients"] = [];
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review");

    await renderWorkspace();
    expect(await screen.findByRole("region", { name: "Order placed successfully" })).toBeTruthy();

    // The one way a workspace like this files work against the wrong person
    // is by keeping a child while the patient moves on.
    // The rail retires in the completed state, so the way back to the
    // patient is the section's own Edit.
    await userEvent.click(
      within(screen.getByRole("region", { name: "Patient and visit" })).getByRole("button", {
        name: "Edit",
      }),
    );
    await userEvent.click(await screen.findByRole("button", { name: "Change patient" }));

    const written = String(replaceState.mock.calls.at(-1)?.[2]);
    for (const key of ["patient=", "visit=", "order=", "invoice="]) {
      expect(written).not.toContain(key);
    }

    // Nothing of the previous registration survives on screen — not the
    // identity, not the visit, not the order, not the invoice.
    for (const gone of ["P-2026-004821", "V-2026-00412", "ORD-2026-00982", "INV-2026-00231"]) {
      expect(screen.queryByText(gone)).toBeNull();
    }
    // And the records themselves were never touched: changing a patient is
    // a change of context, not a cancellation.
    expect(writes).toHaveLength(0);
  });
});

// --------------------------------------------- what it asks the server for

/**
 * Request accounting — Phase UI-13.5 §4.
 *
 * A registration workspace that re-reads the catalogue on every keystroke, or
 * the specimens twice for one screen, is slow in exactly the place a queue
 * forms. These count the requests rather than trusting the code to be
 * careful.
 */
describe("the requests it makes", () => {
  const countOf = (call: string) => calls.filter((candidate) => candidate === call).length;

  it("reads the catalogue once per settled search, not once per keystroke", async () => {
    seedMasters();
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [] };
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/tests"] = [test, serumTest, edtaTest];
    route.params = new URLSearchParams("patient=p-1&visit=v-1&step=tests");

    await renderWorkspace();
    await screen.findByRole("listbox", { name: "Tests and packages" });
    expect(countOf("GET /api/v1/tests")).toBe(1);

    await userEvent.type(screen.getByRole("combobox", { name: "Search the catalogue" }), "lipid");

    // One more read for the whole word — the debounce is 200ms and five
    // keystrokes land well inside it.
    await waitFor(() => {
      expect(screen.getByText("1 match")).toBeTruthy();
    });
    expect(countOf("GET /api/v1/tests")).toBe(2);
    expect(countOf("GET /api/v1/packages")).toBe(2);
  });

  it("reads the master-data catalogues once per stage, not once per render", async () => {
    // `useCatalogueOptions` is called by the catalogue search, the specimen
    // plan and the review's department map. Each is one mount, one read.
    seedMasters();
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [] };
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/tests"] = [test];
    route.params = new URLSearchParams("patient=p-1&visit=v-1&step=tests");

    await renderWorkspace();
    await screen.findByRole("listbox", { name: "Tests and packages" });

    // Adding and removing a line re-derives the plan many times over; none
    // of it re-reads a catalogue.
    const before = countOf("GET /api/v1/sample-types");
    await userEvent.click(screen.getByRole("option", { name: /Lipid profile/ }));
    await userEvent.type(
      within(screen.getByRole("region", { name: /^Selected/ })).getByLabelText(
        "Discount on Lipid profile",
      ),
      "50",
    );
    expect(countOf("GET /api/v1/sample-types")).toBe(before);
    expect(countOf("GET /api/v1/departments")).toBe(1);
  });

  it("reads the order's specimens once, for the count and the list together", async () => {
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [] };
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/orders/o-1/samples"] = [
      {
        id: "s-1",
        barcode: "SMP-00041",
        status: "PENDING",
        sampleType: { id: "serum", name: "Serum", code: "SER" },
        container: null,
        items: [],
      },
    ];
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&step=review");

    await renderWorkspace([...RECEPTIONIST, "sample:read"]);

    expect(await screen.findByText("SMP-00041")).toBeTruthy();
    expect(countOf("GET /api/v1/orders/o-1/samples")).toBe(1);
    // And each record once, from its id.
    expect(countOf("GET /api/v1/orders/o-1")).toBe(1);
    expect(countOf("GET /api/v1/patients/p-1")).toBe(1);
  });

  it("re-reads the catalogue when the Tests stage is re-entered", async () => {
    // Documented rather than fixed: the catalogue reply lives in the stage,
    // so leaving and returning costs one more read of each list. Lifting it
    // to the workspace would keep a cache across a stage that can change the
    // selection it describes — a bigger change than the two requests it
    // saves, and the wrong one to make without a measurement from a real
    // laboratory's catalogue.
    seedMasters();
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [] };
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/tests"] = [test];
    route.params = new URLSearchParams("patient=p-1&visit=v-1&step=tests");

    await renderWorkspace();
    await screen.findByRole("listbox", { name: "Tests and packages" });
    await userEvent.click(screen.getByRole("option", { name: /Lipid profile/ }));
    expect(countOf("GET /api/v1/tests")).toBe(1);

    await userEvent.click(screen.getByRole("tab", { name: /1. Patient & Visit/ }));
    await screen.findByRole("heading", { name: "Patient" });
    await userEvent.click(screen.getByRole("tab", { name: /2. Tests/ }));
    await screen.findByRole("listbox", { name: "Tests and packages" });

    expect(countOf("GET /api/v1/tests")).toBe(2);
    // The selection itself is not re-read, because it never left: it is held
    // by the workspace, above both stages.
    expect(
      within(screen.getByRole("region", { name: /^Selected/ })).getByRole("heading", {
        name: "Selected (1)",
      }),
    ).toBeTruthy();
  });
});

// ------------------------------------------------------------- reachability

/**
 * Accessibility of the workspace itself — Phase UI-13.5 §3.
 *
 * `primitives.test.tsx` already pins the controls (a field is associated
 * with its label, a badge never says a thing in colour alone) and
 * `dialog.test.tsx` pins the drawer (focus moves in, Tab cycles, Escape
 * closes, focus is restored). These are the properties of the **workspace**:
 * its two custom listboxes, its rail, its announcements, and the fact that
 * every control it draws can be named out loud.
 */
describe("the workspace without a mouse", () => {
  it("adds a test from the keyboard, and keeps the caret in the search box", async () => {
    seedMasters();
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [] };
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/tests"] = [test, serumTest];
    route.params = new URLSearchParams("patient=p-1&visit=v-1&step=tests");

    await renderWorkspace();
    await screen.findByRole("listbox", { name: "Tests and packages" });

    const box = screen.getByRole("combobox", { name: "Search the catalogue" });
    box.focus();
    await userEvent.keyboard("{ArrowDown}");

    // The active option is announced through the combobox rather than only
    // coloured — the whole reason the rows are a listbox.
    const active = box.getAttribute("aria-activedescendant");
    expect(active).toBeTruthy();
    expect(document.getElementById(String(active))?.getAttribute("role")).toBe("option");

    await userEvent.keyboard("{Enter}");

    /* The cursor starts on the first row, so `↓` moved it to the second and
       `Enter` added **that** one — the row that was highlighted, which is
       the whole contract of an `aria-activedescendant` list. */
    const chosen = screen.getByRole("region", { name: /^Selected/ });
    expect(within(chosen).getByRole("heading", { name: "Selected (1)" })).toBeTruthy();
    expect(
      within(within(chosen).getByRole("list", { name: "Selected lines" })).getByText(
        "Liver function test",
      ),
    ).toBeTruthy();

    // Focus never left, so the next `Enter` adds the next test.
    expect(document.activeElement).toBe(box);

    // And what happened is said out loud, because the visible confirmation
    // is a row appearing and a total changing — neither of which reaches
    // somebody using a screen reader.
    expect(screen.getByText("Liver function test added. 1 selected.")).toBeTruthy();
  });

  it("is one tab stop for three stages, with the unreachable one skipped", async () => {
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [] };
    route.params = new URLSearchParams("patient=p-1");

    await renderWorkspace();

    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(3);
    // A roving tabindex: one stop for the whole rail.
    expect(tabs.filter((tab) => tab.getAttribute("tabindex") === "0")).toHaveLength(1);
    // The two that cannot be opened say so rather than being hidden.
    expect(tabs[1]).toHaveProperty("ariaDisabled", "true");
    expect(tabs[2]).toHaveProperty("ariaDisabled", "true");

    // Arrowing along the rail cannot land on either of them.
    (tabs[0] as HTMLElement).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: /1. Patient & Visit/ })).toHaveProperty(
      "ariaSelected",
      "true",
    );
  });

  it("names every control it draws on a finished registration", async () => {
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [] };
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/orders/o-1/samples"] = [];
    answers.current["/api/v1/invoices/i-1"] = invoice;
    answers.current["/api/v1/invoices/i-1/payments"] = [];
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review");

    await renderWorkspace([...RECEPTIONIST, "sample:read"]);
    await screen.findByRole("region", { name: "Order placed successfully" });

    // A control nobody can name is a control a screen reader announces as
    // "button". Icons are decorative here by construction, so the name has
    // to come from the text or an explicit label.
    const named = (node: HTMLElement) =>
      (node.getAttribute("aria-label") ?? node.textContent ?? "").trim();

    for (const control of [...screen.getAllByRole("button"), ...screen.getAllByRole("link")]) {
      expect(named(control as HTMLElement)).not.toBe("");
    }

    // The money is tabular and the identifiers are monospace, which is a
    // rendering choice; what matters here is that both are text.
    expect(screen.getByRole("complementary", { name: "Order and billing summary" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Order placed successfully" })).toBeTruthy();
  });

  it("opens the payment drawer as a named dialog and gives it focus", async () => {
    answers.current["/api/v1/patients/p-1"] = patient;
    answers.current["/api/v1/patients/p-1/history"] = { patient, visits: [] };
    answers.current["/api/v1/visits/v-1"] = visit;
    answers.current["/api/v1/orders/o-1"] = order;
    answers.current["/api/v1/invoices/i-1"] = invoice;
    answers.current["/api/v1/invoices/i-1/payments"] = [];
    route.params = new URLSearchParams("patient=p-1&visit=v-1&order=o-1&invoice=i-1&step=review");

    await renderWorkspace();

    await userEvent.click(await screen.findByRole("button", { name: "Record Payment" }));

    const drawer = await screen.findByRole("dialog", { name: "Record payment" });
    expect(drawer.contains(document.activeElement)).toBe(true);

    // And Escape leaves without taking any money.
    await userEvent.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(writes).toHaveLength(0);
  });
});
