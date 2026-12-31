// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

import { EnterResultsLink } from "./enter-results-link";
import type { Order, OrderItem } from "@/features/orders/types";

/**
 * Where "Enter results" goes, from whichever screen offered it.
 *
 * It never goes to an order screen: §V withdrew those from the operational
 * path, so every case below lands on a result sheet or renders nothing.
 *
 * This is one component precisely so the bill, the report and anything
 * else naming an order cannot disagree about which sheet opens — so the
 * decision is worth pinning down here rather than in each caller.
 *
 * Four ways it can be quietly wrong, and each has a case below: it can open
 * a test nobody chose, it can say "Enter" where nothing can be entered, it
 * can count a package charge or a withdrawn line as work, and it can offer
 * a route to somebody the server will refuse.
 */

const permissions = { current: [] as string[] };

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (permission: string) => permissions.current.includes(permission) }),
}));

afterEach(() => {
  cleanup();
  permissions.current = [];
});

function item(overrides: Partial<OrderItem> = {}): OrderItem {
  return {
    id: "item-1",
    testId: "test-1",
    packageId: null,
    price: "400.00",
    discount: "0.00",
    netAmount: "400.00",
    status: "PENDING",
    test: { id: "test-1", name: "Liver Panel", code: "LFT", resultType: "QUANTITATIVE" },
    package: null,
    ...overrides,
  };
}

function order(items: OrderItem[]): Order {
  return {
    id: "order-1",
    orderNumber: "ORD-0001",
    branchId: "branch-1",
    patientId: "patient-1",
    visitId: "visit-1",
    status: "CONFIRMED",
    priority: "ROUTINE",
    totalAmount: "400.00",
    discountAmount: "0.00",
    netAmount: "400.00",
    version: 1,
    createdAt: "2026-12-20T12:00:00.000Z",
    items,
  };
}

const link = () => screen.queryByRole("link");

/** The link's href, or null when there is no link at all. */
const href = () => link()?.getAttribute("href") ?? null;

/** The link's text, flattened — the icon is `aria-hidden` and contributes none. */
const text = () => link()?.textContent ?? "";

describe("one outstanding line", () => {
  it("opens that line's own sheet, in its own discipline", () => {
    permissions.current = ["result:enter"];
    render(
      <EnterResultsLink
        order={order([
          item({ id: "micro-1", test: { ...item().test!, resultType: "MICROBIOLOGY" } }),
        ])}
      />,
    );

    // Through `resultHref`, which is the one place a discipline maps to a
    // screen. A quantitative sheet would show a culture as a grid of
    // parameters it does not have.
    expect(href()).toBe("/results/micro-1/microbiology");
    expect(text()).toContain("Enter results");
  });

  it("does not count the line it has to open, because the click says it", () => {
    permissions.current = ["result:enter"];
    render(<EnterResultsLink order={order([item()])} />);

    expect(text()).not.toContain("(1)");
  });
});

describe("several outstanding lines", () => {
  it("opens the first of them, with the rest a click away on the sheet", () => {
    permissions.current = ["result:enter"];
    render(<EnterResultsLink order={order([item(), item({ id: "item-2", testId: "test-2" })])} />);

    // It used to open the order screen so the lines could be picked from a
    // list. §V withdrew those screens, and `SheetTests` puts the
    // registration's tests on the sheet this lands on.
    expect(href()).toBe("/results/item-1");
    expect(text()).toContain("(2)");
  });

  it("counts only what is outstanding, not every line on the order", () => {
    permissions.current = ["result:enter"];
    render(
      <EnterResultsLink
        order={order([
          item({ status: "COMPLETED" }),
          item({ id: "item-2", testId: "test-2" }),
          item({ id: "item-3", testId: "test-3" }),
        ])}
      />,
    );

    expect(text()).toContain("(2)");
  });

  it("skips the reported line and opens the one that is not", () => {
    permissions.current = ["result:enter"];
    render(
      <EnterResultsLink
        order={order([item({ status: "COMPLETED" }), item({ id: "item-2", testId: "test-2" })])}
      />,
    );

    expect(href()).toBe("/results/item-2");
  });
});

describe("a finished order", () => {
  it("says View, not Enter — the verb has changed and so has the screen", () => {
    permissions.current = ["result:read"];
    render(<EnterResultsLink order={order([item({ status: "COMPLETED" })])} />);

    expect(text()).toContain("View results");
    expect(href()).toBe("/results/item-1");
  });

  it("needs only result:read for that, never result:enter", () => {
    permissions.current = ["result:enter"];
    render(<EnterResultsLink order={order([item({ status: "COMPLETED" })])} />);

    // Holding the write grant and not the read one is unusual, and the
    // point is that the two conditions are separate rather than one.
    expect(link()).toBeNull();
  });
});

describe("where it is what comes next", () => {
  const next = (items: OrderItem[]) =>
    render(<EnterResultsLink order={order(items)} variant="primary" />);
  const isColoured = () => link()?.classList.contains("bg-primary") ?? false;
  const isShaking = () => link()?.classList.contains("nudge") ?? false;
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

  beforeEach(() => {
    vi.useFakeTimers();
    permissions.current = ["result:enter", "result:read"];
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is coloured, and shakes soon after the screen opens and again after a wait", () => {
    next([item()]);
    expect(isColoured()).toBe(true);
    expect(isShaking()).toBe(false);

    wait(700);
    expect(isShaking()).toBe(true);
    // jsdom knows only this name for it.
    fireEvent(link()!, new Event("webkitAnimationEnd", { bubbles: true }));
    expect(isShaking()).toBe(false);

    wait(3900);
    expect(isShaking()).toBe(false);
    wait(100);
    expect(isShaking()).toBe(true);
  });

  it("is quiet once there is nothing to enter", () => {
    next([item({ status: "COMPLETED" })]);
    wait(10_000);
    expect(text()).toContain("View results");
    expect(isColoured()).toBe(false);
    expect(isShaking()).toBe(false);
  });

  it("neither colours nor shakes beside another main button", () => {
    render(<EnterResultsLink order={order([item()])} />);
    wait(10_000);
    expect(isColoured()).toBe(false);
    expect(isShaking()).toBe(false);
  });
});

describe("what it refuses to render", () => {
  it("offers nothing on an order of package charges — money is not a finding", () => {
    permissions.current = ["result:enter", "result:read"];
    render(
      <EnterResultsLink
        order={order([
          item({
            testId: null,
            test: null,
            packageId: "pkg-1",
            package: { id: "pkg-1", name: "Health Check", code: "HC" },
          }),
        ])}
      />,
    );

    expect(link()).toBeNull();
  });

  it("offers nothing when every line has been withdrawn", () => {
    permissions.current = ["result:enter", "result:read"];
    render(<EnterResultsLink order={order([item({ status: "CANCELLED" })])} />);

    expect(link()).toBeNull();
  });

  it("is omitted, never disabled, for a caller holding no result grant", () => {
    permissions.current = ["billing:read", "payment:create"];
    render(<EnterResultsLink order={order([item()])} />);

    // A disabled control invites somebody to find out why, and the answer
    // is always "ask an administrator" (PRA-034).
    expect(link()).toBeNull();
  });

  it("renders nothing while the order is still unknown", () => {
    permissions.current = ["result:enter"];
    render(<EnterResultsLink order={null} />);

    expect(link()).toBeNull();
  });
});
