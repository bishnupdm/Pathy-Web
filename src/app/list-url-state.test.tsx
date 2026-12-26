// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * The nine list screens, restored from their URLs — PRA-015.
 *
 * The hook tests next door pin the mechanism. This pins the wiring: that
 * each screen actually hands its filters to the shared hook, so a link
 * reproduces the view and the request the server sees matches the URL the
 * reader is looking at.
 *
 * Asserted through the **request**, not through rendered controls. A chip
 * that says "Paid" while the query says `OUTSTANDING` is the failure this
 * issue is about, and only the request can tell the two apart.
 *
 * Deep links covered here are the real ones: the dashboard's tiles and the
 * queue band's pills, taken from their own definitions rather than retyped.
 */

const requests: string[] = [];

vi.mock("@/lib/api-client", () => {
  class ApiError extends Error {}
  return {
    ApiError,
    apiRequest: (path: string, options?: { query?: Record<string, unknown> }) => {
      // The figures beside a list, which are not the list's own request.
      if (path.endsWith("/summary")) {
        return Promise.resolve({ data: { total: 0, counts: {} } });
      }
      const query = Object.entries(options?.query ?? {})
        .filter(([, value]) => value !== undefined && value !== "")
        .map(([key, value]) => `${key}=${String(value)}`)
        .join("&");
      requests.push(query === "" ? path : `${path}?${query}`);
      return Promise.resolve({ data: [], meta: { page: 1, pageSize: 25, total: 0 } });
    },
    apiData: () => Promise.resolve([]),
    apiBlob: () => Promise.resolve(new Blob()),
  };
});

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: () => true, user: { email: "a@lab.test" } }),
}));

vi.mock("@/lib/branch-context", () => ({
  useBranch: () => ({ branchId: "", branches: [], selected: null, canChoose: false }),
  branchFilter: () => undefined,
  ALL_BRANCHES: "",
}));

vi.mock("@/lib/use-toast", () => ({
  useToast: () => ({ show: () => "", success: () => "", error: () => "", dismiss: () => {} }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

beforeEach(() => {
  requests.length = 0;
});

afterEach(cleanup);

/** The request this screen made against its own resource. */
function asked(resource: string): string {
  return requests.filter((call) => call.includes(`/api/v1/${resource}`)).at(-1) ?? "";
}

/** Opens a screen at a URL, as a shared link or a Back press would. */
async function open(path: string, query: string, load: () => Promise<{ default: React.FC }>) {
  window.history.replaceState(null, "", query === "" ? path : `${path}?${query}`);
  const { default: Screen } = await load();
  await act(async () => {
    render(<Screen />);
  });
}

describe("every list screen restores its view from the URL", () => {
  it("/patients — page, search and date of birth", async () => {
    await open(
      "/patients",
      "page=2&search=ram&dateOfBirth=1972-03-14",
      () => import("@/app/(app)/patients/page"),
    );

    await waitFor(() => expect(asked("patients")).toContain("page=2"));
    expect(asked("patients")).toContain("search=ram");
    expect(asked("patients")).toContain("dateOfBirth=1972-03-14");
  });

  it("/visits — status and an explicit date range beat the today default", async () => {
    await open(
      "/visits",
      "status=COMPLETED&from=2026-01-01&to=2026-01-31&page=2",
      () => import("@/app/(app)/visits/page"),
    );

    await waitFor(() => expect(asked("visits")).toContain("status=COMPLETED"));
    expect(asked("visits")).toContain("from=2026-01-01");
    expect(asked("visits")).toContain("to=2026-01-31");
    expect(asked("visits")).toContain("page=2");
  });

  it("/orders — status, priority and dates", async () => {
    await open(
      "/orders",
      "status=COMPLETED&priority=STAT&from=2026-01-01&to=2026-01-31",
      () => import("@/app/(app)/orders/page"),
    );

    await waitFor(() => expect(asked("orders")).toContain("status=COMPLETED"));
    expect(asked("orders")).toContain("priority=STAT");
    expect(asked("orders")).toContain("from=2026-01-01");
  });

  it("?tab=collection — status, dates, and the order context it does not own", async () => {
    await open(
      "/operations",
      "tab=collection&status=RECEIVED&from=2026-02-01&to=2026-02-28&orderId=o-1&page=3",
      () => import("@/app/(app)/operations/page"),
    );

    await waitFor(() => expect(asked("samples")).toContain("status=RECEIVED"));
    expect(asked("samples")).toContain("orderId=o-1");
    expect(asked("samples")).toContain("from=2026-02-01");
    expect(asked("samples")).toContain("page=3");
  });

  it("/reception — the page a clerk was on", async () => {
    await open("/reception", "page=4", () => import("@/app/(app)/reception/page"));

    await waitFor(() => expect(asked("samples")).toContain("page=4"));
    // Its own queue is fixed; only the page is list state here.
    expect(asked("samples")).toContain("status=COLLECTED");
  });

  it("?tab=laboratory — stage, department and turnaround", async () => {
    await open(
      "/operations",
      "tab=laboratory&stage=AWAITING_VERIFICATION&departmentId=d-1&breached=true&page=2",
      () => import("@/app/(app)/operations/page"),
    );

    await waitFor(() => expect(asked("worklist")).toContain("stage=AWAITING_VERIFICATION"));
    expect(asked("worklist")).toContain("departmentId=d-1");
    expect(asked("worklist")).toContain("breached=true");
    expect(asked("worklist")).toContain("page=2");
  });

  it("?tab=reports — status and page", async () => {
    await open(
      "/operations",
      "tab=reports&status=RELEASED&page=2&search=rpt",
      () => import("@/app/(app)/operations/page"),
    );

    await waitFor(() => expect(asked("reports")).toContain("status=RELEASED"));
    expect(asked("reports")).toContain("page=2");
    expect(asked("reports")).toContain("search=rpt");
  });

  it("?tab=deliveries — status and channel", async () => {
    await open(
      "/operations",
      "tab=deliveries&status=SENT&channel=EMAIL&page=2",
      () => import("@/app/(app)/operations/page"),
    );

    await waitFor(() => expect(asked("deliveries")).toContain("status=SENT"));
    expect(asked("deliveries")).toContain("channel=EMAIL");
    expect(asked("deliveries")).toContain("page=2");
  });

  it("/billing?status=PAID — the link this issue names, silently ignored before", async () => {
    await open("/billing", "status=PAID", () => import("@/app/(app)/billing/page"));

    await waitFor(() => expect(asked("invoices")).toContain("status=PAID"));
    // Not the screen's own default, which is what it used to fall back to.
    expect(asked("invoices")).not.toContain("status=OUTSTANDING");
  });

  it("/billing — dates and page as well", async () => {
    await open(
      "/billing",
      "status=ALL&from=2026-01-01&to=2026-03-31&page=5&search=inv",
      () => import("@/app/(app)/billing/page"),
    );

    await waitFor(() => expect(asked("invoices")).toContain("status=ALL"));
    expect(asked("invoices")).toContain("from=2026-01-01");
    expect(asked("invoices")).toContain("page=5");
    expect(asked("invoices")).toContain("search=inv");
  });
});

describe("a pending search when the reader presses Back", () => {
  /**
   * The screens, not the hook: a real search box, a real filter, and jsdom's
   * own history, so the gesture is a genuine popstate and nothing re-renders
   * the screen but the screen itself.
   *
   * Typing is debounced by 250 ms. Back inside that window used to leave the
   * timer running, and a Back that changes a filter or the page changes
   * neither of the values the debounce watches — so the term committed
   * afterwards, on top of the destination, as an entry nobody made. The
   * request then described a view the URL had left.
   */

  /** A screen opened with somewhere to go Back to. */
  async function openOver(path: string, query: string, load: () => Promise<{ default: React.FC }>) {
    window.history.replaceState(null, "", path);
    window.history.pushState(null, "", `${path}?${query}`);
    const { default: Screen } = await load();
    await act(async () => {
      render(<Screen />);
    });
  }

  /** Back, awaited on the event jsdom queues rather than on a tick. */
  async function back() {
    await act(async () => {
      const travelled = new Promise<void>((resolve) => {
        window.addEventListener("popstate", () => resolve(), { once: true });
      });
      window.history.back();
      await Promise.race([travelled, new Promise((resolve) => setTimeout(resolve, 50))]);
      // Past the 250 ms the search would have committed at.
      await new Promise((resolve) => setTimeout(resolve, 320));
    });
  }

  const type = (label: string, value: string) => {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  };

  it("/patients — Back over a filter does not land the term on the destination", async () => {
    await openOver(
      "/patients",
      "dateOfBirth=1972-03-14",
      () => import("@/app/(app)/patients/page"),
    );
    await waitFor(() => expect(asked("patients")).toContain("dateOfBirth=1972-03-14"));

    const push = vi.spyOn(window.history, "pushState");
    type("Search patients", "ram");
    await back();

    // The destination Back chose, unchanged, and no entry on top of it.
    expect(window.location.pathname + window.location.search).toBe("/patients");
    expect(push).not.toHaveBeenCalled();
    expect((screen.getByLabelText("Search patients") as HTMLInputElement).value).toBe("");
    await waitFor(() => expect(asked("patients")).toBe("/api/v1/patients?page=1&pageSize=25"));
  });

  it("/billing?status=PAID — the same gesture on the link this issue names", async () => {
    await openOver("/billing", "status=PAID", () => import("@/app/(app)/billing/page"));
    await waitFor(() => expect(asked("invoices")).toContain("status=PAID"));

    const push = vi.spyOn(window.history, "pushState");
    type("Search bills", "inv");
    await back();

    expect(window.location.pathname + window.location.search).toBe("/billing");
    expect(push).not.toHaveBeenCalled();
    expect((screen.getByLabelText("Search bills") as HTMLInputElement).value).toBe("");
    // The screen's own default is back, and it is asking for it.
    await waitFor(() => expect(asked("invoices")).toContain("status=OUTSTANDING"));
    expect(asked("invoices")).not.toContain("search=inv");
  });
});

describe("the links the application itself emits", () => {
  it("every dashboard tile lands on the state it names", async () => {
    // Built with the same helper the tiles use, so a changed tab id or a
    // dropped filter fails here rather than in somebody's browser.
    const { tabHref } = await import("@/features/operations/tabs");

    const tiles: [string, string][] = [
      [tabHref("collection", { status: "RECEIVED" }), "samples"],
      [tabHref("laboratory", { stage: "AWAITING_VERIFICATION" }), "worklist"],
      [tabHref("reports", { status: "AWAITING_RELEASE" }), "reports"],
    ];

    for (const [href, resource] of tiles) {
      cleanup();
      requests.length = 0;
      const [path, query = ""] = href.split("?");
      await open(path ?? "", query, () => import("@/app/(app)/operations/page"));

      // Every filter the tile named, not just the first.
      for (const [key, value] of new URLSearchParams(query)) {
        if (key === "tab") continue;
        await waitFor(() => expect(asked(resource)).toContain(`${key}=${value}`));
      }
    }
  });

  it("every queue-band view lands on the state it names", async () => {
    const { QUEUE_VIEWS, viewHref } = await import("@/features/worklists/definitions");

    // Keyed on the tab that owns the data, which is what a view names since
    // the merge (§S.4.5). The `reports` tab's generation view asks a
    // different endpoint; the band's own suite covers it.
    const resources: Partial<Record<string, string>> = {
      collection: "samples",
      laboratory: "worklist",
      deliveries: "deliveries",
    };

    for (const view of QUEUE_VIEWS) {
      const resource = resources[view.tab];
      if (resource === undefined) continue;

      cleanup();
      requests.length = 0;

      // The href the pill actually emits, parsed rather than rebuilt — so a
      // view that stops carrying its tab fails here.
      const [path, query = ""] = viewHref(view).split("?");
      expect(path).toBe("/operations");

      await open(path ?? "", query, () => import("@/app/(app)/operations/page"));
      for (const [key, value] of Object.entries(view.query)) {
        await waitFor(() => expect(asked(resource)).toContain(`${key}=${value}`));
      }
    }
  });
});
