// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ForgotPasswordPage from "@/app/forgot-password/page";
import ResetPasswordPage from "@/app/reset-password/page";
import { ApiError } from "@/lib/api-client";
import LoginPage from "./page";

const { signIn, apiData } = vi.hoisted(() => ({
  signIn: vi.fn(() => Promise.resolve()),
  apiData: vi.fn<(path: string, options?: object) => Promise<unknown>>(),
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ signIn, user: null, loading: false, can: () => false }),
}));
// Only the error class: the real module reads the environment on import.
vi.mock("@/lib/api-client", () => ({
  apiData,
  ApiError: class extends Error {
    constructor(
      readonly status: number,
      readonly body: { code: string; message: string },
    ) {
      super(body.message);
    }
    details: string[] = [];
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));

// The sign-in page asks whether signing up is open.
beforeEach(() => {
  apiData.mockResolvedValue({ open: false });
});
afterEach(() => {
  cleanup();
  signIn.mockClear();
  apiData.mockReset();
  window.location.hash = "";
});

describe("the sign-in screen", () => {
  it("offers signing up only where it is open", async () => {
    render(<LoginPage />);
    await vi.waitFor(() => expect(apiData).toHaveBeenCalled());
    expect(screen.queryByText(/Open your laboratory/)).toBeNull();
    cleanup();

    apiData.mockResolvedValue({ open: true });
    render(<LoginPage />);
    expect(await screen.findByText(/Open your laboratory/)).toBeTruthy();
  });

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

const codeRequired = (message = "Enter the code.") =>
  new ApiError(401, { code: "CODE_REQUIRED", message, requestId: "r" });

describe("an account with two-step sign-in", () => {
  async function reachTheCode() {
    signIn.mockRejectedValueOnce(codeRequired());
    render(<LoginPage />);
    await userEvent.type(screen.getByLabelText("Email"), "a@lab.test");
    await userEvent.type(screen.getByLabelText("Password"), "secret");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    return screen.findByLabelText("Code");
  }

  it("asks for the code second, and sends all three", async () => {
    const code = await reachTheCode();
    expect(screen.queryByRole("alert")).toBeNull();

    await userEvent.type(code, "123456");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(signIn).toHaveBeenLastCalledWith("a@lab.test", "secret", "123456");
  });

  it("says when the code is wrong, and stays there", async () => {
    const code = await reachTheCode();
    signIn.mockRejectedValueOnce(codeRequired("That code is not right."));
    await userEvent.type(code, "000000");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect((await screen.findByRole("alert")).textContent).toContain("That code is not right.");
    expect((screen.getByLabelText("Code") as HTMLInputElement).value).toBe("");
  });

  it("goes back without keeping the password", async () => {
    await reachTheCode();
    await userEvent.click(screen.getByRole("button", { name: "Back to sign in" }));
    expect((screen.getByLabelText("Password") as HTMLInputElement).value).toBe("");
  });
});

describe("a forgotten password", () => {
  it("never says whether the address has an account", async () => {
    apiData.mockResolvedValueOnce({ passwordResetByEmail: true }).mockResolvedValueOnce({});
    render(<ForgotPasswordPage />);
    await userEvent.type(await screen.findByLabelText("Email"), "a@lab.test");
    await userEvent.click(await screen.findByRole("button", { name: "Email me a link" }));

    expect(await screen.findByText(/If a@lab.test has an account/)).toBeTruthy();
  });

  it("sends them to an administrator when the server cannot email", async () => {
    apiData.mockResolvedValueOnce({ passwordResetByEmail: false });
    render(<ForgotPasswordPage />);
    expect(await screen.findByText("Ask your administrator")).toBeTruthy();
    expect(screen.queryByLabelText("Email")).toBeNull();
  });

  it("saves a new password with the link's token, once both boxes agree", async () => {
    window.location.hash = "#the-token";
    apiData.mockResolvedValueOnce({});
    render(<ResetPasswordPage />);
    await userEvent.type(screen.getByLabelText("New password"), "long enough");
    await userEvent.type(screen.getByLabelText("Type it again"), "different");
    await userEvent.click(screen.getByRole("button", { name: "Save password" }));
    expect(screen.getByText("The two passwords are not the same.")).toBeTruthy();
    expect(apiData).not.toHaveBeenCalled();

    await userEvent.clear(screen.getByLabelText("Type it again"));
    await userEvent.type(screen.getByLabelText("Type it again"), "long enough");
    await userEvent.click(screen.getByRole("button", { name: "Save password" }));
    expect(apiData).toHaveBeenCalledWith("/api/v1/auth/reset-password", {
      method: "POST",
      body: { token: "the-token", newPassword: "long enough" },
    });
    expect(await screen.findByText("Password changed")).toBeTruthy();
  });
});
