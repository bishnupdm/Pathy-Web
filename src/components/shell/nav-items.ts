import {
  Building,
  Building2,
  Bug,
  CalendarCheck,
  ClipboardList,
  FileCheck2,
  FileText,
  FlaskConical,
  LayoutDashboard,
  ListChecks,
  Package,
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
  permission: string;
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
  { href: "/patients", label: "Patients", permission: "patient:read", icon: Users },
  { href: "/visits", label: "Visits", permission: "visit:read", icon: CalendarCheck },
  { href: "/orders", label: "Orders", permission: "order:read", icon: ClipboardList },
  { href: "/samples", label: "Samples", permission: "sample:read", icon: TestTubes },
  // The department worklist (docs/PHASES.md Phase 11.5). `result:read`
  // rather than `result:enter`, because a verifier opens the same screen
  // for a different reason (docs/DESIGN.md §64).
  {
    href: "/worklist",
    label: "Worklist",
    permission: "result:read",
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
  { href: "/deliveries", label: "Deliveries", permission: "report:read", icon: Send },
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
  { id: "master-data", label: "Master data", items: MASTER_DATA, collapsible: true },
  { id: "administration", label: "Administration", items: ADMINISTRATION, collapsible: true },
];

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
