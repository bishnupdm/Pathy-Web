// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import SupportPage from "@/app/(app)/support/page";
import { answersChanged } from "@/lib/query-client";
import { isMobile } from "./ticket-form";
import type { Ticket } from "./support";

const { ApiError, state } = vi.hoisted(() => ({
  ApiError: class extends Error {
    details: string[] = [];
  },
  state: { phone: null as string | null, refuse: null as string | null, sent: [] as unknown[] },
}));

let held: Ticket[] = [];

vi.mock("@/lib/api-client", () => ({
  ApiError,
  apiRequest: () =>
    Promise.resolve({ data: held, meta: { page: 1, pageSize: 25, total: held.length } }),
  apiData: (path: string, { method, body }: { method: string; body: Partial<Ticket> }) => {
    state.sent.push({ method, path, body });
    if (state.refuse) return Promise.reject(new ApiError(state.refuse));
    const made = { ...TICKET, ...body };
    held = [made, ...held];
    answersChanged();
    return Promise.resolve(made);
  },
}));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ user: { phone: state.phone, activeTenant: { isOwner: false } } }),
}));
const said = vi.fn();
vi.mock("@/lib/use-toast", () => ({ useToast: () => ({ success: said }) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/support",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const TICKET: Ticket = {
  id: "t-1",
  number: 1001,
  subject: "Slow today",
  message: "Every page.",
  phone: "9876543210",
  raisedBy: "Zara",
  createdAt: "2026-12-27T05:00:00Z",
  resolvedAt: null,
  answer: "",
};

beforeEach(() => {
  held = [];
  state.phone = null;
  state.refuse = null;
  state.sent = [];
  said.mockClear();
  answersChanged();
  // jsdom has none, and the list asks whether this is a telephone.
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});
afterEach(cleanup);

const dialog = () => within(screen.getByRole("dialog"));
const type = (label: RegExp, value: string) =>
  fireEvent.change(dialog().getByLabelText(label), { target: { value } });
const send = () => fireEvent.click(dialog().getByRole("button", { name: "Send" }));
const open = async () => {
  render(<SupportPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Raise a ticket" }));
};

describe("support", () => {
  it("sends nothing without a mobile number that can be called", async () => {
    await open();
    type(/^What is the problem about/, "Bill does not print");
    type(/^What happened/, "Nothing happens.");
    send();
    expect(dialog().getByText("Enter your mobile number.")).toBeTruthy();
    type(/^Mobile number/, "98765");
    expect(dialog().getByText(/with all 10 digits/)).toBeTruthy();
    send();
    expect(state.sent).toEqual([]);

    type(/^Mobile number/, "98765 43210");
    send();
    expect(await screen.findByText("#1001 Bill does not print")).toBeTruthy();
    expect(state.sent).toEqual([
      {
        method: "POST",
        path: "/api/v1/account/tickets",
        body: {
          subject: "Bill does not print",
          message: "Nothing happens.",
          phone: "98765 43210",
        },
      },
    ]);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(said).toHaveBeenCalledWith("Ticket #1001 is raised. We will call you.");
  });

  it("starts from the number on their account, and keeps what was typed when refused", async () => {
    state.phone = "+91 98765 43210";
    state.refuse = "Too many requests.";
    await open();
    const phone = dialog().getByLabelText<HTMLInputElement>(/^Mobile number/);
    expect(phone.value).toBe("+91 98765 43210");
    type(/^What is the problem about/, "Slow");
    type(/^What happened/, "Every page.");
    send();
    expect(await dialog().findByText("Too many requests.")).toBeTruthy();
    expect(dialog().getByLabelText<HTMLInputElement>(/^What is the problem/).value).toBe("Slow");
  });

  it("shows what was answered", async () => {
    held = [
      TICKET,
      { ...TICKET, id: "t-2", resolvedAt: "2026-12-27T06:00:00Z", answer: "Restart it." },
    ];
    render(<SupportPage />);
    expect(await screen.findByText("Restart it.", { exact: false })).toBeTruthy();
    expect(screen.getByText("Open")).toBeTruthy();
    expect(screen.getByText("Resolved")).toBeTruthy();
  });

  it("reads a mobile number the way people write one", () => {
    for (const right of ["9876543210", "098765-43210", "+91 (98765) 43210"]) {
      expect(isMobile(right)).toBe(true);
    }
    for (const wrong of ["", "98765", "((((((((((", "call 9876543210", "1234567890123456"]) {
      expect(isMobile(wrong)).toBe(false);
    }
  });
});
