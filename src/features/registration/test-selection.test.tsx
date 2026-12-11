// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { OrderableTest } from "@/features/orders/types";

/**
 * Stage ② of the registration workspace — Phase UI-13.2.
 *
 * `order-builder.test.tsx` and `specimen-plan.test.tsx` cover the same
 * machinery behind `/visits/[visitId]/order`; the three hooks they exercise
 * are now shared, and these cases are about the stage built on top of them.
 * What they pin, in order of how much it matters:
 *
 * 1. **The stage writes nothing.** The review places the order, with the body
 *    the standalone screen sends — no patient, no branch, no amounts.
 * 2. **The tubes are recomputed live, and never silently.** Two tests
 *    agreeing on a sample type but naming different containers are two
 *    draws; a test needing a specimen nobody configured is named and holds
 *    the order shut.
 * 3. **A package is one charge**, never its tests.
 * 4. **The selection survives** a panel switch and a stage switch.
 * 5. The department rail narrows loaded rows and asks the server to filter
 *    nothing (B-20).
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
    record(path, options);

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
    record(path, options);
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

const KFT = aTest({
  id: "t-kft",
  name: "Kidney function test",
  code: "KFT",
  price: "450.00",
  departmentId: "d-bio",
});

/** Serum, but drawn into a different tube — so it cannot share LFT's draw. */
const ESR = aTest({
  id: "t-esr",
  name: "ESR",
  code: "ESR",
  price: "120.00",
  departmentId: "d-haem",
  sampleTypeId: "serum",
  containerId: "citrate",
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

const HEALTH_CHECK = {
  id: "pk-1",
  name: "Health check",
  code: "HEALTH",
  price: "1200.00",
};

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

/** The stage, reached the way a receptionist reaches it. */
async function renderStage(codes: readonly string[] = RECEPTIONIST) {
  permissions.current = codes;
  seedMasters();
  route.params = new URLSearchParams("patient=p-1&visit=v-1&step=tests");

  const { default: RegistrationPage } = await import("@/app/(app)/registration/page");
  const rendered = render(<RegistrationPage />);

  // Nothing is asserted until the catalogue has answered once: every case
  // here is about rows.
  await screen.findByRole("listbox", { name: "Tests and packages" });
  return rendered;
}

const option = (name: RegExp | string) => screen.getByRole("option", { name });
const selectedPanel = () => screen.getByRole("region", { name: /^Selected/ });

/** The catalogue rows, which are not the `<option>`s of the priority select. */
const catalogueRows = () =>
  within(screen.getByRole("listbox", { name: "Tests and packages" })).getAllByRole("option");

/** One chosen line, so a price is read where it belongs rather than globally. */
function line(name: string): HTMLElement {
  const lines = within(selectedPanel()).getByRole("list", { name: "Selected lines" });
  const node = within(lines).getByText(name).closest("li");
  if (node === null) throw new Error(`no selected line for ${name}`);
  return node as HTMLElement;
}

/** The emphasised row of a `MoneySummary` — the figure read out loud. */
function totalOf(label: string): string {
  const summary = within(selectedPanel()).getByLabelText(label);
  return within(summary).getAllByRole("definition").at(-1)?.textContent ?? "";
}

/** The pinned figure at the foot of the workspace. */
function pinned() {
  return screen.getByRole("complementary", { name: "This registration" });
}

// ----------------------------------------------------------------- the cases

describe("the catalogue column", () => {
  it("searches the catalogue and says how much of it is loaded", async () => {
    catalogue.tests = [CBC, LFT, KFT];
    await renderStage();

    expect(await screen.findByText("3 matches")).toBeTruthy();

    await userEvent.type(screen.getByRole("combobox", { name: "Search the catalogue" }), "liver");

    // Debounced, then narrowed by the server's own predicate.
    await waitFor(() => {
      expect(screen.getByText("1 match")).toBeTruthy();
    });
    expect(option(/Liver function test/)).toBeTruthy();
    expect(screen.queryByRole("option", { name: /Complete blood count/ })).toBeNull();
    expect(writes).toHaveLength(0);
  });

  it("shows what a row is, beyond its name and price", async () => {
    catalogue.tests = [CBC, CONSULT, UNCONFIGURED];
    await renderStage();

    // Code, department and the specimen the test is drawn into — the four
    // things that tell two similarly-named assays apart.
    expect(within(option(/Complete blood count/)).getByText(/CBC/)).toBeTruthy();
    expect(
      within(option(/Complete blood count/)).getByText(/Haematology.*EDTA whole blood/),
    ).toBeTruthy();
    expect(within(option(/Complete blood count/)).getByText("₹300.00")).toBeTruthy();

    // All three specimen states are said out loud, including the two that
    // are not a tube.
    expect(within(option(/Consultation/)).getByText(/No specimen/)).toBeTruthy();
    expect(within(option(/Vitamin D/)).getByText(/Specimen not configured/)).toBeTruthy();
  });

  it("distinguishes an unreadable catalogue from an empty one, and retries", async () => {
    catalogue.fail = true;
    permissions.current = RECEPTIONIST;
    seedMasters();
    route.params = new URLSearchParams("patient=p-1&visit=v-1&step=tests");

    const { default: RegistrationPage } = await import("@/app/(app)/registration/page");
    render(<RegistrationPage />);

    expect(await screen.findByText("The catalogue could not be read")).toBeTruthy();
    expect(screen.queryByText("Nothing matches.")).toBeNull();

    catalogue.fail = false;
    catalogue.tests = [LFT];
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("option", { name: /Liver function test/ })).toBeTruthy();
  });

  it("loads another page rather than the whole catalogue", async () => {
    // Fifty-one rows: one more than the stage's page, which is the point —
    // `MAX_PAGE_SIZE` is 100 and a catalogue is longer than that, so the
    // rest arrives on request (B-20, §S.9 D-3).
    catalogue.tests = Array.from({ length: 51 }, (_, index) =>
      aTest({ id: `t-${String(index)}`, name: `Assay ${String(index)}`, departmentId: "d-bio" }),
    );

    await renderStage();

    expect(await screen.findByText("50 of 51 loaded — search, or load more.")).toBeTruthy();
    expect(catalogueRows()).toHaveLength(50);

    await userEvent.click(screen.getByRole("button", { name: "Load more" }));

    await waitFor(() => {
      expect(catalogueRows()).toHaveLength(51);
    });
    expect(screen.getByText("51 matches")).toBeTruthy();
    // Appended, not re-requested from the top.
    expect(calls.filter((call) => call === "GET /api/v1/tests")).toHaveLength(2);
  });
});

describe("the department rail", () => {
  it("narrows the rows it has without asking the server to filter", async () => {
    catalogue.tests = [CBC, LFT, KFT, CONSULT];
    catalogue.packages = [HEALTH_CHECK];
    await renderStage();

    const rail = screen.getByRole("navigation", { name: "Test categories" });

    // Every department present in the loaded rows, named from the
    // departments catalogue, with the tests that name none as a real group.
    expect(within(rail).getByRole("button", { name: /Biochemistry/ })).toBeTruthy();
    expect(within(rail).getByRole("button", { name: /Haematology/ })).toBeTruthy();
    expect(within(rail).getByRole("button", { name: /No department/ })).toBeTruthy();
    expect(within(rail).getByRole("button", { name: /Packages/ })).toBeTruthy();

    await userEvent.click(within(rail).getByRole("button", { name: /Biochemistry/ }));

    expect(option(/Liver function test/)).toBeTruthy();
    expect(option(/Kidney function test/)).toBeTruthy();
    expect(screen.queryByRole("option", { name: /Complete blood count/ })).toBeNull();
    expect(screen.queryByRole("option", { name: /Health check/ })).toBeNull();
    // The highlight says where you are.
    expect(
      within(rail)
        .getByRole("button", { name: /Biochemistry/ })
        .getAttribute("aria-current"),
    ).toBe("true");

    // Grouping and filtering in the browser, because `GET /tests` takes no
    // department parameter. Nothing pretends otherwise.
    for (const call of calls) expect(call).not.toContain("departmentId");
    expect(within(rail).getByText(/Counts cover the 5 loaded here/)).toBeTruthy();
  });

  it("shows only the packages when the packages category is chosen", async () => {
    catalogue.tests = [LFT];
    catalogue.packages = [HEALTH_CHECK];
    await renderStage();

    const rail = screen.getByRole("navigation", { name: "Test categories" });
    await userEvent.click(within(rail).getByRole("button", { name: /Packages/ }));

    expect(option(/Health check/)).toBeTruthy();
    expect(screen.queryByRole("option", { name: /Liver function test/ })).toBeNull();
  });
});

describe("the selection", () => {
  it("adds and removes lines, keeping the running total exact", async () => {
    catalogue.tests = [CBC, LFT];
    await renderStage();

    await userEvent.click(option(/Complete blood count/));
    await userEvent.click(option(/Liver function test/));

    const panel = selectedPanel();
    expect(within(panel).getByRole("heading", { name: "Selected (2)" })).toBeTruthy();
    // Summed in integer paise, never in a float (docs/DATABASE.md §2).
    expect(totalOf("Order totals")).toBe("₹800.00");
    // And pinned at the foot of the page, where it is read out — not ₹0.00,
    // which is what an order that does not exist yet would have said.
    expect(within(pinned()).getByText("Selected")).toBeTruthy();
    expect(within(pinned()).getByText("₹800.00")).toBeTruthy();

    await userEvent.click(
      within(panel).getByRole("button", { name: "Remove Liver function test" }),
    );

    expect(within(selectedPanel()).getByRole("heading", { name: "Selected (1)" })).toBeTruthy();
    expect(totalOf("Order totals")).toBe("₹300.00");
    // An added row is marked and cannot be added twice.
    await userEvent.click(option(/Complete blood count/));
    expect(within(selectedPanel()).getByRole("heading", { name: "Selected (1)" })).toBeTruthy();
    expect(writes).toHaveLength(0);
  });

  it("adds a package as one charge, never as its tests", async () => {
    catalogue.tests = [LFT];
    catalogue.packages = [HEALTH_CHECK];
    answers.current["/api/v1/packages/pk-1"] = { ...HEALTH_CHECK, tests: [LFT, CBC] };
    await renderStage();

    await userEvent.click(option(/Health check/));

    const panel = selectedPanel();
    expect(within(panel).getByRole("heading", { name: "Selected (1)" })).toBeTruthy();
    expect(within(panel).getByText("package")).toBeTruthy();
    // The package's price, once, on its own line. Its tests are the server's
    // zero-priced lines and are never billed — or counted — here.
    expect(within(line("Health check")).getByText("₹1,200.00")).toBeTruthy();
    expect(within(panel).queryByText("₹500.00")).toBeNull();
    expect(totalOf("Order totals")).toBe("₹1,200.00");

    // But they do count towards the tubes, which is what the expansion is
    // read for.
    await waitFor(() => {
      expect(within(selectedPanel()).getByText("2 tubes")).toBeTruthy();
    });
    expect(calls).toContain("GET /api/v1/packages/pk-1");
  });

  it("refuses a discount larger than the line it applies to", async () => {
    catalogue.tests = [LFT];
    await renderStage();
    await userEvent.click(option(/Liver function test/));

    const panel = selectedPanel();
    await userEvent.type(within(panel).getByLabelText("Discount on Liver function test"), "600.00");

    // The server's CHECK constraint, said before the order is sent.
    expect(await screen.findByText("More than the ₹500.00 this line costs.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Review Registration/ })).toHaveProperty(
      "disabled",
      true,
    );
  });

  it("shows what a discounted line comes to", async () => {
    catalogue.tests = [LFT];
    await renderStage();
    await userEvent.click(option(/Liver function test/));

    await userEvent.type(
      within(selectedPanel()).getByLabelText("Discount on Liver function test"),
      "50",
    );

    const row = line("Liver function test");
    // The price struck through, and what the line actually comes to.
    expect(within(row).getByText("₹500.00")).toBeTruthy();
    expect(within(row).getByText("₹450.00")).toBeTruthy();
    expect(totalOf("Order totals")).toBe("₹450.00");
  });

  it("keeps the selection through a panel switch and a stage switch", async () => {
    // The mobile segmented control and the stage rail are the two ways a
    // half-built order used to be lost.
    catalogue.tests = [CBC];
    await renderStage();
    await userEvent.click(option(/Complete blood count/));

    await userEvent.click(screen.getByRole("radio", { name: /Selected/ }));
    expect(within(selectedPanel()).getByRole("heading", { name: "Selected (1)" })).toBeTruthy();

    await userEvent.click(screen.getByRole("radio", { name: "Catalogue" }));
    await userEvent.click(screen.getByRole("tab", { name: /1. Patient & Visit/ }));
    await userEvent.click(screen.getByRole("tab", { name: /2. Tests/ }));

    expect(
      within(await screen.findByRole("region", { name: /^Selected/ })).getByRole("heading", {
        name: "Selected (1)",
      }),
    ).toBeTruthy();
    // And the rail counts it while it is still a selection.
    expect(screen.getByRole("tab", { name: /2. Tests/ }).textContent).toContain("1");
  });
});

describe("the live specimen plan", () => {
  it("recomputes the tubes as tests are added and removed", async () => {
    catalogue.tests = [CBC, LFT, KFT];
    await renderStage();

    // Nothing chosen: the column says so rather than claiming zero tubes.
    expect(screen.getByText("No specimen yet.")).toBeTruthy();

    await userEvent.click(option(/Liver function test/));
    expect(await screen.findByText("1 tube")).toBeTruthy();
    expect(screen.getByText("Tube 1")).toBeTruthy();

    // KFT is serum in the same tube, so it joins the draw rather than adding
    // one — and the row names both tests.
    await userEvent.click(option(/Kidney function test/));
    await waitFor(() => {
      expect(
        screen.getByText(/Shared by 2: Liver function test, Kidney function test/),
      ).toBeTruthy();
    });

    // CBC is a different sample type: a second tube.
    await userEvent.click(option(/Complete blood count/));
    await waitFor(() => {
      expect(within(selectedPanel()).getByText("2 tubes")).toBeTruthy();
    });
    // Named from the catalogues, never shown as an id.
    expect(within(selectedPanel()).getByText("EDTA whole blood (EDTA)")).toBeTruthy();
    expect(within(selectedPanel()).getByText("Lavender EDTA (LAV)")).toBeTruthy();

    await userEvent.click(
      within(selectedPanel()).getByRole("button", { name: "Remove Complete blood count" }),
    );
    await waitFor(() => {
      expect(within(selectedPanel()).getByText("1 tube")).toBeTruthy();
    });
  });

  it("plans a draw each when one sample type names two containers", async () => {
    // The defect this grouping exists to prevent: merging these would leave
    // one tube in which one of the two tests cannot be run, and nothing
    // downstream would say so.
    catalogue.tests = [LFT, ESR];
    await renderStage();

    await userEvent.click(option(/Liver function test/));
    await userEvent.click(option(/^ESR/));

    await waitFor(() => {
      expect(within(selectedPanel()).getByText("2 tubes")).toBeTruthy();
    });
    const panel = selectedPanel();
    // The same sample type twice, because the containers differ — merging
    // them would leave one tube in which one of the two tests cannot be run.
    expect(within(panel).getAllByText("Serum (SER)")).toHaveLength(2);
    expect(within(panel).getByText("Gold-top SST (SST)")).toBeTruthy();
    expect(within(panel).getByText("Citrate (CIT)")).toBeTruthy();
    expect(within(panel).getByText("Tube 1")).toBeTruthy();
    expect(within(panel).getByText("Tube 2")).toBeTruthy();
  });

  it("names a test that needs no specimen rather than omitting it", async () => {
    catalogue.tests = [CONSULT];
    await renderStage();
    await userEvent.click(option(/Consultation/));

    expect(await screen.findByText("No specimen needed: Consultation")).toBeTruthy();
    // It is orderable: a configuration choice is not a fault.
    expect(screen.getByRole("button", { name: /Review Registration/ })).toHaveProperty(
      "disabled",
      false,
    );
  });

  it("holds the order shut for a test whose specimen is not configured", async () => {
    catalogue.tests = [LFT, UNCONFIGURED];
    await renderStage();

    await userEvent.click(option(/Liver function test/));
    await userEvent.click(option(/Vitamin D/));

    // Named, in the business-status palette, with what to do about it.
    expect(await screen.findByText("1 test cannot be ordered yet")).toBeTruthy();
    expect(screen.getByText(/No specimen type is configured for Vitamin D/)).toBeTruthy();

    const review = screen.getByRole("button", { name: /Review Registration/ });
    expect(review).toHaveProperty("disabled", true);
    // And the control says why it is shut rather than leaving a dead end.
    expect(screen.getByText(/Vitamin D has no configured specimen/)).toBeTruthy();

    await userEvent.click(review);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(writes).toHaveLength(0);
  });
});

describe("handing over to the review", () => {
  it("opens the review without writing anything", async () => {
    catalogue.tests = [CBC, LFT];
    await renderStage();

    await userEvent.click(option(/Liver function test/));
    await userEvent.click(screen.getByRole("button", { name: /Review Registration/ }));

    // Stage ③, which is where the order is placed (UI-13.3). The selection
    // travels with it, and nothing has been sent.
    expect(await screen.findByRole("heading", { name: "Patient and visit" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /3. Review & Confirm/ })).toHaveProperty(
      "ariaSelected",
      "true",
    );
    expect(screen.getByRole("button", { name: "Place Order" })).toBeTruthy();
    expect(writes).toHaveLength(0);
  });

  it("offers no review at all until something is selected", async () => {
    catalogue.tests = [LFT];
    await renderStage();

    expect(screen.getByRole("button", { name: /Review Registration/ })).toHaveProperty(
      "disabled",
      true,
    );
    expect(screen.getByText("Add at least one test or package.")).toBeTruthy();
    // And the stage rail agrees: there is nothing to review yet.
    expect(screen.getByRole("tab", { name: /3. Review & Confirm/ })).toHaveProperty(
      "ariaDisabled",
      "true",
    );
  });

  it("keeps the selection when the review is opened and left again", async () => {
    catalogue.tests = [CBC];
    await renderStage();

    await userEvent.click(option(/Complete blood count/));
    await userEvent.click(screen.getByRole("button", { name: /Review Registration/ }));
    await screen.findByRole("heading", { name: "Patient and visit" });

    await userEvent.click(screen.getByRole("tab", { name: /2. Tests/ }));

    expect(
      within(await screen.findByRole("region", { name: /^Selected/ })).getByRole("heading", {
        name: "Selected (1)",
      }),
    ).toBeTruthy();
  });
});
