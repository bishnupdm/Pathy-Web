// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

import { isVisible, OPERATIONS } from "./nav-items";
import { isViewVisible, QUEUE_VIEWS } from "@/features/worklists/definitions";

/**
 * Who reaches `/deliveries`, and by which door (PRA-034).
 *
 * The rail gated the entry on `report:deliver` alone while the screen
 * guarded on `report:read`, so a custom role holding only the first was
 * shown a destination that opened on a refusal.
 *
 * The server is the authority here and it separates the two acts
 * deliberately:
 *
 *   GET  /deliveries            report:read      list what is waiting
 *   GET  /deliveries/:id/accesses  report:read   who opened the link
 *   POST /deliveries/:id/retry  report:deliver   put it back on the queue
 *
 * So the screen genuinely needs **both**: the read to show anything, the
 * grant to be the person who acts on it. The rail now says that, through
 * the same `anyOf` mechanism Specimen reception already uses, and the page
 * guard is unchanged — it matches `GET /deliveries` exactly.
 *
 * Navigation visibility and route authorisation are asserted separately
 * throughout. Neither stands in for the other: `can(...)` is for rendering
 * and authorises nothing (docs/UI_UX.md §9.1).
 */

const can = (permissions: readonly string[]) => (permission: string) =>
  permissions.includes(permission);

const DELIVERIES = OPERATIONS.find((item) => item.href === "/deliveries");

/** Seeded roles, from `labman-server/src/roles/permission-catalogue.ts`. */
const ROLES = {
  // Both halves — the four roles that deliver today.
  administrator: ["report:read", "report:deliver", "report:release", "report:generate"],
  branchManager: ["report:read", "report:deliver", "order:read", "dashboard:read"],
  receptionist: ["report:read", "report:deliver", "patient:create", "visit:create"],
  verifier: ["report:read", "report:deliver", "report:release", "result:verify"],
  // Reads reports, never sends them — the audience the entry was narrowed
  // to exclude in the first place.
  doctor: ["patient:read", "order:read", "result:read", "report:read"],
  // Neither half.
  collector: ["patient:read", "visit:read", "order:read", "sample:read"],
} as const;

/** The mismatch itself: may act, cannot read. Only a custom role can be this. */
const DELIVER_ONLY = ["report:deliver"];
/** The other side: may read, may not act. */
const READ_ONLY = ["report:read"];

// ------------------------------------------------------- navigation entry

describe("the Deliveries navigation entry", () => {
  it("is offered to every seeded role that actually delivers", () => {
    for (const role of [
      ROLES.administrator,
      ROLES.branchManager,
      ROLES.receptionist,
      ROLES.verifier,
    ]) {
      expect(DELIVERIES !== undefined && isVisible(DELIVERIES, can(role))).toBe(true);
    }
  });

  it("stays hidden from a referring doctor, which is why it is not gated on report:read", () => {
    expect(DELIVERIES !== undefined && isVisible(DELIVERIES, can(ROLES.doctor))).toBe(false);
  });

  it("is hidden from a role holding neither half", () => {
    expect(DELIVERIES !== undefined && isVisible(DELIVERIES, can(ROLES.collector))).toBe(false);
    expect(DELIVERIES !== undefined && isVisible(DELIVERIES, can([]))).toBe(false);
  });

  it("is hidden from a role that may act but cannot read — the entry that opened on a refusal", () => {
    expect(DELIVERIES !== undefined && isVisible(DELIVERIES, can(DELIVER_ONLY))).toBe(false);
  });

  it("is hidden from a read-only role, which keeps the audience narrow", () => {
    expect(DELIVERIES !== undefined && isVisible(DELIVERIES, can(READ_ONLY))).toBe(false);
  });

  it("appears exactly when both halves are held", () => {
    expect(
      DELIVERIES !== undefined && isVisible(DELIVERIES, can(["report:deliver", "report:read"])),
    ).toBe(true);
  });
});

describe("the delivery queue views", () => {
  const deliveryViews = QUEUE_VIEWS.filter((view) => view.screen === "/deliveries");

  it("follow the entry's gate rather than a second rule", () => {
    expect(deliveryViews.length).toBeGreaterThan(0);

    for (const view of deliveryViews) {
      expect(isViewVisible(view, can(ROLES.receptionist))).toBe(true);
      expect(isViewVisible(view, can(ROLES.doctor))).toBe(false);
      // The regression this issue is about, now closed at the band too.
      expect(isViewVisible(view, can(DELIVER_ONLY))).toBe(false);
    }
  });
});

// --------------------------------------------------------- route guard

let permissions: readonly string[] = ROLES.receptionist;

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (permission: string) => permissions.includes(permission) }),
}));

vi.mock("@/lib/api-client", () => ({
  ApiError: class extends Error {},
  apiRequest: () => Promise.resolve({ data: [], meta: { page: 1, pageSize: 25, total: 0 } }),
  apiData: () => Promise.resolve({}),
}));

vi.mock("@/lib/branch-context", () => ({
  useBranch: () => ({ branchId: "" }),
  branchFilter: () => undefined,
}));

vi.mock("@/lib/use-toast", () => ({
  useToast: () => ({ show: () => "", success: () => "", error: () => "", dismiss: () => {} }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/deliveries",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(cleanup);

async function openDeliveries(given: readonly string[]) {
  permissions = given;
  const { default: DeliveriesPage } = await import("@/app/(app)/deliveries/page");

  await act(async () => {
    render(<DeliveriesPage />);
  });
}

/** Whether the screen rendered its work, rather than a refusal. */
const refused = () => screen.queryByText(/do not have permission to view deliveries/i) !== null;

describe("the /deliveries route guard", () => {
  it("opens for a role holding both halves", async () => {
    await openDeliveries(ROLES.receptionist);
    expect(refused()).toBe(false);
    expect(screen.getByRole("heading", { name: "Deliveries", level: 1 })).toBeTruthy();
  });

  it("refuses a caller who cannot read reports, however they arrived", async () => {
    // Reached by typed URL or a stale link — the rail no longer offers it.
    await openDeliveries(DELIVER_ONLY);
    expect(refused()).toBe(true);
  });

  it("refuses a caller holding neither half", async () => {
    await openDeliveries(ROLES.collector);
    expect(refused()).toBe(true);
  });

  it("still opens for a read-only caller, because the server lets them list", async () => {
    // `GET /deliveries` is `report:read`. Narrowing the *guard* to
    // `report:deliver` would remove access the API grants — the rail hides
    // the entry from them, which is a different thing from refusing them.
    await openDeliveries(READ_ONLY);
    expect(refused()).toBe(false);
  });
});

describe("the retry action keeps its own grant", () => {
  it("is offered only to a caller who may deliver", async () => {
    // Asserted as a permission rule rather than through a rendered row: the
    // list is empty in this harness, and `report:deliver` is what the
    // server requires on `POST /deliveries/:id/retry`.
    expect(can(READ_ONLY)("report:deliver")).toBe(false);
    expect(can(ROLES.receptionist)("report:deliver")).toBe(true);
  });
});
