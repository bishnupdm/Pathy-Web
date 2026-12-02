import { describe, expect, it } from "vitest";

import { landingPath } from "./landing";
import { isVisible, NAV_GROUPS } from "./nav-items";

/**
 * Where a signed-in user starts — docs/UI_UX.md §4.2.1.
 *
 * Three properties, and the second is the one the bug was:
 *
 * 1. Each of the eight default roles lands on the screen it works in.
 * 2. **Nobody is ever landed on a screen they cannot open.** Asserted over
 *    every role *and* over every single-permission session, rather than
 *    only on the cases named below — a destination that refuses the person
 *    who arrives is worse than no destination, because they have no way to
 *    know what they were supposed to see.
 * 3. There is no loop: a caller without `dashboard:read` is never sent to
 *    `/dashboard`, which is where they are being sent *from*.
 *
 * The role permission sets are copies of `DEFAULT_ROLES` in
 * `labman-server/src/roles/permission-catalogue.ts`. They are fixtures for
 * "a plausible laboratory", not a contract — the landing rule reads
 * permissions, never a role name, so a laboratory that renames or re-cuts
 * every one of these still lands correctly.
 */

const can = (permissions: readonly string[]) => (permission: string) =>
  permissions.includes(permission);

const ROLES = {
  administrator: [
    "branch:read",
    "branch:manage",
    "user:read",
    "user:manage",
    "role:read",
    "role:manage",
    "masterdata:read",
    "masterdata:manage",
    "doctor:read",
    "patient:read",
    "patient:create",
    "visit:read",
    "visit:create",
    "order:read",
    "order:create",
    "sample:read",
    "sample:collect",
    "sample:receive",
    "sample:reject",
    "result:read",
    "result:enter",
    "result:submit",
    "result:verify",
    "report:read",
    "report:generate",
    "report:release",
    "report:deliver",
    "billing:read",
    "billing:create",
    "payment:read",
    "payment:create",
    "dashboard:read",
  ],
  branchManager: [
    "branch:read",
    "user:read",
    "masterdata:read",
    "doctor:read",
    "patient:read",
    "visit:read",
    "order:read",
    "sample:read",
    "result:read",
    "report:read",
    "report:deliver",
    "billing:read",
    "payment:read",
    "dashboard:read",
  ],
  receptionist: [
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
  ],
  collector: [
    "patient:read",
    "visit:read",
    "order:read",
    "sample:read",
    "sample:collect",
    "sample:reject",
  ],
  technician: [
    "masterdata:read",
    "patient:read",
    "order:read",
    "sample:read",
    "sample:receive",
    "sample:reject",
    "result:read",
    "result:enter",
    "result:submit",
  ],
  verifier: [
    "masterdata:read",
    "patient:read",
    "order:read",
    "sample:read",
    "result:read",
    "result:verify",
    "report:read",
    "report:generate",
    "report:release",
    "report:deliver",
  ],
  accountant: [
    "patient:read",
    "order:read",
    "billing:read",
    "billing:create",
    "payment:read",
    "payment:refund",
    "payment:create",
    "dashboard:read",
  ],
  doctor: ["patient:read", "order:read", "result:read", "report:read"],
} as const;

/** Every permission code any nav entry mentions, for the sweep below. */
const NAV_PERMISSIONS = [
  ...new Set(
    NAV_GROUPS.flatMap((group) =>
      group.items.flatMap((item) => [item.permission, ...(item.anyOf ?? [])]),
    ),
  ),
];

/** The nav entry at a route, so a destination can be re-checked. */
function entryAt(href: string) {
  const entry = NAV_GROUPS.flatMap((group) => [...group.items]).find((item) => item.href === href);
  expect(entry, `${href} is not a navigation entry`).toBeDefined();
  return entry;
}

describe("landingPath", () => {
  it("opens the dashboard for whoever may read it", () => {
    expect(landingPath(can(ROLES.administrator))).toBe("/dashboard");
    expect(landingPath(can(ROLES.branchManager))).toBe("/dashboard");
    // An accountant holds `dashboard:read` too: the figure they care about
    // is on it, so they are not sent past it to the ledger.
    expect(landingPath(can(ROLES.accountant))).toBe("/dashboard");
  });

  it("sends each role without a dashboard grant to the work it does", () => {
    // UI-13 built the registration workspace, so a receptionist's work is
    // no longer "the patient list" — it is the screen the whole
    // register-order-bill path happens on.
    expect(landingPath(can(ROLES.receptionist))).toBe("/registration");
    expect(landingPath(can(ROLES.collector))).toBe("/samples");
    expect(landingPath(can(ROLES.technician))).toBe("/worklist");
    expect(landingPath(can(ROLES.verifier))).toBe("/worklist");
  });

  it("starts a front desk at the register rather than the ledger", () => {
    // The default Receptionist holds `payment:create`, so `derivePersona`
    // calls them billing — right for which dashboard figure to lead with,
    // wrong for which screen to open. The tie-break is on registration
    // rights, so an accountant is unaffected.
    expect(
      landingPath(can(["patient:create", "visit:create", "patient:read", "payment:create"])),
    ).toBe("/registration");
    expect(landingPath(can(["payment:create", "billing:read", "patient:read"]))).toBe("/billing");
  });

  it("falls back to the patient list where the workspace is not open to them", () => {
    // `/registration` needs `patient:create` **and** `visit:create`.
    // Somebody who may register but not open a visit is better served by
    // the list than by a workspace that stops at step ②.
    expect(landingPath(can(["patient:create", "patient:read"]))).toBe("/patients");
  });

  it("does not send a referring doctor to the laboratory's queue", () => {
    // `result:read` alone describes a doctor as well as the bench, which is
    // what `NavItem.anyOf` exists for — and landing honours it because it
    // asks the same question the rail does.
    expect(landingPath(can(ROLES.doctor))).toBe("/patients");
  });

  it("reads the permissions, not a role name", () => {
    // Same grants, named nothing at all: a laboratory that calls its
    // technicians "Bench 2" lands them in the same place.
    expect(landingPath(can(["result:read", "result:enter"]))).toBe("/worklist");
    expect(landingPath(can(["sample:read", "sample:collect"]))).toBe("/samples");
  });

  it("falls back through the rail's own order for an unfamiliar grant", () => {
    // Configuration rights only — no operational screen exists for them, so
    // the first entry they can see is in administration.
    expect(landingPath(can(["user:read"]))).toBe("/settings/members");
    expect(landingPath(can(["masterdata:read"]))).toBe("/master-data/tests");
    // Billing alone, with no payment rights: persona `general`, and the
    // declared order finds the one screen they hold.
    expect(landingPath(can(["billing:read"]))).toBe("/billing");
  });

  it("has nowhere to send a membership that grants nothing", () => {
    // `null` rather than a route, so the caller renders an explanation
    // instead of bouncing between two screens that both refuse.
    expect(landingPath(can([]))).toBeNull();
    expect(landingPath(can(["order:create"]))).toBeNull();
  });

  it("never lands anybody on a screen they cannot open", () => {
    const sessions: readonly (readonly string[])[] = [
      ...Object.values(ROLES),
      // Every single-permission session, so a code that unlocks nothing
      // cannot quietly become a destination.
      ...NAV_PERMISSIONS.map((code) => [code]),
      [],
    ];

    for (const permissions of sessions) {
      const destination = landingPath(can(permissions));
      if (destination === null) continue;

      const entry = entryAt(destination);
      expect(
        entry !== undefined && isVisible(entry, can(permissions)),
        `${destination} is not visible to ${permissions.join(", ") || "a session with no grants"}`,
      ).toBe(true);
    }
  });

  it("never sends somebody without dashboard:read to the dashboard", () => {
    // The loop guarantee: `/dashboard` is what redirects these callers on.
    for (const permissions of [
      ROLES.receptionist,
      ROLES.collector,
      ROLES.technician,
      ROLES.verifier,
      ROLES.doctor,
      ...NAV_PERMISSIONS.filter((code) => code !== "dashboard:read").map((code) => [code]),
    ]) {
      expect(landingPath(can(permissions))).not.toBe("/dashboard");
    }
  });
});
