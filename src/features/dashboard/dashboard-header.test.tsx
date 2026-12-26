// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";

import type { DashboardSummary } from "./types";

/**
 * The dashboard's own one-line statement of purpose (PRA-029).
 *
 * `PageHeader` has carried a `description` slot all along, and the dashboard
 * passed one — commented out:
 *
 *     // description="What needs attention right now."
 *
 * So the screen built to answer that question never said it was answering
 * it. It was not conditionally hidden and nothing read a flag; the attribute
 * was simply disabled, which is ambiguous intent rather than a decision.
 *
 * Two things are pinned: that the sentence is rendered, and that it sits
 * where `PageHeader` puts a description — under the heading, above the
 * date — so restoring it cannot drift into a banner of its own.
 */

const DESCRIPTION = "What needs attention right now.";

const summary: DashboardSummary = {
  date: "2026-12-12",
  branchIds: ["b-1"],
  orders: { today: 42, active: 9, urgent: [] },
};

vi.mock("@/lib/api-client", () => ({
  ApiError: class extends Error {},
  apiRequest: () => Promise.resolve({ data: summary }),
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    can: (code: string) => code === "dashboard:read",
    user: { email: "a@lab.test" },
  }),
}));

vi.mock("@/lib/branch-context", () => ({
  useBranch: () => ({ branchId: "" }),
  branchFilter: () => undefined,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams(),
}));

// The screen states today's date, so the suite fixes today. Only `Date`:
// `findBy…` still needs real timers to poll.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 12, 9) });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function renderDashboard() {
  const { default: DashboardPage } = await import("@/app/(app)/dashboard/page");

  await act(async () => {
    render(<DashboardPage />);
  });

  await screen.findByRole("heading", { name: "Dashboard", level: 1 });
}

describe("the dashboard header", () => {
  it("says what the screen is for", async () => {
    await renderDashboard();
    expect(screen.getByText(DESCRIPTION)).toBeTruthy();
  });

  it("keeps the sentence visually secondary to the heading", async () => {
    await renderDashboard();

    const heading = screen.getByRole("heading", { name: "Dashboard", level: 1 });
    const description = screen.getByText(DESCRIPTION);

    // `PageHeader`'s own treatment — not a second heading, and not styling
    // this screen invented for itself.
    expect(description.tagName).toBe("P");
    expect(description.className).toContain("text-small");
    expect(description.className).toContain("text-ink-secondary");
    expect(heading.className).toContain("text-page-title");
  });

  it("sits under the heading and above the date, where a description goes", async () => {
    await renderDashboard();

    const header = screen.getByRole("heading", { name: "Dashboard", level: 1 }).closest("header");
    if (header === null) throw new Error("expected the page header");

    const date = within(header).getByText(/December/);
    const description = screen.getByText(DESCRIPTION);

    // Document order: heading → description → date.
    const heading = screen.getByRole("heading", { name: "Dashboard", level: 1 });
    expect(heading.compareDocumentPosition(description)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(description.compareDocumentPosition(date)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("leaves the rest of the header alone", async () => {
    await renderDashboard();

    const header = screen.getByRole("heading", { name: "Dashboard", level: 1 }).closest("header");
    if (header === null) throw new Error("expected the page header");

    // The date is still a `<time>` carrying the day it summarises, and the
    // header still offers no action.
    expect(
      within(header)
        .getByText(/December/)
        .closest("time")
        ?.getAttribute("datetime"),
    ).toBe("2026-12-12");
    expect(within(header).queryByRole("button")).toBeNull();
  });
});
