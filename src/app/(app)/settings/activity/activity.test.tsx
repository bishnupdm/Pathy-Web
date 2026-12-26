// @vitest-environment jsdom

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import ActivityPage from "./page";

const { grants, list } = vi.hoisted(() => ({
  grants: new Set<string>(),
  list: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/settings/activity",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams("area=money"),
}));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (permission: string) => grants.has(permission) }),
}));
vi.mock("@/lib/use-toast", () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/lib/csv", () => ({ readAll: vi.fn(), downloadCsv: vi.fn() }));
vi.mock("@/lib/use-paginated-list", () => ({ usePaginatedList: list }));

const ENTRY = {
  id: "1",
  actorName: "Asha Owner",
  entity: "payments",
  entityLabel: "RCP-1",
  action: "void",
  changes: {
    fields: [{ field: "status", from: "COMPLETED", to: "VOIDED" }],
    sent: { reason: "Entered twice" },
  },
  requestId: "r",
  ipAddress: "203.0.113.7",
  userAgent: null,
  createdAt: "2026-12-26T05:00:00Z",
};

afterEach(() => {
  cleanup();
  grants.clear();
  list.mockReset();
});

function withRows(rows: unknown[]) {
  list.mockReturnValue({
    rows,
    meta: { page: 1, pageSize: 25, total: rows.length },
    loading: false,
    error: null,
    search: "",
    setSearch: vi.fn(),
    setPage: vi.fn(),
    reload: vi.fn(),
  });
}

describe("the activity log", () => {
  it("is refused without its permission", () => {
    withRows([]);
    render(<ActivityPage />);
    expect(screen.queryByRole("heading", { name: "Activity log" })).toBeNull();
  });

  it("asks for one area's records, and opens what changed", async () => {
    grants.add("audit:read");
    withRows([ENTRY]);
    render(<ActivityPage />);
    expect(list).toHaveBeenCalledWith(
      "audit-logs",
      expect.objectContaining({ entity: "invoices,payments,expenses" }),
      { urlState: true },
    );

    const [open] = screen.getAllByRole("button", { name: "View details" });
    await userEvent.click(open as HTMLElement);
    const drawer = within(screen.getByRole("dialog"));
    expect(drawer.getByText("Entered twice")).toBeTruthy();
    expect(drawer.getByText("COMPLETED")).toBeTruthy();
  });
});
