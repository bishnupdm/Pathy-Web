// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Drawer } from "@/components/ui/drawer";
import { CatalogueScreen } from "@/features/master-data/catalogue-screen";
import { TestTemplates } from "@/features/master-data/test-templates";

/**
 * The rules UI-10 rests on, and one piece of framework behaviour it is
 * designed around.
 *
 * 1. **A modal inside a drawer closes both.** Every destructive action that
 *    lives inside a drawer — withdrawing a member's access, resetting their
 *    password, deleting a role — therefore confirms *in place*. This test is
 *    what stops somebody "tidying" those into `ConfirmDialog`s and quietly
 *    making Escape throw away a part-filled drawer.
 * 2. **Retiring is confirmed and never deletes.** `CatalogueScreen` serves
 *    nine routes, so its retire path is tested once here rather than nine
 *    times by hand.
 * 3. **A-11**: the template panel says the prose is not printed.
 */

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), dismiss: vi.fn() };
vi.mock("@/lib/use-toast", () => ({ useToast: () => toast }));

// `DataTable` reads the router for its row-link affordance.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/master-data/departments",
  useSearchParams: () => new URLSearchParams(),
}));

const calls: { path: string; options?: { method?: string } }[] = [];
const rows = {
  current: [
    { id: "d1", name: "Haematology", code: "HAEM", status: "ACTIVE" },
    { id: "d2", name: "Serology", code: "SERO", status: "INACTIVE" },
  ] as Record<string, unknown>[],
};

vi.mock("@/lib/api-client", () => {
  class MockApiError extends Error {
    constructor(
      readonly status: number,
      readonly body: { code: string; message: string; requestId: string },
    ) {
      super(body.message);
    }
    get details() {
      return [] as string[];
    }
  }

  return {
    ApiError: MockApiError,
    apiData: (path: string, options?: { method?: string }) => {
      calls.push({ path, options });
      return Promise.resolve([]);
    },
    apiRequest: (path: string, options?: { method?: string }) => {
      calls.push({ path, options });
      return Promise.resolve({ data: rows.current, meta: { page: 1, pageSize: 25, total: 2 } });
    },
  };
});

const permissions = { current: ["masterdata:read", "masterdata:manage"] };
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (permission: string) => permissions.current.includes(permission) }),
}));

Object.defineProperty(HTMLElement.prototype, "offsetParent", {
  configurable: true,
  get() {
    return this.parentNode as HTMLElement | null;
  },
});

afterEach(() => {
  cleanup();
  calls.length = 0;
  toast.success.mockReset();
  permissions.current = ["masterdata:read", "masterdata:manage"];
});

// ------------------------------------------------- nested dialog behaviour

function NestedConfirmation({ onDrawerClose }: { onDrawerClose: () => void }) {
  const [confirming, setConfirming] = useState(false);

  return (
    <Drawer open title="Member" onClose={onDrawerClose}>
      <button type="button" onClick={() => setConfirming(true)}>
        Withdraw access
      </button>
      <ConfirmDialog
        open={confirming}
        title="Withdraw access?"
        consequence="They lose access on their next action."
        confirmLabel="Withdraw access"
        onConfirm={vi.fn()}
        onClose={() => setConfirming(false)}
      />
    </Drawer>
  );
}

describe("a confirmation dialog opened inside a drawer", () => {
  it("is dismissed by Escape together with the drawer behind it", async () => {
    const onDrawerClose = vi.fn();
    const user = userEvent.setup();
    render(<NestedConfirmation onDrawerClose={onDrawerClose} />);

    await user.click(screen.getByRole("button", { name: "Withdraw access" }));
    expect(screen.getByRole("dialog", { name: "Withdraw access?" })).toBeTruthy();

    await user.keyboard("{Escape}");

    // Both close: `useDialog` puts each handler on `document`, so
    // `stopPropagation` cannot stop a sibling listener on the same target.
    // This is why the member drawer and the role editor confirm in place —
    // a nested modal would take the part-filled drawer with it.
    expect(screen.queryByRole("dialog", { name: "Withdraw access?" })).toBeNull();
    expect(onDrawerClose).toHaveBeenCalled();
  });
});

// ------------------------------------------------------- CatalogueScreen

function renderCatalogue() {
  return render(
    <CatalogueScreen
      resource="departments"
      title="Departments"
      readPermission="masterdata:read"
      managePermission="masterdata:manage"
    />,
  );
}

describe("CatalogueScreen", () => {
  it("confirms a retirement and states that nothing is deleted", async () => {
    const user = userEvent.setup();
    renderCatalogue();

    await waitFor(() => {
      expect(screen.getByText("Haematology")).toBeTruthy();
    });

    const row = screen.getByText("Haematology").closest("tr");
    await user.click(within(row as HTMLElement).getByRole("button", { name: "Retire" }));

    const dialog = screen.getByRole("alertdialog", { name: "Retire Haematology?" });
    expect(dialog.textContent).toContain("Nothing is deleted");
    // Nothing has been sent yet: the dialog is the decision.
    expect(calls.some((call) => call.options?.method === "PUT")).toBe(false);

    await user.click(within(dialog).getByRole("button", { name: "Retire" }));

    await waitFor(() => {
      expect(calls.some((call) => call.path === "/api/v1/departments/d1/status")).toBe(true);
    });
    // Retire is a status change, never a delete — nine routes depend on it.
    expect(calls.some((call) => call.options?.method === "DELETE")).toBe(false);
    expect(toast.success).toHaveBeenCalledWith("Haematology retired");
  });

  it("reinstates without ceremony, because the reversal needs none", async () => {
    const user = userEvent.setup();
    renderCatalogue();

    await waitFor(() => {
      expect(screen.getByText("Serology")).toBeTruthy();
    });

    const row = screen.getByText("Serology").closest("tr");
    await user.click(within(row as HTMLElement).getByRole("button", { name: "Reinstate" }));

    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() => {
      expect(calls.some((call) => call.path === "/api/v1/departments/d2/status")).toBe(true);
    });
  });

  it("offers nothing to change to a reader", async () => {
    permissions.current = ["masterdata:read"];
    renderCatalogue();

    await waitFor(() => {
      expect(screen.getByText("Haematology")).toBeTruthy();
    });

    expect(screen.queryByRole("button", { name: "Retire" })).toBeNull();
    expect(screen.queryByRole("button", { name: /New department/ })).toBeNull();
  });
});

// ----------------------------------------------------------------- A-11

describe("TestTemplates", () => {
  it("says the prose is stored and not printed", async () => {
    render(<TestTemplates testId="t1" canManage />);

    await waitFor(() => {
      expect(screen.getByText("Stored, but not printed yet")).toBeTruthy();
    });

    // The claim this panel used to make, and must not make again until
    // something actually prints it (§R.3 B-17).
    expect(document.body.textContent).not.toContain("prints under the values it explains");
    expect(document.body.textContent).toContain("no report prints them");
  });
});
