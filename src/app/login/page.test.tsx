// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import LoginPage from "./page";

const { signIn } = vi.hoisted(() => ({ signIn: vi.fn(() => Promise.resolve()) }));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ signIn, user: null, loading: false, can: () => false }),
}));
// Only the error class: the real module reads the environment on import.
vi.mock("@/lib/api-client", () => ({ ApiError: class extends Error {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));

afterEach(() => {
  cleanup();
  signIn.mockClear();
});

describe("the sign-in screen", () => {
  it("names blank fields and sends nothing", async () => {
    render(<LoginPage />);
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(screen.getByText("Enter your email address.")).toBeTruthy();
    expect(screen.getByText("Enter your password.")).toBeTruthy();
    expect(signIn).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByLabelText("Email"));
  });

  it("puts the cursor back in the password after a refusal", async () => {
    signIn.mockRejectedValueOnce(new Error("refused"));
    render(<LoginPage />);
    await userEvent.type(screen.getByLabelText("Email"), "a@lab.test");
    await userEvent.type(screen.getByLabelText("Password"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText("Password"));
  });

  it("reveals the password without submitting, and sends it as typed", async () => {
    render(<LoginPage />);
    const password = screen.getByLabelText("Password");
    await userEvent.type(screen.getByLabelText("Email"), "a@lab.test");
    await userEvent.type(password, " secret ");

    await userEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(password.getAttribute("type")).toBe("text");
    expect(signIn).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(signIn).toHaveBeenCalledWith("a@lab.test", " secret ");
  });
});
