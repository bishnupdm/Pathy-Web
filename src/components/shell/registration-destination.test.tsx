// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { registrationDestination } from "./nav-items";

/**
 * Where "Register a patient" goes (PRA-030).
 *
 * The dashboard's quick actions and the command palette both offer that
 * phrase, and both sent everybody to `/patients` — the first step of the
 * five-page path `/registration` was built to replace. `landingPath` was
 * the only thing routing anyone to the workspace.
 *
 * Three properties:
 *
 * 1. Someone the rail would offer Registration to reaches `/registration`
 *    from **both** shortcuts.
 * 2. Someone holding `patient:create` **without** `visit:create` still
 *    reaches `/patients` — the workspace opens a visit as well as
 *    registering, which is what the entry's `anyOf` already says.
 * 3. Visibility is unchanged. The action is still gated on `patient:create`
 *    alone, so nobody gains an action they did not have.
 *
 * The permission sets are copies of `DEFAULT_ROLES` in
 * `labman-server/src/roles/permission-catalogue.ts` — fixtures for "a
 * plausible laboratory", not a contract. The rule reads permissions, never
 * a role name, so a laboratory that re-cuts its roles still resolves
 * correctly.
 */

const can = (permissions: readonly string[]) => (permission: string) =>
  permissions.includes(permission);

/** The seeded Receptionist: holds both `patient:create` and `visit:create`. */
const RECEPTIONIST = [
  "masterdata:read",
  "doctor:read",
  "patient:create",
  "patient:read",
  "patient:update",
  "visit:create",
  "visit:read",
  "visit:update",
  "order:create",
  "order:read",
  "billing:read",
  "billing:create",
  "payment:read",
  "payment:create",
  "report:read",
  "report:deliver",
];

/** May register a person, may not open their attendance. */
const REGISTRAR_ONLY = ["patient:read", "patient:create"];

/** Holds neither — the seeded Sample Collector's shape. */
const NO_REGISTRATION = ["patient:read", "visit:read", "order:read", "sample:read"];

describe("registrationDestination", () => {
  it("sends a caller the rail would offer Registration to, to the workspace", () => {
    expect(registrationDestination(can(RECEPTIONIST))).toBe("/registration");
  });

  it("needs both halves — registering a patient alone is not enough", () => {
    expect(registrationDestination(can(REGISTRAR_ONLY))).toBe("/patients");
    expect(registrationDestination(can(["patient:create", "patient:read"]))).toBe("/patients");
  });

  it("falls back for a caller who may not register at all", () => {
    expect(registrationDestination(can(NO_REGISTRATION))).toBe("/patients");
    expect(registrationDestination(can([]))).toBe("/patients");
  });

  it("agrees with the rail, which is the point of reading its entry", async () => {
    const { isVisible, OPERATIONS } = await import("./nav-items");
    const entry = OPERATIONS.find((item) => item.href === "/registration");

    for (const permissions of [RECEPTIONIST, REGISTRAR_ONLY, NO_REGISTRATION, []]) {
      const visible = entry !== undefined && isVisible(entry, can(permissions));
      expect(registrationDestination(can(permissions))).toBe(
        visible ? "/registration" : "/patients",
      );
    }
  });
});

// ------------------------------------------------- dashboard quick actions

let permissions: readonly string[] = RECEPTIONIST;

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (permission: string) => permissions.includes(permission) }),
}));

vi.mock("@/lib/api-client", () => ({
  ApiError: class extends Error {},
  apiRequest: () => Promise.resolve({ data: [] }),
  apiData: () => Promise.resolve({}),
}));

vi.mock("@/lib/branch-context", () => ({
  useBranch: () => ({ branchId: "" }),
  branchFilter: () => undefined,
}));

/** Every route the palette actually navigated to. */
const pushed: string[] = [];

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: (href: string) => pushed.push(href),
    replace: vi.fn(),
  }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  cleanup();
  pushed.length = 0;
});

async function renderQuickActions(given: readonly string[]) {
  permissions = given;
  const { QuickActions } = await import("@/features/dashboard/quick-actions");
  render(<QuickActions />);
}

/** The `href` of the quick action carrying this label, or null if absent. */
function quickActionHref(label: string): string | null {
  const link = screen.queryByRole("link", { name: new RegExp(label) });
  return link?.getAttribute("href") ?? null;
}

describe("dashboard quick actions", () => {
  it("takes a receptionist to the registration workspace", async () => {
    await renderQuickActions(RECEPTIONIST);
    expect(quickActionHref("Register a patient")).toBe("/registration");
  });

  it("takes someone who cannot open a visit to the patient list", async () => {
    await renderQuickActions(REGISTRAR_ONLY);
    expect(quickActionHref("Register a patient")).toBe("/patients");
  });

  it("offers nothing to register to a caller without `patient:create`", async () => {
    await renderQuickActions(NO_REGISTRATION);
    expect(quickActionHref("Register a patient")).toBeNull();
  });

  it("leaves the other quick actions where they were", async () => {
    await renderQuickActions(RECEPTIONIST.concat(["sample:read", "result:read"]));
    expect(quickActionHref("Print sample labels")).toBe("/samples/labels");
    expect(quickActionHref("Open the laboratory worklist")).toBe("/worklist");
  });
});

// ------------------------------------------------------- command palette

async function renderPalette(given: readonly string[]) {
  permissions = given;
  const { CommandPalette } = await import("./command-palette");
  render(<CommandPalette open onClose={() => {}} />);
}

/**
 * The palette's rows are buttons that push a route rather than anchors, so
 * the destination is asserted through the router — what it actually
 * navigated to, not what it is labelled.
 */
function paletteRow(label: string) {
  const dialog = within(screen.getByRole("dialog"));
  return dialog.queryByRole("button", { name: label });
}

/** Activates the command of this name and returns where it went. */
async function follow(label: string): Promise<string | null> {
  const row = paletteRow(label);
  if (row === null) return null;
  await userEvent.click(row);
  return pushed.at(-1) ?? null;
}

describe("command palette commands", () => {
  it("takes a receptionist to the registration workspace", async () => {
    await renderPalette(RECEPTIONIST);
    expect(await follow("Register a patient")).toBe("/registration");
  });

  it("takes someone who cannot open a visit to the patient list", async () => {
    await renderPalette(REGISTRAR_ONLY);
    expect(await follow("Register a patient")).toBe("/patients");
  });

  it("offers no register command to a caller without `patient:create`", async () => {
    await renderPalette(NO_REGISTRATION);
    expect(paletteRow("Register a patient")).toBeNull();
    expect(pushed).toEqual([]);
  });

  it("leaves the other commands navigating where they always did", async () => {
    await renderPalette(RECEPTIONIST.concat(["sample:read", "result:read", "billing:read"]));

    expect(await follow("Open today's visits")).toBe("/visits");
    cleanup();
    await renderPalette(RECEPTIONIST.concat(["sample:read", "result:read", "billing:read"]));
    expect(await follow("Open the laboratory worklist")).toBe("/worklist");
    cleanup();
    await renderPalette(RECEPTIONIST.concat(["sample:read", "result:read", "billing:read"]));
    expect(await follow("Open the collection worklist")).toBe("/samples");
    cleanup();
    await renderPalette(RECEPTIONIST.concat(["sample:read", "result:read", "billing:read"]));
    expect(await follow("Print sample labels")).toBe("/samples/labels");
    cleanup();
    await renderPalette(RECEPTIONIST.concat(["sample:read", "result:read", "billing:read"]));
    expect(await follow("Open the billing ledger")).toBe("/billing");
  });
});
