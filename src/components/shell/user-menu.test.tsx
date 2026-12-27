// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { initialsFromName } from "@/components/ui/avatar";
import { UserMenu } from "./user-menu";

const { session, signOut } = vi.hoisted(() => ({
  session: { name: "Asha Rao", permissions: ["tenant:read"], isOwner: false },
  signOut: vi.fn(),
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    can: (code: string) => session.permissions.includes(code),
    signOut,
    user: {
      name: session.name,
      email: "asha@lab.test",
      activeTenant: {
        tenantCode: "DEMO00001",
        branches: [{ id: "b", name: "Andheri", code: "A" }],
        roles: [{ id: "r", name: "Account owner" }],
        isOwner: session.isOwner,
      },
    },
  }),
}));

describe("the account menu", () => {
  beforeEach(() => {
    session.name = "Asha Rao";
    session.permissions = ["tenant:read"];
    session.isOwner = false;
    signOut.mockClear();
  });
  afterEach(cleanup);

  it("names the person, and says who and where inside", () => {
    render(<UserMenu />);
    expect(screen.queryByText("asha@lab.test")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Account: Asha Rao" }));

    expect(screen.getByText("asha@lab.test")).toBeTruthy();
    expect(screen.getByText("DEMO00001")).toBeTruthy();
    expect(screen.getByText("Andheri")).toBeTruthy();
  });

  it("asks before signing out, and stays when told to", () => {
    render(<UserMenu />);
    const ask = () => {
      fireEvent.click(screen.getByRole("button", { name: "Account: Asha Rao" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
    };

    ask();
    expect(signOut).not.toHaveBeenCalled();
    expect(document.activeElement?.textContent).toBe("Stay signed in");
    fireEvent.click(screen.getByRole("button", { name: "Stay signed in" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(signOut).not.toHaveBeenCalled();

    ask();
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalledOnce();
  });

  it("falls back to the address when no name is recorded", () => {
    session.name = "";
    render(<UserMenu />);
    expect(screen.getByRole("button", { name: "Account: asha@lab.test" })).toBeTruthy();
  });

  it("leaves out Lab account without tenant:read", () => {
    session.permissions = [];
    render(<UserMenu />);
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByRole("menuitem", { name: "My account" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Lab account" })).toBeNull();
  });

  it("offers the plan to the owner, whatever anybody else may do", () => {
    session.permissions = ["tenant:read", "tenant:manage"];
    const { unmount } = render(<UserMenu />);
    fireEvent.click(screen.getByRole("button"));
    expect(screen.queryByRole("menuitem", { name: "Plan and payments" })).toBeNull();
    unmount();

    session.isOwner = true;
    render(<UserMenu />);
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByRole("menuitem", { name: "Plan and payments" })).toBeTruthy();
  });

  it("takes initials from the first and last names", () => {
    expect(initialsFromName("Asha Devi Rao")).toBe("AR");
    expect(initialsFromName("Asha")).toBe("A");
    expect(initialsFromName("  ")).toBeNull();
  });
});
