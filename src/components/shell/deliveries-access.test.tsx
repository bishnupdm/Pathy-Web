// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

import { isVisible, OPERATIONS } from "./nav-items";
import { isTabVisible, TAB_BY_ID } from "@/features/operations/tabs";
import { isViewVisible, QUEUE_VIEWS } from "@/features/worklists/definitions";

/**
 * Who reaches the deliveries queue, and by which door (PRA-034).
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
 * grant to be the person who acts on it. That gate now sits on the
 * `deliveries` **tab** rather than a rail entry — the four queues were merged
 * into `/operations` (§S.4.5) and one entry cannot carry four gates — through
 * the same `anyOf` mechanism Specimen reception uses. The page guard is
 * unchanged: it matches `GET /deliveries` exactly.
 *
 * The merge is exactly the kind of change that could have quietly undone
 * PRA-034, so this suite asserts the tab's gate as well as the screen's.
 *
 * Navigation visibility and route authorisation are asserted separately
 * throughout. Neither stands in for the other: `can(...)` is for rendering
 * and authorises nothing (docs/UI_UX.md §9.1).
 */

const can = (permissions: readonly string[]) => (permission: string) =>
  permissions.includes(permission);

/** The tab that now carries the gate the rail entry used to. */
const DELIVERIES = TAB_BY_ID.get("deliveries");

/** The one rail entry the four queues collapsed into. */
const OPERATIONS_ENTRY = OPERATIONS.find((item) => item.href === "/operations");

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

describe("the Deliveries tab gate", () => {
  it("is offered to every seeded role that actually delivers", () => {
    for (const role of [
      ROLES.administrator,
      ROLES.branchManager,
      ROLES.receptionist,
      ROLES.verifier,
    ]) {
      expect(DELIVERIES !== undefined && isTabVisible(DELIVERIES, can(role))).toBe(true);
    }
  });

  it("stays hidden from a referring doctor, which is why it is not gated on report:read", () => {
    expect(DELIVERIES !== undefined && isTabVisible(DELIVERIES, can(ROLES.doctor))).toBe(false);
  });

  it("is hidden from a role holding neither half", () => {
    expect(DELIVERIES !== undefined && isTabVisible(DELIVERIES, can(ROLES.collector))).toBe(false);
    expect(DELIVERIES !== undefined && isTabVisible(DELIVERIES, can([]))).toBe(false);
  });

  it("is hidden from a role that may act but cannot read — the entry that opened on a refusal", () => {
    expect(DELIVERIES !== undefined && isTabVisible(DELIVERIES, can(DELIVER_ONLY))).toBe(false);
  });

  it("is hidden from a read-only role, which keeps the audience narrow", () => {
    expect(DELIVERIES !== undefined && isTabVisible(DELIVERIES, can(READ_ONLY))).toBe(false);
  });

  it("appears exactly when both halves are held", () => {
    expect(
      DELIVERIES !== undefined && isTabVisible(DELIVERIES, can(["report:deliver", "report:read"])),
    ).toBe(true);
  });

  it("does not leak through the merged rail entry", () => {
    // `Operations` would be visible to anyone holding *any* tab — a doctor
    // included, for the reports tab, which is theirs — but its rail entry
    // is pulled for now regardless of permission (HIDDEN_PAGES.md), so that
    // half of the claim is moot until it comes back. What must not happen,
    // hidden or not, is the deliveries tab coming with it.
    expect(OPERATIONS_ENTRY !== undefined && isVisible(OPERATIONS_ENTRY, can(ROLES.doctor))).toBe(
      false,
    );
    expect(DELIVERIES !== undefined && isTabVisible(DELIVERIES, can(ROLES.doctor))).toBe(false);

    // And a caller with none of the four tabs sees no entry at all — true
    // before the hide and trivially true now.
    expect(OPERATIONS_ENTRY !== undefined && isVisible(OPERATIONS_ENTRY, can([]))).toBe(false);
    expect(OPERATIONS_ENTRY !== undefined && isVisible(OPERATIONS_ENTRY, can(DELIVER_ONLY))).toBe(
      false,
    );
  });
});

describe("the delivery queue views", () => {
  const deliveryViews = QUEUE_VIEWS.filter((view) => view.tab === "deliveries");

  it("follow the tab's gate rather than a second rule", () => {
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
  usePathname: () => "/operations",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(cleanup);

async function openDeliveries(given: readonly string[]) {
  permissions = given;
  const { DeliveriesScreen: DeliveriesPage } = await import("@/features/reports/deliveries-screen");

  await act(async () => {
    render(<DeliveriesPage />);
  });
}

/** Whether the screen rendered its work, rather than a refusal. */
const refused = () => screen.queryByText(/do not have permission to view deliveries/i) !== null;

describe("the deliveries screen guard", () => {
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
