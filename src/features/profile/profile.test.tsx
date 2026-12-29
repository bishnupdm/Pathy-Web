// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { initialsFromEmail } from "@/components/ui/avatar";
import ProfilePage from "@/app/(app)/profile/page";

/**
 * The profile screen's correctness properties.
 *
 * The one that shapes the screen: **it makes one request**, for whether
 * two-step sign-in is on. Everything else is already in the session payload
 * (`user.activeTenant` from `/auth/me`), and `api-client` is mocked here so
 * that a second one fails loudly.
 */

const api = {
  twoStep: { enabled: false, recoveryCodesLeft: 0 },
  calls: 0,
  writes: [] as { path: string; method?: string; body?: unknown }[],
};
vi.mock("@/lib/api-client", () => ({
  apiData: (path: string, options: { method?: string; body?: unknown } = {}) => {
    api.calls += 1;
    if (options.method === undefined) return Promise.resolve({ ...api.twoStep });
    api.writes.push({ path, method: options.method, body: options.body });
    // The write answers with the session payload, which the provider adopts.
    return Promise.resolve({
      ...SIGNED_IN,
      ...(options.body as Record<string, unknown>),
      phone:
        ((options.body as { phone?: string }).phone ?? "") === ""
          ? null
          : (options.body as { phone?: string }).phone,
    });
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
  name: "Rohan Nair",
  phone: "+91 98200 44444",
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

const saved = vi.fn();
vi.mock("@/lib/use-toast", () => ({ useToast: () => ({ success: saved }) }));

const session = { user: SIGNED_IN as unknown };
const signOut = vi.fn();
const applyUser = vi.fn((next: unknown) => {
  session.user = next;
});
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ user: session.user, signOut, applyUser, loading: false, can: () => false }),
}));

afterEach(() => {
  cleanup();
  api.twoStep = { enabled: false, recoveryCodesLeft: 0 };
  api.calls = 0;
  api.writes.length = 0;
  applyUser.mockClear();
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
  it("asks the server only whether two-step sign-in is on", async () => {
    render(<ProfilePage />);
    // The session payload is the whole of the read side: `/auth/me` already
    // carries the name, the address, the telephone number and the role.
    await screen.findByText("Off");
    expect(api.calls).toBe(1);
  });

  it("changes a password only once the new one is typed the same twice", async () => {
    render(<ProfilePage />);
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));
    const dialog = within(screen.getByRole("dialog"));
    const type = (label: string, value: string) =>
      fireEvent.change(dialog.getByLabelText(label), { target: { value } });
    const save = () => fireEvent.click(dialog.getByRole("button", { name: "Change password" }));

    type("Current password", "old one");
    type("New password", "long enough");
    type("Type it again", "something else");
    save();
    expect(dialog.getByText("The two passwords are not the same.")).toBeTruthy();
    expect(api.writes).toEqual([]);

    type("Type it again", "long enough");
    save();
    await waitFor(() => {
      expect(saved).toHaveBeenCalledWith("Your password is changed");
    });
    expect(api.writes[0]?.body).toEqual({ currentPassword: "old one", newPassword: "long enough" });
  });

  it("offers to turn two-step sign-in off when it is on", async () => {
    api.twoStep = { enabled: true, recoveryCodesLeft: 7 };
    render(<ProfilePage />);
    expect(await screen.findByText(/7 recovery codes left/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Turn off" })).toBeTruthy();
  });

  it("shows the name, the address, the telephone number and the role", () => {
    render(<ProfilePage />);

    expect(screen.getAllByText("Rohan Nair").length).toBeGreaterThan(0);
    expect(screen.getAllByText("r.nair@lab.test").length).toBeGreaterThan(0);
    expect(screen.getByText("+91 98200 44444")).toBeTruthy();
    expect(screen.getByText("Technician")).toBeTruthy();
  });

  it("edits all three, and never the role", async () => {
    render(<ProfilePage />);
    screen.getByRole("button", { name: "Edit" }).click();

    await waitFor(() => {
      // `required` appends a red asterisk to the label, so these match on the stem.
      expect(screen.getByLabelText(/^Name/)).toBeTruthy();
    });
    expect(screen.getByLabelText(/^Email/)).toBeTruthy();
    expect(screen.getByLabelText(/^Phone/)).toBeTruthy();

    // Access is granted, never claimed: a field here would make the
    // permission system decorative, and no endpoint accepts one.
    expect(screen.queryByLabelText(/^Role/)).toBeNull();
    expect(screen.getByText("Role")).toBeTruthy();
    expect(screen.getByText("Technician")).toBeTruthy();
  });

  it("saves the three in one PATCH and adopts what the server answered", async () => {
    render(<ProfilePage />);
    screen.getByRole("button", { name: "Edit" }).click();

    fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: "R. Nair" } });
    // Cleared means cleared: the server reads a blank as "remove it".
    fireEvent.change(screen.getByLabelText(/^Phone/), { target: { value: "" } });
    screen.getByRole("button", { name: "Save" }).click();

    await waitFor(() => {
      expect(api.writes).toHaveLength(1);
    });
    expect(api.writes[0]).toEqual({
      path: "/api/v1/auth/me",
      method: "PATCH",
      body: { name: "R. Nair", email: "r.nair@lab.test", phone: "" },
    });
    // The provider is handed the response rather than re-reading `/auth/me`.
    expect(applyUser).toHaveBeenCalledTimes(1);
    expect(saved).toHaveBeenCalledWith("Your details are saved");
  });

  it("abandons an edit on Cancel without asking the server anything", async () => {
    render(<ProfilePage />);
    screen.getByRole("button", { name: "Edit" }).click();

    fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: "Nobody" } });
    screen.getByRole("button", { name: "Cancel" }).click();

    await waitFor(() => {
      expect(screen.getAllByText("Rohan Nair").length).toBeGreaterThan(0);
    });
    expect(api.writes).toEqual([]);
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

  it("never offers a field for what an administrator decides", () => {
    render(<ProfilePage />);
    fireEvent.click(screen.getAllByRole("button", { name: /Edit/ })[0]!);

    expect(screen.getAllByRole("textbox").length).toBeGreaterThan(0);
    expect(screen.queryByLabelText(/role|branch/i)).toBeNull();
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

  it("names every branch", () => {
    render(<ProfilePage />);

    expect(screen.getByText("Main Laboratory")).toBeTruthy();
    expect(screen.getByText("Northside Collection")).toBeTruthy();
  });

  it("says a missing telephone number can be added", () => {
    session.user = { ...SIGNED_IN, phone: null };
    render(<ProfilePage />);

    expect(screen.getByText("Not added yet")).toBeTruthy();
  });

  it("does not send an account with no name", async () => {
    render(<ProfilePage />);
    screen.getByRole("button", { name: "Edit" }).click();
    fireEvent.change(await screen.findByLabelText(/^Name/), { target: { value: "" } });
    screen.getByRole("button", { name: "Save" }).click();

    expect(api.writes).toEqual([]);
  });

  it("puts the cursor in the first field, and back on Edit afterwards", async () => {
    render(<ProfilePage />);
    screen.getByRole("button", { name: "Edit" }).click();

    const name = await screen.findByLabelText(/^Name/);
    await waitFor(() => {
      expect(document.activeElement).toBe(name);
    });
    screen.getByRole("button", { name: "Cancel" }).click();
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Edit" }));
    });
  });

  it("asks, then signs out through the shared session action", async () => {
    render(<ProfilePage />);

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(signOut).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("explains the missing laboratory rather than rendering a blank identity block", () => {
    session.user = { ...SIGNED_IN, activeTenant: null };
    render(<ProfilePage />);

    expect(screen.getByText("No laboratory selected for this session.")).toBeTruthy();
  });
});
