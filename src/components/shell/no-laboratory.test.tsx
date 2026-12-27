// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import type { CurrentUser } from "@/lib/auth-context";
import { NoLaboratory } from "./no-laboratory";

vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ signOut: vi.fn() }) }));

const signedIn = (...statuses: string[]) =>
  ({
    userId: "u",
    closedLaboratories: statuses.map((status) => ({ name: `${status} Labs`, status })),
  }) as unknown as CurrentUser;

describe("signed in with no laboratory to work in", () => {
  afterEach(cleanup);

  it.each([
    ["PENDING", "Waiting for approval", /We will email you/],
    ["SUSPENDED", "SUSPENDED Labs is suspended", /Its records are kept/],
    ["INACTIVE", "INACTIVE Labs is closed", /if you still need its records/],
  ])("says why when it is %s", (status, title, words) => {
    render(<NoLaboratory user={signedIn(status)} />);
    expect(screen.getByRole("heading").textContent).toBe(title);
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Check again" })).toBeTruthy();
  });

  it("says first what is worth waiting for", () => {
    render(<NoLaboratory user={signedIn("INACTIVE", "PENDING")} />);
    expect(screen.getByRole("heading").textContent).toBe("Waiting for approval");
  });

  it("reads a session kept by an older page", () => {
    render(<NoLaboratory user={{ userId: "u" } as unknown as CurrentUser} />);
    expect(screen.getByRole("heading").textContent).toBe("No laboratory selected");
  });
});
