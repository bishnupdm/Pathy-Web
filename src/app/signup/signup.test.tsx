// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import FinishSignupPage from "./finish/page";
import SignupPage from "./page";

const apiData = vi.hoisted(() => vi.fn());
// Only the error class: the real module reads the environment on import.
vi.mock("@/lib/api-client", () => ({ apiData, ApiError: class extends Error {} }));

const FOUND = {
  labName: "Sunrise",
  ownerName: "Asha",
  email: "asha@sunrise.test",
  hasAccount: false,
  agreements: [
    { id: "t2", kind: "TERMS", version: 2, summary: "", publishedAt: "2026-12-01T00:00:00Z" },
    { id: "p1", kind: "PRIVACY", version: 1, summary: "", publishedAt: "2026-12-01T00:00:00Z" },
  ],
};

beforeEach(() => {
  apiData.mockReset();
  window.location.hash = "";
});
afterEach(cleanup);

describe("signing up", () => {
  it("asks for no password, names what is missing, then sends", async () => {
    apiData.mockResolvedValue({ open: true });
    render(<SignupPage />);
    const send = await screen.findByRole("button", { name: "Email me a link" });
    await vi.waitFor(() => expect(send).toHaveProperty("disabled", false));
    expect(screen.queryByLabelText(/password/i)).toBeNull();

    await userEvent.click(send);
    expect(screen.getByText("Enter your laboratory's name.")).toBeTruthy();
    expect(apiData).toHaveBeenCalledTimes(1);

    await userEvent.type(screen.getByLabelText(/Laboratory name/), "Sunrise");
    await userEvent.type(screen.getByLabelText(/Your name/), "Asha");
    await userEvent.type(screen.getByLabelText(/Telephone/), "9876543210");
    await userEvent.type(screen.getByLabelText(/Email/), "asha@sunrise.test");
    await userEvent.click(send);
    expect(await screen.findByText("Check your email")).toBeTruthy();
  });

  it("says when it is closed", async () => {
    apiData.mockResolvedValue({ open: false });
    render(<SignupPage />);
    expect(await screen.findByText("Sign-up is not open")).toBeTruthy();
  });

  it("chooses the password behind the link, and says approval is next", async () => {
    window.location.hash = "a-token-from-the-email";
    apiData.mockResolvedValueOnce(FOUND).mockResolvedValueOnce({ waitingForApproval: true });
    render(<FinishSignupPage />);
    await userEvent.type(await screen.findByLabelText(/New password/), "long enough");
    await userEvent.type(screen.getByLabelText(/Type it again/), "long enough");
    const opens = screen.getByRole("button", { name: "Open my laboratory" });

    // Each agreement can be read, in the version that will be recorded.
    expect(screen.getByRole("link", { name: "terms of service" }).getAttribute("href")).toBe(
      "/legal/terms?version=2",
    );
    await userEvent.click(opens);
    expect(screen.getByText("Tick the box to accept.")).toBeTruthy();
    expect(apiData).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole("checkbox", { name: /I have read and accept/ }));
    await userEvent.click(opens);
    expect(await screen.findByText("Waiting for approval")).toBeTruthy();
    expect(apiData).toHaveBeenLastCalledWith("/api/v1/auth/signup/complete", {
      method: "POST",
      body: {
        token: "a-token-from-the-email",
        password: "long enough",
        accepted: ["t2", "p1"],
      },
    });
  });

  it("asks somebody with an account for no password, and nothing before one is published", async () => {
    window.location.hash = "a-token-from-the-email";
    apiData
      .mockResolvedValueOnce({ ...FOUND, hasAccount: true, agreements: [] })
      .mockResolvedValueOnce({ waitingForApproval: false });
    render(<FinishSignupPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Open my laboratory" }));
    expect(await screen.findByText("Your laboratory is ready")).toBeTruthy();
    expect(apiData.mock.lastCall?.[1]).toMatchObject({
      body: { token: "a-token-from-the-email", accepted: [] },
    });
  });
});
