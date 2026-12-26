// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { NAV_GROUPS } from "@/components/shell/nav-items";
import { OPERATIONS_TABS } from "@/features/operations/tabs";
import type { OperationsTabId } from "@/features/operations/tabs";
import { QUEUE_VIEWS, currentView, viewHref, visibleViews } from "./definitions";

/**
 * The operational queue views — docs/UI_IMPLEMENTATION_PLAN.md §S.6.4,
 * Phase UI-15 acceptance.
 *
 * Five properties, and the last two are the ones that would regress
 * silently:
 *
 * 1. Every view is a URL on a screen that already serves it.
 * 2. The strip marks the queue a person is standing in, and marks nothing
 *    when the screen is on its own wider default.
 * 3. A filter choice reaches the URL, so a queue is a place to come back to.
 * 4. **No view is offered to somebody the rail does not offer the screen
 *    to** — in particular a referring doctor, who holds `result:read` and
 *    must not be handed the bench's queue (§S.3 S-6).
 * 5. **Nothing names a queue the server cannot answer.** No specimen
 *    processing, no technical validation — not as a pill, not as an empty
 *    state (acceptance 6).
 */

const ROLES = {
  collector: ["patient:read", "visit:read", "order:read", "sample:read", "sample:collect"],
  technician: [
    "patient:read",
    "order:read",
    "sample:read",
    "sample:receive",
    "result:read",
    "result:enter",
    "result:submit",
  ],
  verifier: [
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
  receptionist: [
    "patient:create",
    "patient:read",
    "visit:create",
    "order:create",
    "order:read",
    "billing:read",
    "payment:create",
    "report:read",
    "report:deliver",
  ],
  doctor: ["patient:read", "order:read", "result:read", "report:read"],
  accountant: ["patient:read", "order:read", "billing:read", "payment:create", "dashboard:read"],
} as const;

const canFrom = (permissions: readonly string[]) => (permission: string) =>
  permissions.includes(permission);

const ids = (permissions: readonly string[]) =>
  visibleViews(canFrom(permissions)).map((view) => view.id);

// ------------------------------------------------------------- the mocks

const permissions = { current: [] as readonly string[] };
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: { userId: "u1", email: "t@example.test", activeTenant: { tenantCode: "LAB" } },
    loading: false,
    can: (permission: string) => permissions.current.includes(permission),
  }),
}));

const routeState = { pathname: "/samples", params: new URLSearchParams() };

/**
 * The route, kept in step with `window.location`.
 *
 * `useUrlFilters` reads the live query string when it writes — that is what
 * lets a debounced search merge into a filter chosen since it was scheduled
 * (PRA-015). So a harness that only moved a mocked `useSearchParams` would
 * leave the hook looking at a different URL from the one the test set up.
 */
const route = {
  get pathname() {
    return routeState.pathname;
  },
  set pathname(value: string) {
    routeState.pathname = value;
    window.history.replaceState(null, "", value + window.location.search);
  },
  get params() {
    return routeState.params;
  },
  set params(value: URLSearchParams) {
    routeState.params = value;
    const query = value.toString();
    const path = routeState.pathname;
    window.history.replaceState(null, "", query === "" ? path : path + "?" + query);
  },
};
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => route.pathname,
  useSearchParams: () => route.params,
}));

vi.mock("@/lib/branch-context", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/branch-context")>();
  return { ...actual, useBranch: () => ({ branchId: "" }) };
});

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), dismiss: vi.fn() };
vi.mock("@/lib/use-toast", () => ({ useToast: () => toast }));

/** Every request, as `METHOD path?query`, in order. */
const calls: string[] = [];
const answers: { current: Record<string, unknown> } = { current: {} };

function answerFor(path: string): unknown {
  const keys = Object.keys(answers.current);
  const key =
    keys.find((candidate) => candidate === path) ??
    keys.filter((candidate) => path.startsWith(candidate)).sort((a, b) => b.length - a.length)[0];
  return key === undefined ? null : answers.current[key];
}

function serialise(path: string, options?: { method?: string; query?: Record<string, unknown> }) {
  const query = Object.entries(options?.query ?? {})
    .filter(([, value]) => value !== undefined && value !== "")
    .map(([key, value]) => `${key}=${String(value)}`)
    .join("&");
  calls.push(`${options?.method ?? "GET"} ${path}${query === "" ? "" : `?${query}`}`);
}

vi.mock("@/lib/api-client", () => ({
  apiRequest: (path: string, options?: { method?: string; query?: Record<string, unknown> }) => {
    serialise(path, options);
    const answer = answerFor(path);
    return Promise.resolve(
      answer === null ? { data: [], meta: { total: 0 } } : (answer as { data: unknown }),
    );
  },
  apiData: (path: string, options?: { method?: string; query?: Record<string, unknown> }) => {
    serialise(path, options);
    return Promise.resolve(answerFor(path));
  },
  ApiError: class extends Error {},
}));

afterEach(() => {
  cleanup();
  calls.length = 0;
  answers.current = {};
  permissions.current = [];
  route.pathname = "/samples";
  route.params = new URLSearchParams();
  toast.success.mockReset();
});

// ------------------------------------------------------------ definitions

describe("the queue definitions", () => {
  it("names only queues an existing tab serves", () => {
    const tabs = new Set(OPERATIONS_TABS.map((tab) => tab.id));

    for (const view of QUEUE_VIEWS) {
      expect(tabs.has(view.tab), `${view.id} hangs off ${view.tab}`).toBe(true);
      // Every pill is a URL on the merged screen, carrying its tab and its
      // filters (§S.4.5).
      expect(viewHref(view)).toContain(`/operations?tab=${view.tab}`);
    }
  });

  it("still hangs the merged screen off a rail entry", () => {
    const hrefs = new Set(NAV_GROUPS.flatMap((group) => group.items.map((item) => item.href)));
    expect(hrefs.has("/operations")).toBe(true);
  });

  it("names no queue the server cannot answer", () => {
    // Specimen processing (C-3) and technical validation (B-1) do not exist
    // in the model. Acceptance 6: they appear nowhere, in any state.
    const words = QUEUE_VIEWS.map((view) => `${view.id} ${view.label} ${view.description}`)
      .join(" ")
      .toLowerCase();

    expect(words).not.toContain("processing");
    expect(words).not.toContain("technical");
    expect(words).not.toContain("validation");
  });

  it("gives a collector the two specimen queues and nothing else", () => {
    expect(ids(ROLES.collector)).toEqual(["to-draw", "awaiting-reception"]);
  });

  it("gives a technician the bench's three stages as well", () => {
    expect(ids(ROLES.technician)).toEqual([
      "to-draw",
      "awaiting-reception",
      "entry-not-started",
      "entry-in-progress",
      "awaiting-verification",
    ]);
  });

  it("gives a verifier the report queues, generation included", () => {
    const seen = ids(ROLES.verifier);
    expect(seen).toContain("awaiting-verification");
    expect(seen).toContain("awaiting-generation");
    expect(seen).toContain("awaiting-release");
    expect(seen).toContain("delivery-failed");
  });

  it("does not hand a referring doctor the laboratory's queues", () => {
    // `result:read` describes a doctor too, which is why the `laboratory`
    // tab is gated on it **and** one of result:enter / result:verify /
    // dashboard:read. The strip asks the tab rather than asking again — the
    // merge had to carry this gate across or re-open the leak (§S.3 S-6).
    const seen = ids(ROLES.doctor);
    expect(seen).not.toContain("entry-not-started");
    expect(seen).not.toContain("entry-in-progress");
    expect(seen).not.toContain("awaiting-verification");
    // Reports they may read; generating one they may not.
    expect(seen).toEqual(["awaiting-release"]);
  });

  it("offers generation only to somebody who can generate and read orders", () => {
    expect(ids(["report:read", "report:generate"])).not.toContain("awaiting-generation");
    expect(ids(["report:read", "report:generate", "order:read"])).toContain("awaiting-generation");
  });

  it("offers a receptionist only what their screens carry", () => {
    // No `sample:read` and no `result:read` in the default role: the
    // specimen and bench queues are not theirs. Deliveries follow
    // `report:deliver`, which they do hold.
    expect(ids(ROLES.receptionist)).toEqual([
      "awaiting-release",
      "delivery-queued",
      "delivery-failed",
    ]);
  });

  it("offers an accountant none of them", () => {
    expect(ids(ROLES.accountant)).toEqual([]);
  });

  it("matches the current view by every parameter it names, and no other", () => {
    const at = (tab: OperationsTabId, query = "") =>
      currentView(tab, new URLSearchParams(query))?.id ?? null;

    // Paging through a queue is still that queue.
    expect(at("collection", "status=PENDING&page=3")).toBe("to-draw");
    expect(at("collection", "status=COLLECTED")).toBe("awaiting-reception");
    // Collection opens on OUTSTANDING, which spans both of its queues: the
    // list is wider than either, so neither is marked.
    expect(at("collection")).toBeNull();
    expect(at("collection", "status=RECEIVED")).toBeNull();
    // A stage on the wrong tab is not a queue.
    expect(at("laboratory", "status=PENDING")).toBeNull();
    expect(at("laboratory", "stage=PENDING")).toBe("entry-not-started");
  });

  it("marks a tab that is sitting on one of these queues by default", () => {
    const at = (tab: OperationsTabId, query = "") =>
      currentView(tab, new URLSearchParams(query))?.id ?? null;

    // The reports tab opens on what is waiting to go out, and a filter equal
    // to a tab's default is written by leaving the parameter off — so this
    // state has to mark the queue it is actually showing.
    expect(at("reports")).toBe("awaiting-release");
    expect(at("deliveries")).toBe("delivery-failed");

    // Never two at once, and never one the tab has been moved off.
    expect(at("reports", "view=awaiting-generation")).toBe("awaiting-generation");
    expect(at("reports", "status=RELEASED")).toBeNull();
    expect(at("deliveries", "status=SENT")).toBeNull();
  });
});

// ----------------------------------------------------------------- strip

describe("the queue strip", () => {
  async function renderStrip(tab: OperationsTabId = "collection") {
    const { WorklistSurface } = await import("./worklist-surface");
    return render(<WorklistSurface tab={tab} />);
  }

  it("renders a link per queue, to the queue's own URL", async () => {
    permissions.current = ROLES.collector;
    await renderStrip();

    const strip = screen.getByRole("navigation", { name: "Operational queues" });
    expect(within(strip).getByRole("link", { name: "To draw" })).toHaveProperty(
      "href",
      expect.stringContaining("/operations?tab=collection&status=PENDING") as unknown as string,
    );
  });

  it("carries only the open tab's queues, not all nine", async () => {
    // The whole point of the merge: a pill is a filter on the list below it,
    // never a jump to another screen (§S.4.5). Moving between queues is the
    // tab row's job.
    // A verifier holds all four tabs, so all nine queues are theirs — and
    // they still see only the two that belong to the tab they are standing on.
    permissions.current = ROLES.verifier;
    await renderStrip("deliveries");

    const strip = screen.getByRole("navigation", { name: "Operational queues" });
    expect(within(strip).getByRole("link", { name: "Queued" })).toBeTruthy();
    expect(within(strip).queryByRole("link", { name: "To draw" })).toBeNull();
    expect(within(strip).queryByRole("link", { name: "Awaiting release" })).toBeNull();
  });

  it("marks the queue the screen is showing, for a reader as well", async () => {
    permissions.current = ROLES.collector;
    route.params = new URLSearchParams("tab=collection&status=COLLECTED");
    await renderStrip();

    expect(screen.getByRole("link", { name: "Awaiting reception" })).toHaveProperty(
      "ariaCurrent",
      "page",
    );
    expect(screen.getByRole("link", { name: "To draw" })).toHaveProperty("ariaCurrent", null);
  });

  it("marks nothing while the screen is on its own default", async () => {
    permissions.current = ROLES.collector;
    route.params = new URLSearchParams();
    await renderStrip();

    for (const link of screen.getAllByRole("link")) {
      expect(link).toHaveProperty("ariaCurrent", null);
    }
  });

  it("renders nothing at all rather than an empty strip", async () => {
    permissions.current = ROLES.accountant;
    const { container } = await renderStrip();
    expect(container.firstChild).toBeNull();
  });

  it("renders nothing for a tab whose queues this caller cannot see", async () => {
    // A doctor holds `report:read` and so may stand on the reports tab, but
    // generation is not theirs — one pill left, which is the list already in
    // front of them rather than a choice.
    permissions.current = ROLES.doctor;
    const { container } = await renderStrip("reports");
    expect(container.firstChild).toBeNull();
  });

  it("asks for no counts — a nine-pill strip would be nine requests", async () => {
    permissions.current = ROLES.verifier;
    await renderStrip();
    expect(calls).toHaveLength(0);
  });
});

// ------------------------------------------------------- awaiting generation

describe("awaiting generation", () => {
  const order = (id: string, number: string) => ({
    id,
    orderNumber: number,
    branchId: "b-1",
    patientId: "p-1",
    visitId: "v-1",
    status: "COMPLETED",
    priority: "ROUTINE",
    totalAmount: "100.00",
    discountAmount: "0.00",
    netAmount: "100.00",
    version: 1,
    createdAt: "2026-11-30T08:00:00.000Z",
    patient: {
      id: "p-1",
      patientCode: "P-2026-004821",
      firstName: "Ramesh",
      lastName: "Kulkarni",
    },
  });

  async function renderReports() {
    permissions.current = ROLES.verifier;
    const { ReportsScreen: ReportsPage } = await import("@/features/reports/reports-screen");
    return render(<ReportsPage />);
  }

  it("lists completed orders, and says that is what it is listing", async () => {
    route.params = new URLSearchParams("view=awaiting-generation");
    answers.current["/api/v1/orders"] = {
      data: [order("o-1", "ORD-2026-00982")],
      meta: { total: 1 },
    };
    answers.current["/api/v1/orders/o-1/report"] = null;
    await renderReports();

    await waitFor(() => {
      expect(calls).toContain("GET /api/v1/orders?page=1&pageSize=25&status=COMPLETED");
    });

    // R-7: the view is honest about being an approximation, every time.
    expect(screen.getByText("Every completed case, not only the unreported ones")).toBeTruthy();
    expect(await screen.findByText("ORD-2026-00982")).toBeTruthy();
  });

  it("states each row's report from that row's own request", async () => {
    route.params = new URLSearchParams("view=awaiting-generation");
    answers.current["/api/v1/orders"] = {
      data: [order("o-1", "ORD-2026-00982")],
      meta: { total: 1 },
    };
    // No report yet: null is the server's own answer for that.
    answers.current["/api/v1/orders/o-1/report"] = null;
    await renderReports();

    await waitFor(() => {
      expect(calls).toContain("GET /api/v1/orders/o-1/report");
    });
    expect(await screen.findByRole("button", { name: "Generate report" })).toBeTruthy();
  });

  it("shows the report instead of the action where one exists", async () => {
    route.params = new URLSearchParams("view=awaiting-generation");
    answers.current["/api/v1/orders"] = {
      data: [order("o-2", "ORD-2026-00983")],
      meta: { total: 1 },
    };
    answers.current["/api/v1/orders/o-2/report"] = {
      report: {
        id: "r-1",
        reportNumber: "REP-2026-00031",
        status: "GENERATED",
        currentVersionNumber: 1,
        releasedAt: null,
      },
      versions: [],
    };
    await renderReports();

    expect(await screen.findByText("REP-2026-00031")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Generate report" })).toBeNull();
  });

  it("renders from the URL alone, with the reports list still loaded behind it", async () => {
    // Acceptance 1 for this view: nothing but the query string decides which
    // list renders. The reports list is still fetched — the page owns that
    // hook and hooks cannot be called conditionally — which costs one
    // request and means switching back is instant. Recorded in §S.15 rather
    // than hidden.
    route.params = new URLSearchParams("view=awaiting-generation");
    await renderReports();
    await waitFor(() => {
      expect(calls.some((call) => call.includes("status=COMPLETED"))).toBe(true);
    });
    expect(calls.some((call) => call.startsWith("GET /api/v1/reports"))).toBe(true);
  });

  it("leaves the reports list alone when the view is not asked for", async () => {
    route.params = new URLSearchParams();
    await renderReports();

    await waitFor(() => {
      expect(calls).toContain("GET /api/v1/reports?page=1&pageSize=25&status=AWAITING_RELEASE");
    });
    expect(calls.some((call) => call.includes("status=COMPLETED"))).toBe(false);
    expect(screen.queryByText("Every completed case, not only the unreported ones")).toBeNull();
  });

  it("goes back to the reports list when the view chip is removed", async () => {
    route.params = new URLSearchParams("view=awaiting-generation");
    answers.current["/api/v1/orders"] = { data: [], meta: { total: 0 } };
    await renderReports();

    // A deliberate filter change pushes now, so Back can undo it (PRA-015).
    const pushState = vi.spyOn(window.history, "pushState");
    await userEvent.click(screen.getByRole("button", { name: "Remove the view filter" }));

    // The URL is what changes; the screen follows it.
    expect(pushState).toHaveBeenCalled();
    expect(String(pushState.mock.calls.at(-1)?.[2])).not.toContain("awaiting-generation");
    expect(screen.queryByText("Every completed case, not only the unreported ones")).toBeNull();
  });
});

// ------------------------------------------------- the screens behind them

/**
 * Acceptance 1, per queue: the URL a view names is the request the screen
 * issues, which is what makes the view a place to come back to rather than
 * a filter somebody has to set again.
 *
 * Rendered through the **merged screen** since the four queues became tabs
 * of it (§S.4.5) — that is the wiring a pill now exercises: the tab resolves,
 * the tab's screen reads the same filters off the same URL, and the strip is
 * rendered once by the page rather than four times by the screens.
 */
describe("every view lands on the list it names", () => {
  async function openTab(tab: string, query: string, grants: readonly string[]) {
    permissions.current = grants;
    route.pathname = "/operations";
    route.params = new URLSearchParams(`tab=${tab}&${query}`);

    const { default: OperationsPage } = await import("@/app/(app)/operations/page");
    render(<OperationsPage />);
  }

  it("opens the specimen list on the stage the view asked for", async () => {
    await openTab("collection", "status=PENDING", ROLES.collector);

    await waitFor(() => {
      expect(calls).toContain("GET /api/v1/samples?page=1&pageSize=25&status=PENDING");
    });
    expect(screen.getByRole("navigation", { name: "Operational queues" })).toBeTruthy();
  });

  it("opens the worklist on the stage the view asked for", async () => {
    await openTab("laboratory", "stage=IN_PROGRESS", ROLES.technician);

    await waitFor(() => {
      expect(calls).toContain("GET /api/v1/worklist?page=1&pageSize=25&stage=IN_PROGRESS");
    });
    expect(screen.getByRole("navigation", { name: "Operational queues" })).toBeTruthy();
  });

  it("opens the delivery list on the status the view asked for", async () => {
    await openTab("deliveries", "status=PENDING", ROLES.verifier);

    await waitFor(() => {
      expect(calls).toContain("GET /api/v1/deliveries?page=1&pageSize=25&status=PENDING");
    });
    expect(screen.getByRole("navigation", { name: "Operational queues" })).toBeTruthy();
  });

  it("falls back to a tab this caller holds rather than refusing", async () => {
    // A stale bookmark naming somebody else's queue. §S.4.5: a closed tab is
    // absent, and the screen lands on work rather than on an error.
    await openTab("deliveries", "status=PENDING", ROLES.collector);

    await waitFor(() => {
      expect(calls.some((call) => call.includes("/api/v1/samples"))).toBe(true);
    });
    expect(calls.some((call) => call.includes("/api/v1/deliveries"))).toBe(false);
  });

  it("puts a filter chosen on the screen onto the URL", async () => {
    // So the queue strip's marker stays truthful, and so the narrowed list
    // can be linked and reloaded like any view.
    permissions.current = ROLES.collector;
    route.pathname = "/samples";
    route.params = new URLSearchParams("status=PENDING");

    const { CollectionScreen: SamplesPage } = await import("@/features/samples/collection-screen");
    render(<SamplesPage />);
    await waitFor(() => {
      expect(calls.length).toBeGreaterThan(0);
    });

    // A deliberate filter change pushes now, so Back can undo it (PRA-015).
    const pushState = vi.spyOn(window.history, "pushState");
    await userEvent.click(screen.getByRole("radio", { name: "Drawn" }));

    expect(String(pushState.mock.calls.at(-1)?.[2])).toContain("status=COLLECTED");
    await waitFor(() => {
      expect(calls).toContain("GET /api/v1/samples?page=1&pageSize=25&status=COLLECTED");
    });
    pushState.mockRestore();
  });
});
