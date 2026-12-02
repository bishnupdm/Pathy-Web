// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ALL_BRANCHES, branchFilter } from "@/lib/branch-context";
import { isActive, isVisible, NAV_GROUPS, OPERATIONS } from "./nav-items";

/**
 * The shell's correctness properties — the ones that would regress silently.
 *
 * Not a rendering snapshot: a class changing is not a regression. These
 * cover the rules the shell is responsible for — which nav entry is
 * current, what reaches a query string, and the one that matters most:
 * **the palette never asks for a resource the caller cannot read**
 * (docs/UI_IMPLEMENTATION_PLAN.md, UI-3 acceptance).
 */

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/dashboard",
}));

/** Records every request, as `path` plus its serialised query. */
const requested: string[] = [];

/**
 * What `apiRequest` answers, by path fragment.
 *
 * The palette tests only care that a request happened, so the default
 * `{ data: [] }` still serves them. The badge tests care about `meta.total`
 * and about the dashboard's section-omission, so they seed this instead.
 */
const responses: Record<string, { data: unknown; meta?: { total?: number } }> = {};

vi.mock("@/lib/api-client", () => ({
  apiRequest: (path: string, options?: { query?: Record<string, unknown> }) => {
    const query = Object.entries(options?.query ?? {})
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => `${key}=${String(value)}`)
      .join("&");
    requested.push(query === "" ? path : `${path}?${query}`);

    const match = Object.keys(responses).find((fragment) => path.includes(fragment));
    return Promise.resolve(match === undefined ? { data: [] } : responses[match]);
  },
  apiData: () => Promise.resolve({}),
  ApiError: class extends Error {},
}));

const permissions = { current: [] as string[] };
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: { userId: "u1", email: "r.nair@example.test", activeTenant: null },
    loading: false,
    signIn: vi.fn(),
    signOut: vi.fn(),
    can: (permission: string) => permissions.current.includes(permission),
  }),
}));

vi.mock("@/lib/branch-context", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/branch-context")>();
  return { ...actual, useBranch: () => ({ branchId: "" }) };
});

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
  requested.length = 0;
  for (const key of Object.keys(responses)) delete responses[key];
  permissions.current = [];
  push.mockReset();
});

describe("isActive", () => {
  it("marks the exact route", () => {
    expect(isActive("/patients", "/patients")).toBe(true);
  });

  it("keeps the parent current on a child route", () => {
    expect(isActive("/patients/abc-123", "/patients")).toBe(true);
    expect(isActive("/master-data/tests/t-1", "/master-data/tests")).toBe(true);
  });

  it("does not match a sibling that merely shares a prefix", () => {
    // The old `pathname.startsWith(href)` would have lit "Tests" here.
    expect(isActive("/master-data/tests-archive", "/master-data/tests")).toBe(false);
    expect(isActive("/patients-export", "/patients")).toBe(false);
  });

  it("does not mark an unrelated route", () => {
    expect(isActive("/billing", "/patients")).toBe(false);
  });
});

describe("branchFilter", () => {
  it("drops the parameter entirely when all branches are in scope", () => {
    // `undefined`, not "", so `apiRequest` omits it rather than sending
    // `branchId=`.
    expect(branchFilter(ALL_BRANCHES)).toBeUndefined();
  });

  it("passes a chosen branch through", () => {
    expect(branchFilter("branch-7")).toBe("branch-7");
  });
});

describe("CommandPalette", () => {
  async function openWith(perms: string[], query: string) {
    permissions.current = perms;
    const { CommandPalette } = await import("./command-palette");

    const user = userEvent.setup();
    render(<CommandPalette open onClose={vi.fn()} />);

    await user.type(screen.getByRole("textbox"), query);
    return user;
  }

  it("never requests a resource the caller cannot read", async () => {
    await openWith(["patient:read", "sample:read"], "nair");

    await waitFor(() => {
      expect(requested.length).toBeGreaterThan(0);
    });

    expect(requested.some((path) => path.includes("/patients"))).toBe(true);
    expect(requested.some((path) => path.includes("/samples"))).toBe(true);

    // Not requested and then hidden — not requested at all.
    expect(requested.some((path) => path.includes("/orders"))).toBe(false);
    expect(requested.some((path) => path.includes("/visits"))).toBe(false);
    expect(requested.some((path) => path.includes("/reports"))).toBe(false);
    expect(requested.some((path) => path.includes("/invoices"))).toBe(false);
  });

  it("requests nothing at all below the minimum query length", async () => {
    await openWith(["patient:read"], "n");

    // Long enough for the debounce to have fired had it been going to.
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(requested).toEqual([]);
  });

  it("offers only the commands the caller holds the permission for", async () => {
    permissions.current = ["patient:create"];
    const { CommandPalette } = await import("./command-palette");
    render(<CommandPalette open onClose={vi.fn()} />);

    expect(screen.getByText("Register a patient")).toBeTruthy();
    expect(screen.queryByText("Open the billing ledger")).toBeNull();
    expect(screen.queryByText("Open the laboratory worklist")).toBeNull();
  });

  it("is a focus-trapped dialog with the field focused", async () => {
    permissions.current = [];
    const { CommandPalette } = await import("./command-palette");
    render(<CommandPalette open onClose={vi.fn()} />);

    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement).toBe(screen.getByRole("textbox"));
  });

  it("closes on Escape", async () => {
    permissions.current = [];
    const onClose = vi.fn();
    const { CommandPalette } = await import("./command-palette");

    const user = userEvent.setup();
    render(<CommandPalette open onClose={onClose} />);

    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });
});

/**
 * The navigation a role actually sees.
 *
 * The seven sets below are `DEFAULT_ROLES` from the server's
 * `permission-catalogue.ts`, which is what a new laboratory starts with.
 * They are **tenant-editable** — a laboratory may grant any role anything —
 * so these are a regression guard on the *rail's* behaviour for the shipped
 * defaults, never an assertion about what a role must hold.
 *
 * It exists because the rail's gates are the kind of thing that regresses
 * silently: widening one shows a referring doctor the laboratory's internal
 * queue, and narrowing one hides a technologist's own work
 * (docs/UI_IMPLEMENTATION_PLAN.md §S.3 S-6, §S.10).
 */
const DEFAULT_ROLES = {
  branchManager: [
    "branch:read",
    "user:read",
    "masterdata:read",
    "doctor:read",
    "patient:read",
    "visit:read",
    "order:read",
    "order:update",
    "order:cancel",
    "sample:read",
    "result:read",
    "report:read",
    "report:deliver",
    "billing:read",
    "payment:read",
    "dashboard:read",
  ],
  receptionist: [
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
  ],
  sampleCollector: [
    "patient:read",
    "visit:read",
    "order:read",
    "sample:read",
    "sample:collect",
    "sample:reject",
  ],
  technician: [
    "masterdata:read",
    "patient:read",
    "order:read",
    "sample:read",
    "sample:receive",
    "sample:reject",
    "result:read",
    "result:enter",
    "result:submit",
  ],
  verifier: [
    "masterdata:read",
    "patient:read",
    "order:read",
    "sample:read",
    "result:read",
    "result:verify",
    "report:read",
    "report:generate",
    "report:release",
    "report:deliver",
  ],
  accountant: [
    "patient:read",
    "order:read",
    "billing:read",
    "billing:create",
    "payment:read",
    "payment:create",
    "payment:refund",
    "dashboard:read",
  ],
  doctor: ["patient:read", "order:read", "result:read", "report:read"],
} as const;

/** The operations entries a caller holding exactly these codes would see. */
function operationsFor(codes: readonly string[]): string[] {
  const can = (permission: string) => codes.includes(permission);
  return OPERATIONS.filter((item) => isVisible(item, can)).map((item) => item.label);
}

describe("isVisible", () => {
  const entry = { href: "/x", label: "X", permission: "a:read", icon: () => null } as never;

  it("requires the entry's own permission", () => {
    expect(isVisible(entry, (p) => p === "a:read")).toBe(true);
    expect(isVisible(entry, () => false)).toBe(false);
  });

  it("requires the permission AND one of anyOf, when anyOf is present", () => {
    const gated = { ...(entry as object), anyOf: ["b:do", "c:do"] } as never;

    // Holds the base code but none of the alternatives.
    expect(isVisible(gated, (p) => p === "a:read")).toBe(false);
    // Holds the base code and one alternative.
    expect(isVisible(gated, (p) => p === "a:read" || p === "c:do")).toBe(true);
    // Holds an alternative but not the base code — still hidden.
    expect(isVisible(gated, (p) => p === "c:do")).toBe(false);
  });
});

describe("navigation for the default roles", () => {
  it("shows a receptionist the front-desk entries and no laboratory queue", () => {
    // `Registration` arrived with UI-13 and is gated on `patient:create`
    // **and** `visit:create` — the two acts the workspace performs. It is
    // first because that is where the front desk's day starts.
    expect(operationsFor(DEFAULT_ROLES.receptionist)).toEqual([
      "Registration",
      "Patients",
      "Visits",
      "Orders",
      "Reports",
      "Deliveries",
      "Billing",
    ]);
  });

  it("shows no registration workspace to a role that cannot open a visit", () => {
    // Every other default role lacks `patient:create`, `visit:create` or
    // both, and a workspace that stopped at step ② would be worse than the
    // patient list they already have.
    for (const role of [
      DEFAULT_ROLES.technician,
      DEFAULT_ROLES.verifier,
      DEFAULT_ROLES.sampleCollector,
      DEFAULT_ROLES.branchManager,
      DEFAULT_ROLES.accountant,
      DEFAULT_ROLES.doctor,
    ]) {
      expect(operationsFor(role)).not.toContain("Registration");
    }
  });

  it("shows a sample collector only collection and its context", () => {
    expect(operationsFor(DEFAULT_ROLES.sampleCollector)).toEqual([
      "Patients",
      "Visits",
      "Orders",
      "Collection",
    ]);
  });

  it("shows a technician the reception desk and the laboratory queue", () => {
    // `Specimen reception` arrived with UI-17 and is gated on
    // `sample:receive` — which the Technician role holds and the Verifier,
    // Collector and Branch Manager roles do not.
    expect(operationsFor(DEFAULT_ROLES.technician)).toEqual([
      "Patients",
      "Orders",
      "Collection",
      "Specimen reception",
      "Laboratory",
    ]);
  });

  it("shows no reception desk to roles that cannot receive", () => {
    for (const role of [
      DEFAULT_ROLES.verifier,
      DEFAULT_ROLES.sampleCollector,
      DEFAULT_ROLES.branchManager,
      DEFAULT_ROLES.receptionist,
    ]) {
      expect(operationsFor(role)).not.toContain("Specimen reception");
    }
  });

  it("shows a verifier the queue and both report surfaces", () => {
    expect(operationsFor(DEFAULT_ROLES.verifier)).toEqual([
      "Patients",
      "Orders",
      "Collection",
      "Laboratory",
      "Reports",
      "Deliveries",
    ]);
  });

  it("shows a branch manager everything they oversee, laboratory included", () => {
    // `result:read` plus `dashboard:read` — "you oversee the branch".
    expect(operationsFor(DEFAULT_ROLES.branchManager)).toContain("Laboratory");
  });

  it("shows an accountant no laboratory queue despite dashboard:read", () => {
    // Excluded by the base `result:read`, not by `anyOf`.
    expect(operationsFor(DEFAULT_ROLES.accountant)).toEqual([
      "Dashboard",
      "Patients",
      "Orders",
      "Billing",
    ]);
  });

  it("shows a referring doctor neither the worklist nor the delivery queue", () => {
    expect(operationsFor(DEFAULT_ROLES.doctor)).toEqual(["Patients", "Orders", "Reports"]);
  });

  it("never offers an entry for a route that does not exist", () => {
    // §84: a navigation entry is never added for a module that is not
    // built. `Specimen reception` joined the rail with UI-17 and
    // `Registration` with UI-13, each when its route was built. Inventory
    // and audit have no module at all — `audit:read` has no controller
    // behind it — so neither may appear until one exists.
    const labels = NAV_GROUPS.flatMap((group) => group.items.map((item) => item.label));
    expect(labels).toContain("Specimen reception");
    expect(labels).toContain("Registration");
    expect(labels).not.toContain("Inventory");
    expect(labels).not.toContain("Audit");
  });

  it("labels the configuration group for the people who open it", () => {
    const group = NAV_GROUPS.find((candidate) => candidate.id === "master-data");
    expect(group?.label).toBe("Laboratory settings");
    // The id is the `localStorage` key for the collapse preference and must
    // not change with the label.
    expect(group?.id).toBe("master-data");
  });
});

/**
 * Where the rail's counts come from, and who gets one.
 *
 * The rule under test is the one that was broken: a figure comes from a
 * source the caller may actually read, is never requested without its
 * permission, and is **absent rather than zero** when it cannot be known
 * (docs/PHASES.md §25, docs/UI_IMPLEMENTATION_PLAN.md §S.3 S-3).
 */
describe("useNavBadges", () => {
  async function badgesFor(
    grants: { dashboard: boolean; results: boolean; reports: boolean },
    seed: Record<string, { data: unknown; meta?: { total?: number } }> = {},
    /** False where the point of the case is that nothing is requested. */
    expectRequests = true,
  ) {
    Object.assign(responses, seed);
    const { useNavBadges } = await import("./use-nav-badges");
    const { renderHook } = await import("@testing-library/react");

    const view = renderHook(() => useNavBadges(grants, ALL_BRANCHES));
    if (expectRequests) {
      await waitFor(() => {
        expect(requested.length).toBeGreaterThan(0);
      });
    }
    return view;
  }

  it("reads the dashboard when the caller may, and asks the lists for nothing", async () => {
    const { result } = await badgesFor(
      { dashboard: true, results: true, reports: true },
      {
        "/dashboard": {
          data: { results: { awaitingVerification: 7 }, reports: { awaitingRelease: 2 } },
        },
      },
    );

    await waitFor(() => {
      expect(result.current.worklist).toBe(7);
    });
    expect(result.current.reports).toBe(2);

    // One request, not three.
    expect(requested.some((path) => path.includes("/dashboard"))).toBe(true);
    expect(requested.some((path) => path.includes("/worklist"))).toBe(false);
    expect(requested.some((path) => path.includes("/reports"))).toBe(false);
  });

  it("falls back to the lists a technician can read, and asks the dashboard for nothing", async () => {
    // The default Technician role: `result:read`, no `dashboard:read`, no
    // `report:read`. This is the case that produced no badge at all.
    const { result } = await badgesFor(
      { dashboard: false, results: true, reports: false },
      { "/worklist": { data: [], meta: { total: 12 } } },
    );

    await waitFor(() => {
      expect(result.current.worklist).toBe(12);
    });

    expect(requested.some((path) => path.includes("/dashboard"))).toBe(false);
    // The queue it asks for is the one the figure names.
    expect(
      requested.some(
        (path) => path.includes("/worklist") && path.includes("stage=AWAITING_VERIFICATION"),
      ),
    ).toBe(true);
    // Not requested and then hidden — not requested at all.
    expect(requested.some((path) => path.includes("/reports"))).toBe(false);
    // Absent, never zero.
    expect(result.current.reports).toBeUndefined();
  });

  it("asks for both lists for a verifier, who holds neither dashboard grant", async () => {
    const { result } = await badgesFor(
      { dashboard: false, results: true, reports: true },
      {
        "/worklist": { data: [], meta: { total: 4 } },
        "/reports": { data: [], meta: { total: 1 } },
      },
    );

    await waitFor(() => {
      expect(result.current.worklist).toBe(4);
    });
    expect(result.current.reports).toBe(1);
    expect(
      requested.some(
        (path) => path.includes("/reports") && path.includes("status=AWAITING_RELEASE"),
      ),
    ).toBe(true);
  });

  it("carries no figure a caller holds no permission for", async () => {
    // A sample collector: no dashboard, no results, no reports.
    const { result } = await badgesFor(
      { dashboard: false, results: false, reports: false },
      {},
      false,
    );

    // Nothing to request, so nothing is. Long enough that a request would
    // have been recorded had one been going to be made.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(requested).toEqual([]);
    expect(result.current.worklist).toBeUndefined();
    expect(result.current.reports).toBeUndefined();
  });

  it("leaves a figure absent when the dashboard omitted its section", async () => {
    // The payload omits `reports` entirely, which means "not permitted".
    const { result } = await badgesFor(
      { dashboard: true, results: true, reports: false },
      { "/dashboard": { data: { results: { awaitingVerification: 3 } } } },
    );

    await waitFor(() => {
      expect(result.current.worklist).toBe(3);
    });
    expect(result.current.reports).toBeUndefined();
  });

  it("asks only for a total, never for a page of rows", async () => {
    await badgesFor(
      { dashboard: false, results: true, reports: false },
      { "/worklist": { data: [], meta: { total: 9 } } },
    );

    expect(requested.some((path) => path.includes("pageSize=1"))).toBe(true);
  });
});
