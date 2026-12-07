// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { initialsFromEmail } from "@/components/ui/avatar";
import ProfilePage from "@/app/(app)/profile/page";

/**
 * The profile screen's correctness properties.
 *
 * The one that shapes the screen: **it makes no request.** Everything is
 * already in the session payload (`user.activeTenant` from `/auth/me`), and
 * `api-client` is mocked here purely so that regression fails loudly rather
 * than being papered over by a fetch nobody looks at.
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

const SIGNED_IN = {
  userId: "11111111-1111-4111-8111-111111111111",
  email: "r.nair@lab.test",
  activeTenant: {
    tenantId: "22222222-2222-4222-8222-222222222222",
    tenantCode: "LAB001",
    membershipId: "33333333-3333-4333-8333-333333333333",
    authorizedBranchIds: ["b1", "b2"],
    branches: [
      { id: "b1", name: "Main Laboratory", code: "ML" },
      { id: "b2", name: "Northside Collection", code: "NS" },
    ],
    roles: [{ id: "r1", name: "Technician" }],
    permissions: ["patient:read", "patient:create", "result:enter", "result:read"],
  },
};

const session = { user: SIGNED_IN as unknown };
const signOut = vi.fn();
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ user: session.user, signOut, loading: false, can: () => false }),
}));

afterEach(() => {
  cleanup();
  api.calls = 0;
  session.user = SIGNED_IN;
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

  it("shows the signed-in email and the laboratory code", () => {
    render(<ProfilePage />);

    expect(screen.getAllByText("r.nair@lab.test").length).toBeGreaterThan(0);
    expect(screen.getAllByText("LAB001").length).toBeGreaterThan(0);
  });

  it("shows the membership's role", () => {
    render(<ProfilePage />);

    expect(screen.getByText("Technician")).toBeTruthy();
  });

  it("joins more than one role rather than showing only the first", () => {
    session.user = {
      ...SIGNED_IN,
      activeTenant: {
        ...SIGNED_IN.activeTenant,
        roles: [
          { id: "r1", name: "Technician" },
          { id: "r2", name: "Verifier" },
        ],
      },
    };

    render(<ProfilePage />);

    expect(screen.getByText("Technician, Verifier")).toBeTruthy();
  });

  it("falls back to the usual em dash for a membership holding no role", () => {
    session.user = {
      ...SIGNED_IN,
      activeTenant: { ...SIGNED_IN.activeTenant, roles: [] },
    };

    render(<ProfilePage />);

    const role = screen.getByText("Role").nextElementSibling;
    expect(role?.textContent).toBe("—");
  });

  it("says who to ask rather than offering a form no endpoint would accept", () => {
    render(<ProfilePage />);

    expect(screen.getByText(/Ask an administrator of this laboratory/)).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("signs out through the shared session action", async () => {
    render(<ProfilePage />);

    screen.getByRole("button", { name: "Sign out" }).click();
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("explains the missing laboratory rather than rendering a blank identity block", () => {
    session.user = { ...SIGNED_IN, activeTenant: null };
    render(<ProfilePage />);

    expect(screen.getByText("No laboratory selected for this session.")).toBeTruthy();
  });
});
