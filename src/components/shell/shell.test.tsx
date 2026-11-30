// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ALL_BRANCHES, branchFilter } from "@/lib/branch-context";
import { isActive } from "./nav-items";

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

/** Records every resource the palette asks for. */
const requested: string[] = [];
vi.mock("@/lib/api-client", () => ({
  apiRequest: (path: string) => {
    requested.push(path);
    return Promise.resolve({ data: [] });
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
    expect(screen.queryByText("Open the worklist")).toBeNull();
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
