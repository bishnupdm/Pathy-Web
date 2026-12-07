// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { initialsFromEmail } from "@/components/ui/avatar";
import ProfilePage from "@/app/(app)/profile/page";
import { summarisePermissions } from "./permission-summary";

/**
 * The profile screen's correctness properties.
 *
 * Two of them are the reason the screen is shaped the way it is:
 *
 * 1. **It makes no request.** Everything is already in the session payload.
 *    The tempting "improvement" is to fetch `/permissions` for its human
 *    descriptions — which requires `role:read`, so it would answer 403 for
 *    exactly the technician most interested in reading their own access.
 *    `api-client` is mocked here purely so that regression fails loudly.
 * 2. **An unrecognised permission code is still listed.** Codes are added to
 *    the server catalogue by migration; a profile that silently dropped one
 *    would claim an access list it had edited.
 */

const api = { calls: 0 };
vi.mock("@/lib/api-client", () => ({
  apiData: () => {
    api.calls += 1;
    return Promise.resolve({});
  },
  apiRequest: () => {
    api.calls += 1;
    return Promise.resolve({ data: [] });
  },
  ApiError: class extends Error {},
}));

const BRANCHES = [
  { id: "b1", name: "Main Laboratory", code: "ML" },
  { id: "b2", name: "Northside Collection", code: "NS" },
];

const SIGNED_IN = {
  userId: "11111111-1111-4111-8111-111111111111",
  email: "r.nair@lab.test",
  activeTenant: {
    tenantId: "22222222-2222-4222-8222-222222222222",
    tenantCode: "LAB001",
    membershipId: "33333333-3333-4333-8333-333333333333",
    authorizedBranchIds: ["b1", "b2"],
    branches: BRANCHES,
    permissions: ["patient:read", "patient:create", "result:enter", "result:read"],
  },
};

const session = { user: SIGNED_IN as unknown };

const signOut = vi.fn();
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ user: session.user, signOut, loading: false, can: () => false }),
}));

const branch = { selected: BRANCHES[1] as { id: string } | null, canChoose: true };
vi.mock("@/lib/branch-context", () => ({
  useBranch: () => ({ ...branch, branchId: branch.selected?.id ?? "", branches: BRANCHES }),
}));

afterEach(() => {
  cleanup();
  api.calls = 0;
  session.user = SIGNED_IN;
  branch.selected = BRANCHES[1] as { id: string } | null;
  branch.canChoose = true;
});

// ------------------------------------------------------- permission summary

describe("summarisePermissions", () => {
  it("groups codes as the role editor groups them, one row per resource", () => {
    const groups = summarisePermissions([
      "patient:read",
      "patient:create",
      "visit:read",
      "result:enter",
    ]);

    expect(groups.map((group) => group.label)).toEqual(["Patients and visits", "Results"]);

    const [patients, results] = groups;
    expect(patients?.resources.map((grant) => grant.label)).toEqual(["Patients", "Visits"]);
    expect(patients?.resources[0]?.actions).toEqual(["Create", "Read"]);
    expect(results?.resources[0]?.label).toBe("Results");
  });

  it("names a resource after what the application calls it, not after the prefix", () => {
    const groups = summarisePermissions(["user:read", "masterdata:read"]);
    const labels = groups.flatMap((group) => group.resources.map((grant) => grant.label));

    expect(labels).toContain("Members");
    expect(labels).toContain("Laboratory configuration");
  });

  it("lists a code it does not recognise rather than dropping it", () => {
    const groups = summarisePermissions(["patient:read", "inventory:read"]);
    const other = groups.find((group) => group.label === "Other");

    expect(other?.resources[0]?.label).toBe("Inventory");
    expect(other?.resources[0]?.actions).toEqual(["Read"]);
  });

  it("orders actions independently of the order the codes arrived in", () => {
    const forwards = summarisePermissions(["order:read", "order:cancel", "order:create"]);
    const backwards = summarisePermissions(["order:create", "order:read", "order:cancel"]);

    expect(forwards).toEqual(backwards);
    expect(forwards[0]?.resources[0]?.actions).toEqual(["Cancel", "Create", "Read"]);
  });

  it("summarises an empty grant as no groups at all", () => {
    expect(summarisePermissions([])).toEqual([]);
  });
});

// -------------------------------------------------------------- the initials

describe("initialsFromEmail", () => {
  it("takes one letter from each of a separated local part", () => {
    expect(initialsFromEmail("r.nair@lab.test")).toBe("rn");
    expect(initialsFromEmail("ramesh_kulkarni@lab.test")).toBe("rk");
  });

  it("falls back to the first two characters of a single-word local part", () => {
    expect(initialsFromEmail("tech@lab.test")).toBe("te");
  });

  it("is never empty", () => {
    expect(initialsFromEmail("@lab.test")).toBe("?");
  });
});

// --------------------------------------------------------------- the screen

describe("ProfilePage", () => {
  it("asks the server for nothing — the session payload is the whole page", () => {
    render(<ProfilePage />);
    expect(api.calls).toBe(0);
  });

  it("shows the account and the membership an administrator would be quoted", () => {
    render(<ProfilePage />);

    expect(screen.getAllByText("r.nair@lab.test").length).toBeGreaterThan(0);
    expect(screen.getByText("11111111-1111-4111-8111-111111111111")).toBeTruthy();
    expect(screen.getByText("33333333-3333-4333-8333-333333333333")).toBeTruthy();
  });

  it("lists every branch in the grant and marks the one being worked in", () => {
    render(<ProfilePage />);

    // The grant is the only list of rows on the screen, so no scoping is
    // needed — and asserting that keeps the test off the DOM's shape.
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]?.textContent).toContain("Main Laboratory");
    expect(items[0]?.textContent).not.toContain("Working here");
    expect(items[1]?.textContent).toContain("Northside Collection");
    expect(items[1]?.textContent).toContain("Working here");
  });

  it("marks nothing when the header is filtering across every branch", () => {
    branch.selected = null;
    render(<ProfilePage />);

    expect(screen.queryByText("Working here")).toBeNull();
  });

  it("says the grant is enforced by the server rather than by the browser", () => {
    render(<ProfilePage />);

    expect(screen.getByText(/confined to this list by the server/)).toBeTruthy();
  });

  it("names every permission group the grant touches", () => {
    render(<ProfilePage />);

    expect(screen.getByRole("heading", { name: "Patients and visits" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Results" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Billing and payments" })).toBeNull();
  });

  it("says who to ask rather than offering a form no endpoint would accept", () => {
    render(<ProfilePage />);

    expect(screen.getByText(/Ask an administrator of this laboratory/)).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("explains an empty grant instead of rendering a blank panel", () => {
    session.user = {
      userId: "u1",
      email: "new.person@lab.test",
      activeTenant: {
        tenantId: "t1",
        tenantCode: "LAB001",
        membershipId: "m1",
        authorizedBranchIds: [],
        branches: [],
        permissions: [],
      },
    };

    render(<ProfilePage />);

    expect(screen.getByText("This membership has no branch access.")).toBeTruthy();
    expect(screen.getByText("This membership holds no permissions yet.")).toBeTruthy();
  });
});
