// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { queryClient } from "@/lib/query-client";
import type { ChannelOffer } from "./delivery-types";
import { SendReport } from "./send-report";
import type { Report } from "./types";

/**
 * What the two send buttons offer, and what they put on the wire.
 *
 * The channel is asserted on the request itself: pressing Counter once posted
 * `{}`, and nothing on the screen could have shown it.
 */

const toast = { success: vi.fn() };
vi.mock("@/lib/use-toast", () => ({ useToast: () => toast }));

const posts: { path: string; body?: unknown }[] = [];
let offers: ChannelOffer[] = [];
let refusal: Error | null = null;

vi.mock("@/lib/api-client", () => ({
  ApiError: class extends Error {},
  apiRequest: () => Promise.resolve({ data: offers }),
  apiData: (path: string, options?: { body?: unknown }) => {
    posts.push({ path, body: options?.body });
    return refusal
      ? Promise.reject(refusal)
      : Promise.resolve({ phone: "919812345678", text: "Your report & link" });
  },
}));

const permissions = { current: [] as string[] };
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (permission: string) => permissions.current.includes(permission) }),
}));

const report = {
  id: "r1",
  reportNumber: "R2600004",
  patientId: "p1",
  status: "RELEASED",
} as Report;

const offer = (channel: ChannelOffer["channel"], over: Partial<ChannelOffer> = {}) => ({
  channel,
  available: true,
  reason: null,
  destination: null,
  ...over,
});
const byHand = { available: true, reason: null, onPatient: false };
const whatsapp = (over: Partial<ChannelOffer> = {}) =>
  offer("WHATSAPP", { available: false, reason: "Not configured.", byHand, ...over });

const onError = vi.fn();

async function open(menu: "Send report" | "WhatsApp") {
  render(<SendReport report={report} onError={onError} />);
  const button = await screen.findByRole("button", { name: menu });
  await waitFor(() => {
    expect(button.hasAttribute("disabled")).toBe(false);
  });
  await userEvent.click(button);
}
const choose = (name: RegExp) => userEvent.click(screen.getByRole("menuitem", { name }));

beforeEach(() => {
  posts.length = 0;
  refusal = null;
  offers = [offer("COUNTER"), offer("EMAIL", { destination: "rohit@example.com" }), whatsapp()];
  permissions.current = ["report:deliver", "patient:read"];
});

afterEach(() => {
  cleanup();
  queryClient.clear();
  vi.restoreAllMocks();
  onError.mockReset();
  toast.success.mockReset();
});

describe("Send report", () => {
  it.each([
    [/counter/i, "COUNTER"],
    [/email/i, "EMAIL"],
  ])("sends the channel that was chosen: %s", async (name, channel) => {
    await open("Send report");
    await choose(name);
    // The channel and nothing else: the server decides where it goes.
    expect(posts).toEqual([{ path: "/api/v1/reports/r1/deliveries", body: { channel } }]);
  });

  it("leaves email out where this patient cannot have it", async () => {
    offers = [offer("COUNTER"), offer("EMAIL", { available: false }), whatsapp()];
    await open("Send report");
    expect(screen.getAllByRole("menuitem")).toHaveLength(1);
  });

  it("is not there for an unreleased report, or without the permission", () => {
    render(<SendReport report={{ ...report, status: "AMENDED" }} onError={onError} />);
    permissions.current = [];
    render(<SendReport report={report} onError={onError} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("WhatsApp", () => {
  it("opens the message in WhatsApp Web, in a tab the click itself opened", async () => {
    const tab = { opener: {}, location: { href: "" }, close: vi.fn() };
    const opened = vi.spyOn(window, "open").mockImplementation(() => {
      // Before the server is asked, or the browser would block it.
      expect(posts).toHaveLength(0);
      return tab as unknown as Window;
    });
    await open("WhatsApp");
    await choose(/web/i);

    expect(opened).toHaveBeenCalledTimes(1);
    expect(posts[0]?.path).toBe("/api/v1/reports/r1/whatsapp-message");
    await waitFor(() => {
      expect(tab.location.href).toBe(
        "https://web.whatsapp.com/send?phone=919812345678&text=Your%20report%20%26%20link",
      );
    });
    expect(tab.opener).toBeNull();
  });

  it("opens the app in place, with no tab left behind", async () => {
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    await open("WhatsApp");
    await choose(/app on this device/i);
    await waitFor(() => {
      expect(opened.mock.calls).toEqual([
        ["whatsapp://send?phone=919812345678&text=Your%20report%20%26%20link", "_self"],
      ]);
    });
  });

  it("records nothing when the browser blocks the tab", async () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    await open("WhatsApp");
    await choose(/web/i);
    expect(posts).toHaveLength(0);
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("blocked"));
  });

  it("closes the empty tab when the server refuses", async () => {
    const tab = { opener: {}, location: { href: "" }, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    refusal = new Error("lost");
    await open("WhatsApp");
    await choose(/web/i);
    await waitFor(() => {
      expect(tab.close).toHaveBeenCalled();
    });
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("says why it cannot, and where to put it right", async () => {
    const reason = "This patient has not consented to WhatsApp.";
    offers = [
      offer("COUNTER"),
      whatsapp({ byHand: { available: false, reason, onPatient: true } }),
    ];
    await open("WhatsApp");
    expect(screen.getByText(reason)).toBeDefined();
    const items = screen.getAllByRole("menuitem");
    expect(items.map((item) => item.getAttribute("href"))).toEqual(["/patients/p1"]);
  });

  it("does not send anybody to the patient for what is missing from the system", async () => {
    const reason = "Reports have no web address yet.";
    offers = [
      offer("COUNTER"),
      whatsapp({ byHand: { available: false, reason, onPatient: false } }),
    ];
    await open("WhatsApp");
    expect(screen.getByText("WhatsApp is not set up yet")).toBeDefined();
    expect(screen.getByText(reason)).toBeDefined();
    expect(screen.queryByRole("menuitem")).toBeNull();
  });
});
