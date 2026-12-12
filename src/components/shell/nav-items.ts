import {
  Building,
  Building2,
  Bug,
  CalendarCheck,
  ClipboardList,
  ClipboardPlus,
  FileCheck2,
  FileText,
  FlaskConical,
  LayoutDashboard,
  ListChecks,
  Package,
  PackageCheck,
  PackageOpen,
  Pill,
  Receipt,
  Send,
  ShieldCheck,
  Stamp,
  Stethoscope,
  TestTube,
  TestTubes,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

/**
 * Navigation, grouped by what the group is for — docs/DESIGN.md §14, §77.
 *
 * Lifted out of `(app)/layout.tsx` unchanged when the shell was split into
 * components. The grouping, the order and every permission code are exactly
 * as they were: operations first because that is what a receptionist uses
 * all day, administration last because one person opens it occasionally.
 *
 * A navigation entry is never added for a module that does not exist
 * (§84). Inventory and audit are absent for that reason, not by oversight.
 */
export interface NavItem {
  href: string;
  label: string;
  /** Required. A caller without this code never sees the entry. */
  permission: string;
  /**
   * An additional "and one of these" condition, for the one entry whose
   * audience `permission` alone cannot describe.
   *
   * `result:read` is held by everyone who may *look* at a result, which
   * includes a referring doctor — and a doctor has no reason to be given
   * the laboratory's internal queue. So `Laboratory` asks for `result:read`
   * **and** one of "you do result work" (`result:enter`, `result:verify`)
   * or "you oversee the branch" (`dashboard:read`).
   *
   * This is visibility, never authority: the route still checks its own
   * permission, and `useAuth().can(...)` authorises nothing
   * (docs/UI_UX.md §9.1). Omitted on every other entry, because a single
   * code describes their audience exactly.
   */
  anyOf?: readonly string[];
  icon: LucideIcon;
  /**
   * Which dashboard figure, if any, belongs beside this entry.
   *
   * Omitted everywhere a real count does not exist. A badge is **never**
   * rendered as zero for a caller who cannot see the figure — the dashboard
   * omits those sections rather than zeroing them, and the badge follows
   * (docs/PHASES.md §25).
   */
  badge?: "worklist" | "reports" | "deliveries";
}

export const OPERATIONS: readonly NavItem[] = [
  // First, and the landing route: it exists to stop the day beginning with
  // a hunt through five screens for what is waiting.
  {
    href: "/dashboard",
    label: "Dashboard",
    permission: "dashboard:read",
    icon: LayoutDashboard,
  },
  // The front desk's own screen (Phase UI-13). Before Patients because it
  // is where a receptionist's day starts: registering a walk-in, ordering
  // their tests and taking their money without leaving the page.
  //
  // `anyOf: ["visit:create"]` is "and also", as on Specimen reception: the
  // workspace registers a patient *and* opens their visit, so somebody who
  // may do only the first is better served by `/patients` than by a
  // workspace that stops at step ②.
  {
    href: "/registration",
    label: "Registration",
    permission: "patient:create",
    anyOf: ["visit:create"],
    icon: ClipboardPlus,
  },
  { href: "/patients", label: "Patients", permission: "patient:read", icon: Users },
  { href: "/visits", label: "Visits", permission: "visit:read", icon: CalendarCheck },
  { href: "/orders", label: "Orders", permission: "order:read", icon: ClipboardList },
  // "Collection" rather than "Samples": the entry names the work, not the
  // table. A collector and a technologist both looked at "Samples" and had
  // to open it to find out whose list it was
  // (docs/UI_IMPLEMENTATION_PLAN.md §S.4).
  { href: "/samples", label: "Collection", permission: "sample:read", icon: TestTubes },
  // Specimen reception (Phase UI-17). Its own entry rather than a filter on
  // Collection: receiving has a permission of its own that a collector does
  // not hold, and the screen is a scan-accept-scan loop that keeps focus in
  // one box — neither of which a shared screen can do (§S.6.3).
  //
  // `anyOf: ["sample:read"]` is "and also", not "or": the screen reads the
  // specimen and its queue as well as receiving them, so a caller holding
  // only `sample:receive` would meet a refusal rather than a desk. One
  // condition, expressed with the mechanism UI-18 already built.
  {
    href: "/reception",
    label: "Specimen reception",
    permission: "sample:receive",
    anyOf: ["sample:read"],
    icon: PackageCheck,
  },
  // The department worklist (docs/PHASES.md Phase 11.5), labelled
  // "Laboratory" because "Worklist" named neither the place nor the work
  // and every role read it differently (§S.4).
  //
  // `result:read` rather than `result:enter`, because a verifier opens the
  // same screen for a different reason (docs/DESIGN.md §64) — and `anyOf`
  // on top, because `result:read` alone also describes a referring doctor.
  {
    href: "/worklist",
    label: "Laboratory",
    permission: "result:read",
    anyOf: ["result:enter", "result:verify", "dashboard:read"],
    icon: ListChecks,
    badge: "worklist",
  },
  // Reports (docs/PHASES.md Phase 12.2). Between the worklist and billing
  // because that is where it falls in the day: results are verified, the
  // report goes out, the invoice is settled.
  {
    href: "/reports",
    label: "Reports",
    permission: "report:read",
    icon: FileCheck2,
    badge: "reports",
  },
  // Deliveries (docs/PHASES.md Phase 12.3). Its own entry rather than a tab
  // on reports: "what has failed to reach a patient today" is a question
  // somebody asks without a report already in mind.
  //
  // `report:deliver`, not `report:read`. Sending a released report is its
  // own grant (Phase 12.3), and "which patients has a report failed to
  // reach" is a question for whoever will do something about it. Gated on
  // `report:read` this entry also appeared for a referring doctor (§S.3
  // S-6).
  //
  // `anyOf: ["report:read"]` is "and also", not "or" — the same shape, for
  // the same reason, as Specimen reception above. The server separates the
  // two acts deliberately: `GET /deliveries` is `report:read` and
  // `POST /deliveries/:id/retry` is `report:deliver`. So the screen needs
  // **both** — the read to list anything at all, the grant to do something
  // about it — and `report:deliver` alone bought an entry that opened on a
  // refusal (PRA-034).
  {
    href: "/deliveries",
    label: "Deliveries",
    permission: "report:deliver",
    anyOf: ["report:read"],
    icon: Send,
  },
  { href: "/billing", label: "Billing", permission: "billing:read", icon: Receipt },
];

export const MASTER_DATA: readonly NavItem[] = [
  { href: "/master-data/tests", label: "Tests", permission: "masterdata:read", icon: FlaskConical },
  {
    href: "/master-data/departments",
    label: "Departments",
    permission: "masterdata:read",
    icon: Building2,
  },
  {
    href: "/master-data/sample-types",
    label: "Sample types",
    permission: "masterdata:read",
    icon: TestTube,
  },
  {
    href: "/master-data/containers",
    label: "Containers",
    permission: "masterdata:read",
    icon: PackageOpen,
  },
  {
    href: "/master-data/packages",
    label: "Packages",
    permission: "masterdata:read",
    icon: Package,
  },
  { href: "/master-data/doctors", label: "Doctors", permission: "doctor:read", icon: Stethoscope },
  // Result configuration (docs/PHASES.md Phase 11.1). Grouped with the rest
  // of master data rather than under a heading of its own: an administrator
  // configuring a microbiology test sets its organisms in the same sitting.
  { href: "/master-data/organisms", label: "Organisms", permission: "masterdata:read", icon: Bug },
  {
    href: "/master-data/antibiotics",
    label: "Antibiotics",
    permission: "masterdata:read",
    icon: Pill,
  },
  {
    href: "/master-data/narrative-templates",
    label: "Narrative templates",
    permission: "masterdata:read",
    icon: FileText,
  },
];

/**
 * Administration — who works here, what they may do, and where.
 *
 * Its own group rather than more entries under master data, because the two
 * answer different questions: master data is what the laboratory *tests*,
 * and this is who is allowed to touch it.
 *
 * Report identity is branch configuration — the routes behind it declare the
 * branch codes — so it belongs beside the branch list rather than beside the
 * test catalogue.
 */
export const ADMINISTRATION: readonly NavItem[] = [
  { href: "/settings/members", label: "Members", permission: "user:read", icon: UsersRound },
  { href: "/settings/roles", label: "Roles", permission: "role:read", icon: ShieldCheck },
  { href: "/settings/branches", label: "Branches", permission: "branch:read", icon: Building },
  {
    href: "/settings/report-identity",
    label: "Report identity",
    permission: "branch:read",
    icon: Stamp,
  },
];

export interface NavGroup {
  id: "operations" | "master-data" | "administration";
  label: string;
  items: readonly NavItem[];
  /**
   * Whether the group starts collapsed once the user is working elsewhere.
   * Operations never collapses — it is the working day.
   */
  collapsible: boolean;
}

export const NAV_GROUPS: readonly NavGroup[] = [
  { id: "operations", label: "Operations", items: OPERATIONS, collapsible: false },
  // "Laboratory settings", not "Master data": the people who open this group
  // are laboratory managers, and "master data" is a word from the schema
  // (§S.4.1). The group **id** is deliberately unchanged — it is the
  // `localStorage` key for the collapsed-group preference, and renaming it
  // would silently expand every rail that had been collapsed.
  { id: "master-data", label: "Laboratory settings", items: MASTER_DATA, collapsible: true },
  { id: "administration", label: "Administration", items: ADMINISTRATION, collapsible: true },
];

/**
 * Whether this caller sees this entry.
 *
 * The one place the rule lives, so the rail and the mobile drawer cannot
 * disagree about who sees what — which is the same reason they already read
 * one list of entries.
 *
 * `can(...)` is for rendering. It hides what the server would refuse
 * anyway and authorises nothing (docs/UI_UX.md §9.1).
 */
export function isVisible(item: NavItem, can: (permission: string) => boolean): boolean {
  if (!can(item.permission)) return false;
  if (item.anyOf === undefined) return true;
  return item.anyOf.some((code) => can(code));
}

/** The Registration entry above, looked up once. */
const REGISTRATION = OPERATIONS.find((item) => item.href === "/registration");

/**
 * Where "Register a patient" should take this caller.
 *
 * Two shortcuts offer that phrase — the dashboard's quick actions and the
 * command palette — and both sent everybody to `/patients`, the first step
 * of the five-page path the registration workspace was built to replace.
 * `landingPath` was the only thing routing anyone to `/registration`
 * (PRA-030).
 *
 * The answer is **the rail's own entry, resolved through `isVisible`**, for
 * the reason `landing.ts` gives for doing the same: a shortcut that decided
 * for itself could offer a destination the rail hides, or keep sending
 * people to the slow path after the entry's gate changes. One rule, read by
 * three callers.
 *
 * It falls back to `/patients` rather than to nothing, because the workspace
 * opens a visit as well as registering a patient: somebody holding
 * `patient:create` without `visit:create` is better served by the patient
 * list than by a workspace that stops at stage ② — which is exactly what
 * the entry's `anyOf` already says.
 *
 * This is a destination, never an authorisation: `/registration` checks its
 * own permission and the server re-checks every request
 * (docs/UI_UX.md §9.1).
 */
export function registrationDestination(can: (permission: string) => boolean): string {
  return REGISTRATION !== undefined && isVisible(REGISTRATION, can) ? "/registration" : "/patients";
}

/**
 * Whether a nav entry is the one the current route belongs to.
 *
 * `startsWith` so a patient's own page keeps "Patients" marked current — but
 * guarded on a segment boundary, so `/master-data/tests` does not also light
 * up for a hypothetical `/master-data/tests-archive`.
 */
export function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
