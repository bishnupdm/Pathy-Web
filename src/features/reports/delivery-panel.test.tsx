// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { queryClient } from "@/lib/query-client";
import { DeliveryHistory } from "./delivery-panel";
import { deliverySummary } from "./delivery-types";
import type { Delivery } from "./delivery-types";
import type { Report } from "./types";

vi.mock("@/lib/use-toast", () => ({ useToast: () => ({ success: vi.fn() }) }));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ can: () => true }) }));

const posts: string[] = [];
let sent: Partial<Delivery>[] = [];

vi.mock("@/lib/api-client", () => ({
  ApiError: class extends Error {},
  apiRequest: () => Promise.resolve({ data: sent }),
  apiData: (path: string) => {
    posts.push(path);
    return Promise.resolve({});
  },
}));

afterEach(() => {
  cleanup();
  queryClient.clear();
  posts.length = 0;
});

describe("what has been sent", () => {
  const report = { id: "r1", reportNumber: "R2600004" } as Report;

  it("retries the one that failed, and offers it for nothing else", async () => {
    sent = [
      { id: "d1", channel: "EMAIL", status: "FAILED", failureReason: "Mailbox unavailable" },
      { id: "d2", channel: "COUNTER", status: "SENT" },
    ];
    render(<DeliveryHistory report={report} />);

    expect(await screen.findByText("Mailbox unavailable")).toBeDefined();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(posts).toEqual(["/api/v1/deliveries/d1/retry"]);
  });

  it("says so when nothing has", async () => {
    sent = [];
    render(<DeliveryHistory report={report} />);
    expect(await screen.findByText("This report has not been sent yet.")).toBeDefined();
  });
});

describe("where a delivery stands", () => {
  const delivery = (over: Partial<Delivery>): Delivery =>
    ({
      reportVersionId: "v1",
      channel: "EMAIL",
      status: "SENT",
      createdAt: "2026-12-20T12:00:00.000Z",
      ...over,
    }) as Delivery;

  it("does not count the original as sending its correction", () => {
    expect(deliverySummary([delivery({})], "v1")).toMatchObject({ sent: true });
    expect(deliverySummary([delivery({})], "v2")).toEqual({
      text: "Not sent yet",
      failed: false,
      sent: false,
    });
  });

  it("states the latest attempt, whatever order they arrive in", () => {
    const failed = delivery({ status: "FAILED", createdAt: "2026-12-20T13:00:00.000Z" });
    expect(deliverySummary([delivery({}), failed], "v1")).toEqual({
      text: "Email failed",
      failed: true,
      sent: false,
    });
    expect(deliverySummary([failed, delivery({})], "v1").text).toBe("Email failed");
  });
});
