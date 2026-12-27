// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import { Notices } from "./notices";

const { apiRequest, session } = vi.hoisted(() => ({
  apiRequest: vi.fn(),
  session: { userId: "asha", isOwner: true },
}));

vi.mock("@/lib/api-client", () => ({ apiRequest }));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: { userId: session.userId, activeTenant: { isOwner: session.isOwner } },
  }),
}));

const NEWS = {
  id: "news-1",
  kind: "NOTICE",
  title: "Barcode labels are here",
  message: "Print them from Samples.",
  stays: false,
};
const LATE = {
  id: "plan-due",
  kind: "PLAN",
  title: "Your payment is late",
  message: "From 17 Jan 2027, new cases cannot be added.",
  stays: true,
};

const shows = (...notices: object[]) =>
  apiRequest.mockResolvedValue({ data: notices, meta: undefined });

describe("the notices across the top", () => {
  beforeEach(() => {
    window.localStorage.clear();
    apiRequest.mockReset();
    session.userId = "asha";
    session.isOwner = true;
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("is not there when there is nothing to say", async () => {
    shows();
    const { container } = render(<Notices />);
    await act(async () => {});
    expect(apiRequest).toHaveBeenCalledOnce();
    expect(container.textContent).toBe("");
  });

  it("puts what is still true before what is only news, and keeps the rest one press away", async () => {
    shows(NEWS, LATE);
    render(<Notices />);
    const strip = await screen.findByRole("status");
    expect(strip.textContent).toContain("Your payment is late.");
    expect(strip.textContent).not.toContain(NEWS.title);
    // It is still true, so it cannot be closed.
    expect(within(strip).queryByRole("button", { name: "Close this message" })).toBeNull();

    fireEvent.click(within(strip).getByRole("button", { name: "Read all 2" }));
    const all = screen.getByRole("dialog", { name: "Messages" });
    expect(all.textContent).toContain(LATE.message);
    expect(all.textContent).toContain(NEWS.message);
  });

  it("sends only the owner to where it is put right", async () => {
    shows(LATE);
    const { unmount } = render(<Notices />);
    const link = await screen.findByRole("link", { name: "Plan and payments" });
    expect(link.getAttribute("href")).toBe("/settings/plan");
    unmount();

    session.isOwner = false;
    render(<Notices />);
    expect(await screen.findByText(/new cases cannot be added/)).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("stays closed for whoever closed it, and nobody else on that computer", async () => {
    shows(NEWS);
    const { unmount } = render(<Notices />);
    fireEvent.click(await screen.findByRole("button", { name: "Close this message" }));
    expect(screen.queryByRole("status")).toBeNull();
    unmount();

    const again = render(<Notices />);
    await act(async () => {});
    expect(screen.queryByRole("status")).toBeNull();
    again.unmount();

    session.userId = "imran";
    render(<Notices />);
    expect(await screen.findByText(NEWS.message)).toBeTruthy();
  });

  it("closes even where nothing can be kept, and reads what is damaged as nothing", async () => {
    window.localStorage.setItem("labman.notices.closed.asha", "{not json");
    shows(NEWS);
    render(<Notices />);
    const close = await screen.findByRole("button", { name: "Close this message" });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    fireEvent.click(close);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("asks again every five minutes, and not while the page is hidden", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    shows();
    render(<Notices />);
    await act(async () => {});
    expect(apiRequest).toHaveBeenCalledTimes(1);

    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    await act(async () => void vi.advanceTimersByTime(5 * 60_000));
    expect(apiRequest).toHaveBeenCalledTimes(1);

    hidden.mockReturnValue(false);
    await act(async () => void vi.advanceTimersByTime(5 * 60_000));
    expect(apiRequest).toHaveBeenCalledTimes(2);
  });
});
