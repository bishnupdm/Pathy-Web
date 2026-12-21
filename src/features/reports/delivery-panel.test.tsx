// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { DeliveryPanel } from "./delivery-panel";
import type { ChannelOffer } from "./delivery-types";
import type { Report } from "./types";

/**
 * What the delivery panel actually puts on the wire.
 *
 * ## Why this test exists
 *
 * It was reported from a live branch: pressing **Counter** answered 400
 * with *"channel must be one of the following values: COUNTER, EMAIL,
 * WHATSAPP"* against a request body of `{}`. One shared `act()` helper
 * posted an empty body for every caller, so `send` built the right path,
 * labelled the right button, wrote the right toast — and dropped the only
 * field the request carries. All three channels were broken identically;
 * Counter was simply the one somebody pressed.
 *
 * Nothing on the screen could have shown it. The panel renders from the
 * offers endpoint, which was fine, and the failure was in a sibling call.
 * So the assertion has to be on the request itself, which is what this
 * file does and the only thing it does.
 *
 * `report-deliveries` on the server side is held to account by
 * `test/delivery.spec.ts`; this is the half that sends.
 */

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), dismiss: vi.fn() };
vi.mock("@/lib/use-toast", () => ({ useToast: () => toast }));

interface Sent {
  path: string;
  method?: string;
  body?: unknown;
}

const sent: Sent[] = [];
let offers: ChannelOffer[] = [];

/**
 * The whole client is replaced rather than spread over the real one, for
 * the reason `reports.test.tsx` gives: importing it for real pulls in
 * `config/env`, which refuses to load without `NEXT_PUBLIC_API_URL`.
 */
vi.mock("@/lib/api-client", () => ({
  ApiError: class extends Error {},
  apiData: (path: string, options?: { method?: string; body?: unknown }) => {
    sent.push({ path, method: options?.method, body: options?.body });
    if (path.includes("delivery-channels")) return Promise.resolve(offers);
    // Both the history GET and the send POST live at `…/deliveries`; the
    // panel ignores the POST's body, so one answer serves both.
    return Promise.resolve([]);
  },
}));

const permissions = { current: ["report:read", "report:deliver"] };
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (permission: string) => permissions.current.includes(permission) }),
}));

const report: Report = {
  id: "report-1",
  reportNumber: "REP-2026-000004",
  branchId: "branch-1",
  patientId: "patient-1",
  orderId: "order-1",
  status: "RELEASED",
  currentVersionId: "version-1",
  currentVersionNumber: 1,
  releasedAt: "2026-12-20T12:00:00.000Z",
  createdAt: "2026-12-20T11:00:00.000Z",
  updatedAt: "2026-12-20T12:00:00.000Z",
};

const offer = (
  channel: ChannelOffer["channel"],
  over: Partial<ChannelOffer> = {},
): ChannelOffer => ({
  channel,
  available: true,
  reason: null,
  destination: null,
  ...over,
});

/** The sends only — the two GETs the panel opens with are not the subject. */
const posts = () => sent.filter((call) => call.method === "POST");

describe("sending a released report", () => {
  beforeEach(() => {
    sent.length = 0;
    offers = [offer("COUNTER"), offer("EMAIL", { destination: "rohit@example.com" })];
    permissions.current = ["report:read", "report:deliver"];
  });

  afterEach(cleanup);

  it("names the channel in the body, which is the whole payload", async () => {
    render(<DeliveryPanel report={report} />);

    const button = await screen.findByRole("button", { name: /counter/i });
    await userEvent.click(button);

    await waitFor(() => {
      expect(posts()).toHaveLength(1);
    });

    const [send] = posts();
    expect(send?.path).toBe("/api/v1/reports/report-1/deliveries");
    // The defect, in one assertion: this was `{}`, and the server's
    // `CreateDeliveryDto.channel` is not optional.
    expect(send?.body).toEqual({ channel: "COUNTER" });
  });

  it("sends the channel that was pressed, not the first one offered", async () => {
    render(<DeliveryPanel report={report} />);

    const button = await screen.findByRole("button", { name: /email/i });
    await userEvent.click(button);

    await waitFor(() => {
      expect(posts()).toHaveLength(1);
    });

    // A helper that took the channel only for its label and its path would
    // pass the case above and fail this one.
    expect(posts()[0]?.body).toEqual({ channel: "EMAIL" });
  });

  it("does not send the destination, even when the offer shows one", async () => {
    render(<DeliveryPanel report={report} />);

    await userEvent.click(await screen.findByRole("button", { name: /email/i }));

    await waitFor(() => {
      expect(posts()).toHaveLength(1);
    });

    // The server resolves the destination from the patient, so a screen
    // cannot deliver somewhere the record does not say (`CreateDeliveryDto`
    // declines it outright).
    expect(posts()[0]?.body).not.toHaveProperty("destination");
  });

  it("offers nothing to send with when the report is not released", async () => {
    // `GENERATED` is the real pre-release state — there is no `DRAFT`
    // report. A document exists; it has not been authorised to leave.
    render(<DeliveryPanel report={{ ...report, status: "GENERATED", releasedAt: null }} />);

    await waitFor(() => {
      expect(screen.getByText(/has not been released/i)).toBeDefined();
    });

    expect(posts()).toHaveLength(0);
  });
});
