// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ApiError } from "@/lib/api-client";
import { attemptSummary } from "./delivery-types";
import type { Delivery } from "./delivery-types";
import { MenuLink } from "@/components/ui/menu";
import { ReportActions } from "./report-actions";
import { renderFailure, reportCoverage, versionState } from "./types";
import type { Report, ReportVersion } from "./types";
import type { OrderItem } from "@/features/orders/types";

/**
 * The properties of the report screens that would regress silently.
 *
 * Three of them are the phase's own risks (§UI-9): a released version must
 * read as sealed and never be re-rendered, `AMENDED` must read as the
 * strongest state, and a 503 must not be presented as a failed request. The
 * fourth is the pathology addendum A-5 — a partial report that says nothing
 * about the tests it omits is the one place a quiet interface becomes a
 * clinical problem.
 */

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), dismiss: vi.fn() };
vi.mock("@/lib/use-toast", () => ({ useToast: () => toast }));

const post = vi.fn();
const response = { current: {} as unknown, fail: null as unknown };

/**
 * The whole client is replaced rather than spread over the real one:
 * importing it for real pulls in `config/env`, which refuses to load
 * without `NEXT_PUBLIC_API_URL` — deliberately, since a browser bundle with
 * no API URL is a broken build rather than a default.
 *
 * `ApiError` is therefore this class in both the test and the code under
 * test, so `instanceof` still means what it means in production.
 */
vi.mock("@/lib/api-client", () => {
  class MockApiError extends Error {
    constructor(
      readonly status: number,
      readonly body: { code: string; message: string; requestId: string },
    ) {
      super(body.message);
      this.name = "ApiError";
    }
  }

  return {
    ApiError: MockApiError,
    apiData: (path: string, options?: unknown) => {
      post(path, options);
      return response.fail === null
        ? Promise.resolve(response.current)
        : Promise.reject(response.fail);
    },
    apiBlob: () => Promise.resolve(new Blob()),
    apiRequest: () => Promise.resolve({ data: [] }),
  };
});

const permissions = { current: ["report:read", "report:release", "report:generate"] };
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (permission: string) => permissions.current.includes(permission) }),
}));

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
  post.mockReset();
  toast.success.mockReset();
  response.current = {};
  response.fail = null;
  permissions.current = ["report:read", "report:release", "report:generate"];
});

// ------------------------------------------------------------------ fixtures

function report(overrides: Partial<Report> = {}): Report {
  return {
    id: "rep1",
    reportNumber: "REP-2026-00042",
    branchId: "b1",
    patientId: "p1",
    orderId: "o1",
    status: "GENERATED",
    currentVersionId: "v1",
    currentVersionNumber: 1,
    releasedAt: null,
    createdAt: "2026-11-01T09:00:00.000Z",
    updatedAt: "2026-11-01T09:00:00.000Z",
    ...overrides,
  };
}

function version(overrides: Partial<ReportVersion> = {}): ReportVersion {
  return {
    id: "v1",
    reportId: "rep1",
    versionNumber: 1,
    generatedAt: "2026-11-01T09:00:00.000Z",
    releasedAt: null,
    createdBy: "u1",
    releaseReason: null,
    ...overrides,
  };
}

function item(overrides: Partial<OrderItem> = {}): OrderItem {
  return {
    id: "oi1",
    testId: "t1",
    packageId: null,
    unitPrice: "100.00",
    discountAmount: "0.00",
    netAmount: "100.00",
    status: "COMPLETED",
    test: { id: "t1", name: "Haemoglobin", code: "HB" },
    package: null,
    ...overrides,
  } as OrderItem;
}

// --------------------------------------------------------------- versionState

describe("versionState", () => {
  it("seals the released version the patient holds", () => {
    const released = report({ status: "RELEASED", currentVersionId: "v1" });
    expect(versionState(released, version({ releasedAt: "2026-11-02T09:00:00.000Z" }))).toBe(
      "SEALED",
    );
  });

  it("keeps an earlier released version as superseded, not as current", () => {
    // v1 released, then amended and re-released as v2. The patient may
    // still be holding v1, so it is neither sealed-current nor an error.
    const amendedAndReleased = report({ status: "RELEASED", currentVersionId: "v2" });

    expect(
      versionState(
        amendedAndReleased,
        version({ id: "v1", releasedAt: "2026-11-02T09:00:00.000Z" }),
      ),
    ).toBe("SUPERSEDED");
    expect(
      versionState(
        amendedAndReleased,
        version({ id: "v2", versionNumber: 2, releasedAt: "2026-11-05T09:00:00.000Z" }),
      ),
    ).toBe("SEALED");
  });

  it("marks an unreleased correction as the urgent state", () => {
    const amended = report({ status: "AMENDED", currentVersionId: "v2", currentVersionNumber: 2 });
    expect(versionState(amended, version({ id: "v2", versionNumber: 2 }))).toBe("SUPERSEDING");

    // The first version of a report nobody has released yet is not urgent.
    expect(versionState(report(), version())).toBe("AWAITING_RELEASE");
  });
});

// ------------------------------------------------------------ reportCoverage

describe("reportCoverage", () => {
  it("counts reported lines from the order's own statuses", () => {
    const coverage = reportCoverage([
      item({ id: "a", status: "COMPLETED" }),
      item({
        id: "b",
        status: "IN_PROGRESS",
        test: { id: "t2", name: "Urine culture", code: "UC" },
      }),
      item({ id: "c", status: "PENDING", test: { id: "t3", name: "Biopsy", code: "BX" } }),
    ]);

    expect(coverage).toEqual({
      reported: 1,
      total: 3,
      outstanding: ["Urine culture", "Biopsy"],
    });
  });

  it("leaves out cancelled lines and package charges", () => {
    const coverage = reportCoverage([
      item({ id: "a", status: "COMPLETED" }),
      // Cancelled is not work, so it is in neither half of the count.
      item({ id: "b", status: "CANCELLED", test: { id: "t2", name: "Withdrawn", code: "W" } }),
      // A package line carries a charge, not a finding.
      item({
        id: "c",
        status: "PENDING",
        testId: null,
        test: null,
        packageId: "pk1",
        package: { id: "pk1", name: "Health check", code: "HC" },
      }),
    ]);

    expect(coverage).toEqual({ reported: 1, total: 1, outstanding: [] });
  });
});

// ------------------------------------------------------------- renderFailure

describe("renderFailure", () => {
  it("reads a 503 as a missing renderer rather than a failed request", () => {
    const failure = renderFailure(
      new ApiError(503, {
        code: "SERVICE_UNAVAILABLE",
        message: "Reports cannot be rendered because no Chromium is available.",
        requestId: "r1",
      }),
      "fallback",
    );

    expect(failure.tone).toBe("warning");
    expect(failure.title).toBe("The report renderer is unavailable");
    // The server's own words: they name the fix, and whoever reads them is
    // deploying.
    expect(failure.message).toContain("no Chromium is available");
  });

  it("keeps every other refusal an error, with the server's message", () => {
    const refusal = renderFailure(
      new ApiError(409, {
        code: "CONFLICT",
        message: "A critical value has no clinician recorded as told.",
        requestId: "r1",
      }),
      "fallback",
    );

    expect(refusal.tone).toBe("error");
    expect(refusal.message).toBe("A critical value has no clinician recorded as told.");

    // A network failure is not an ApiError at all.
    expect(renderFailure(new Error("offline"), "fallback").message).toBe("fallback");
  });
});

// ------------------------------------------------------------ attemptSummary

describe("attemptSummary", () => {
  const delivery = (overrides: Partial<Delivery>): Delivery =>
    ({
      id: "d1",
      status: "PENDING",
      attempts: 0,
      channel: "EMAIL",
      ...overrides,
    }) as Delivery;

  it("says what the queue has done and what it will do", () => {
    expect(attemptSummary(delivery({ status: "PENDING", attempts: 0 }))).toContain(
      "Waiting for the queue",
    );
    expect(attemptSummary(delivery({ status: "PENDING", attempts: 2 }))).toContain("doubles");
    expect(attemptSummary(delivery({ status: "FAILED", attempts: 3 }))).toBe(
      "Gave up after 3 attempts.",
    );
    // A delivery stood down by an amendment is not a failure, and says why.
    expect(attemptSummary(delivery({ status: "CANCELLED", attempts: 1 }))).toContain("amended");
    // Nothing to say about a first-time success.
    expect(attemptSummary(delivery({ status: "SENT", attempts: 1 }))).toBeNull();
  });
});

// -------------------------------------------------------------- ReportActions

describe("ReportActions", () => {
  it("confirms release in a modal that names it as the authorisation", async () => {
    const user = userEvent.setup();
    render(<ReportActions report={report()} onChanged={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Release report" }));

    const dialog = screen.getByRole("dialog", { name: "Release report?" });
    // §44's wording, unchanged from when this was a drawer.
    expect(dialog.textContent).toContain(
      "This will make REP-2026-00042 available to the patient. The released version cannot be edited.",
    );
    // §R.2 A-8: releasing *is* the authorisation — there is no second step.
    expect(dialog.textContent).toContain(
      "Releasing is the authorisation: there is no separate approval step after this.",
    );
  });

  it("does not release on a stray Enter", async () => {
    const user = userEvent.setup();
    render(<ReportActions report={report()} onChanged={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Release report" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));

    await user.keyboard("{Enter}");
    expect(post).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("releases once, and only says so after the server has", async () => {
    const user = userEvent.setup();
    response.current = { report: report({ status: "RELEASED" }), versions: [] };
    render(<ReportActions report={report()} onChanged={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Release report" }));
    const dialog = screen.getByRole("dialog", { name: "Release report?" });
    await user.click(within(dialog).getByRole("button", { name: "Release report" }));

    expect(post).toHaveBeenCalledWith("/api/v1/reports/rep1/release", {
      method: "POST",
      body: {},
    });
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith("Report released", "REP-2026-00042");
    });
  });

  it("requires a reason before amending, and shows a 503 as a renderer problem", async () => {
    const user = userEvent.setup();
    render(
      <ReportActions
        report={report({ status: "RELEASED", releasedAt: "2026-11-02T09:00:00.000Z" })}
        onChanged={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Amend report" }));
    const dialog = screen.getByRole("alertdialog", { name: "Amend report?" });
    const confirm = within(dialog).getByRole("button", { name: "Amend report" });
    expect(confirm.hasAttribute("disabled")).toBe(true);

    response.fail = new ApiError(503, {
      code: "SERVICE_UNAVAILABLE",
      message: "Reports cannot be rendered because no Chromium is available.",
      requestId: "r1",
    });

    await user.type(within(dialog).getByLabelText(/Reason/), "Wrong reference range printed");
    await user.click(within(dialog).getByRole("button", { name: "Amend report" }));

    // The dialog stays open on a refusal, and nothing claims the amendment
    // happened.
    await waitFor(() => {
      expect(screen.getByRole("alertdialog").textContent).toContain("no Chromium is available");
    });
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("puts amending in a menu with what else is seldom wanted, where the screen has such", async () => {
    const user = userEvent.setup();
    const released = report({ status: "RELEASED", releasedAt: "2026-11-02T09:00:00.000Z" });
    const { rerender } = render(
      <ReportActions
        report={released}
        onChanged={vi.fn()}
        more={<MenuLink href="/results/oi1">View results</MenuLink>}
      />,
    );
    expect(screen.queryByRole("button", { name: "Amend report" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "More actions" }));
    expect(screen.getAllByRole("menuitem").map((one) => one.textContent)).toEqual([
      "View results",
      "Amend report",
    ]);
    await user.click(screen.getByRole("menuitem", { name: "Amend report" }));
    expect(screen.getByRole("alertdialog", { name: "Amend report?" })).toBeDefined();

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    // Nothing to amend before it is released.
    rerender(
      <ReportActions
        report={report()}
        onChanged={vi.fn()}
        more={<MenuLink href="/results/oi1">View results</MenuLink>}
      />,
    );
    await user.click(screen.getByRole("button", { name: "More actions" }));
    expect(screen.getAllByRole("menuitem")).toHaveLength(1);
  });

  it("offers no release to somebody who cannot release", () => {
    permissions.current = ["report:read"];
    render(<ReportActions report={report()} onChanged={vi.fn()} />);

    expect(screen.queryByRole("button", { name: "Release report" })).toBeNull();
  });
});
