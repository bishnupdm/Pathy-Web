import { navVisibleWhen } from "@/features/operations/tabs";

import {
  Building,
  Building2,
  Bug,
  CalendarCheck,
  CalendarDays,
  ChartColumn,
  ClipboardList,
  FileCheck2,
  FileText,
  FlaskConical,
  History,
  Handshake,
  Hourglass,
  LayoutDashboard,
  ListChecks,
  Package,
  PackageCheck,
  PackageOpen,
  Pill,
  Receipt,
  ScrollText,
  ShieldCheck,
  Stamp,
  Stethoscope,
  TestTube,
  Users,
  UsersRound,
  Wallet,
  Workflow,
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
 * (§84). Inventory is absent for that reason, not by oversight.
 */
export interface NavItem {
  href: string;
  label: string;
  /**
   * The code a caller must hold to see the entry.
   *
   * Optional only because one entry's gate cannot be written as a code —
   * see `visibleWhen`. **Every entry declares one or the other**, and
   * `isVisible` denies an entry declaring neither: a missing gate must never
   * read as "visible to everybody", which is the same default-deny rule
   * `JwtAuthGuard` applies on the server.
   */
  permission?: string;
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
  /**
   * A gate `permission` and `anyOf` cannot express between them, for the one
   * entry that needs it.
   *
   * `Operations` is visible when **any** of its four tabs is, and those four
   * gates are four different shapes — `sample:read`; `result:read` *and* one
   * of three; `report:read`; `report:deliver` *and* `report:read`. That is a
   * disjunction of conjunctions, and `permission` + `anyOf` is a conjunction
   * of one disjunction. Rather than contort the shape every other entry
   * depends on, the one entry that needs more brings its own predicate — and
   * brings it from `features/operations/tabs.ts`, so the rail and the tab row
   * cannot disagree about who sees what.
   *
   * Where it is present it is the **whole** gate, and `permission` is
   * omitted — two half-gates on one entry would be two places to look when
   * asking who sees it.
   */
  visibleWhen?: (can: (permission: string) => boolean) => boolean;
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

/**
 * The way from an empty laboratory to a first report (§BD), above everything by
 * explicit instruction. For whoever sets a laboratory up, so nobody at the
 * counter or the bench sees it.
 */
export const START: readonly NavItem[] = [
  {
    href: "/getting-started",
    label: "Getting started",
    permission: "tenant:manage",
    icon: ListChecks,
  },
];

export const OPERATIONS: readonly NavItem[] = [
  // First, and the landing route: it exists to stop the day beginning with
  // a hunt through five screens for what is waiting.
  {
    href: "/dashboard",
    label: "Dashboard",
    permission: "dashboard:read",
    icon: LayoutDashboard,
  },
  { href: "/orders", label: "Cases", permission: "order:read", icon: ClipboardList },
  { href: "/patients", label: "Patients", permission: "patient:read", icon: Users },
  // The all-bills ledger (distinct from the hidden `/billing` entry above —
  // see HIDDEN_PAGES.md). Same data, same permission; a different screen.
  { href: "/bills", label: "Bills", permission: "billing:read", icon: Receipt },
  { href: "/visits", label: "Visits", permission: "visit:read", icon: CalendarCheck },
  // **Operations — the four queues on one screen.**
  //
  // `Collection`, `Laboratory`, `Reports` and `Deliveries` were four entries
  // here until they were merged into `/operations` by explicit instruction.
  // §S.4.1 had declined that merge and §G.2 states the rule it followed —
  // *do not merge the entities, remove the navigation between them* — so the
  // reversal is recorded in §S.4.5 rather than left to contradict these
  // comments. The four routes redirect in and keep their filters.
  //
  // What the four entries' comments recorded is not lost, it moved:
  // `features/operations/tabs.ts` carries each tab's label and gate with the
  // reasoning for both, including the two `anyOf` conditions that keep a
  // referring doctor off the bench's queue (§S.3 S-6) and a caller holding
  // only `report:deliver` off a screen that would refuse them (PRA-034).
  //
  // **No badge.** `Laboratory` carried the awaiting-verification count and
  // `Reports` the awaiting-release one; one entry cannot carry two unrelated
  // figures, and adding them would report a number describing neither — the
  // rule `docs/UI_UX.md` §5.3 already states for queue pills. Both figures
  // now sit on the tab they belong to, from the same hook and the same two
  // server-side definitions. The cost is that they are no longer legible
  // from elsewhere in the rail; the dashboard still carries both.
  {
    href: "/operations",
    // **"Queues", not "Operations"** — the group is already called
    // Operations, and an entry repeating its own group's heading reads as a
    // mis-render. "Queues" is the word `QUEUE_VIEWS`, `docs/UI_UX.md` §5.3
    // and `docs/DESIGN.md` §39 already use for exactly these nine things, and
    // the route stays `/operations` because a label need not be its path —
    // `Collection` was `/samples` and `Laboratory` was `/worklist` on the
    // same reasoning (§S.4.1).
    label: "Queues",
    // No `permission`: there is no single code all four tabs imply, so the
    // predicate is the whole gate. It reads the same tab list the tab row
    // does, which is what stops the rail and the screen disagreeing about
    // who sees what.
    visibleWhen: navVisibleWhen,
    icon: Workflow,
  },
  // Specimen reception (Phase UI-17). Its own entry rather than a filter on
  // Collection: receiving has a permission of its own that a collector does
  // not hold, and the screen is a scan-accept-scan loop that keeps focus in
  // one box — neither of which a shared screen can do (§S.6.3).
  //
  // `anyOf: ["sample:read"]` is "and also", not "or": the screen reads the
  // specimen and its queue as well as receiving them, so a caller holding
  // only `sample:receive` would meet a refusal rather than a desk. One
  // condition, expressed with the mechanism UI-18 already built.
  // **Reports — the reporting register.**
  //
  // Added by explicit instruction, on the same footing as `/bills` beside
  // the hidden `/billing`: same permission, same domain, a different screen.
  // It is not the `reports` tab of `/operations`, which lists `reports`
  // rows — documents that exist. This lists **orders**, with the reporting
  // stage derived from them, so the two thirds of a working day that has no
  // document yet is on it too (`features/report-register/register-screen.tsx`
  // has the full argument).
  //
  // The path is `/report-register` and the label is `Reports`, because
  // `/reports` is a redirect carrying bookmarked filters into `/operations`
  // and taking it over would send every one of those links somewhere else.
  // A label need not be its path — `Collection` was `/samples` (§S.4.1).
  //
  // No badge. The counts this screen exists for are per stage and there are
  // five of them; one entry cannot carry five, and the rule §5.3 states for
  // queue pills — a figure that describes none of them is worse than no
  // figure — is why `Queues` carries none either.
  { href: "/report-register", label: "Reports", permission: "report:read", icon: FileCheck2 },
  {
    href: "/reception",
    label: "Specimen reception",
    permission: "sample:receive",
    anyOf: ["sample:read"],
    icon: PackageCheck,
  },
  { href: "/billing", label: "Billing", permission: "billing:read", icon: Receipt },
];

/**
 * Business — what came in, what went out and who owes
 * (docs/UI_IMPLEMENTATION_PLAN.md §AZ).
 *
 * The case-wise report needs all three codes: every row is a case with its
 * bill, and it is a business figure rather than counter work.
 */
export const BUSINESS: readonly NavItem[] = [
  {
    href: "/business/daily",
    label: "Daily business",
    permission: "business:read",
    icon: CalendarDays,
  },
  { href: "/business/expenses", label: "Expenses", permission: "expense:read", icon: Wallet },
  { href: "/business/dues", label: "Due report", permission: "billing:read", icon: Hourglass },
  {
    href: "/business/referrals",
    label: "Referral business",
    permission: "business:read",
    icon: Handshake,
  },
  {
    href: "/business/analysis",
    label: "Business analysis",
    permission: "business:read",
    icon: ChartColumn,
  },
  {
    href: "/business/cases",
    label: "Case-wise report",
    visibleWhen: (can) => can("business:read") && can("order:read") && can("billing:read"),
    icon: ScrollText,
  },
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
  // **Document templates** — what the laboratory's paper looks like
  // (docs/UI_IMPLEMENTATION_PLAN.md §AD).
  //
  // Replaces `Report identity`, which configured one band of one document
  // and whose route now redirects here. The screen covers all three
  // documents the system issues — report, bill and receipt — plus the
  // branding they share and the signatories a report carries.
  //
  // `tenant:read`, not `branch:read`: branding and templates are the
  // laboratory's settings, which is exactly what that code has said since
  // the first migration. A branch override additionally needs branch
  // authority, which the server checks.
  {
    href: "/settings/document-templates",
    label: "Document templates",
    permission: "tenant:read",
    icon: Stamp,
  },
  { href: "/settings/activity", label: "Activity log", permission: "audit:read", icon: History },
];

export interface NavGroup {
  id: "start" | "operations" | "business" | "master-data" | "administration";
  /** Absent over a single entry, which its own name already heads. */
  label?: string;
  items: readonly NavItem[];
  /**
   * Whether the group starts collapsed once the user is working elsewhere.
   * Operations never collapses — it is the working day.
   */
  collapsible: boolean;
}

export const NAV_GROUPS: readonly NavGroup[] = [
  { id: "start", items: START, collapsible: false },
  { id: "operations", label: "Operations", items: OPERATIONS, collapsible: false },
  { id: "business", label: "Business", items: BUSINESS, collapsible: true },
  // "Laboratory settings", not "Master data": the people who open this group
  // are laboratory managers, and "master data" is a word from the schema
  // (§S.4.1). The group **id** is deliberately unchanged — it is the
  // `localStorage` key for the collapsed-group preference, and renaming it
  // would silently expand every rail that had been collapsed.
  { id: "master-data", label: "Laboratory settings", items: MASTER_DATA, collapsible: true },
  { id: "administration", label: "Administration", items: ADMINISTRATION, collapsible: true },
];

/**
 * Routes pulled from the rail and the mobile drawer **temporarily** —
 * see `HIDDEN_PAGES.md` at the repo root for why and how to bring one back.
 * The entries above are untouched; this is the one place that keeps them
 * off both menus while the underlying pages stay fully built and reachable
 * by direct URL.
 */
const HIDDEN_HREFS: ReadonlySet<string> = new Set([
  "/visits",
  "/operations",
  "/reception",
  "/billing",
  // **Roles**, pulled by explicit instruction while access moves to being
  // configured per member rather than per role. Hidden the same way as the
  // four above and for the same reason it is a navigation-only change: the
  // role screen, `GET/PUT /roles`, the `role:*` codes and every grant they
  // back are untouched, and `/settings/members` still shows and assigns the
  // roles a membership holds. Nothing may be gated on a role's *name*
  // (`landing.ts` states why), so this hides a screen and no authority.
  "/settings/roles",
  // **Five master-data screens**, pulled by explicit instruction because
  // this phase does nothing with them — specimen configuration and the two
  // microbiology axes are configured by script and catalogue import for now
  // (`scripts/specimen-masters.mjs`, `scripts/specimen-map.csv`,
  // `npm run catalogue:import`), and no narrative template is being written.
  //
  // Hidden rather than shown only in development: a rail that differs
  // between development and production is a second navigation to reason
  // about, and the screen somebody cannot reach is then the one nobody
  // tested. One list, one answer everywhere — and `npm run dev` opens any of
  // these by URL exactly as production does.
  //
  // Nothing behind them moves. `tests.sample_type_id` / `container_id` and
  // `needsSpecimenConfiguration` still decide whether a test needs a tube,
  // `groupForCollection` still plans one specimen per
  // `(sample_type_id, container_id)`, and `micro_results` still keys its grid
  // on `organisms` and `antibiotics`. This hides five editors, not the data
  // they edit.
  "/master-data/sample-types",
  "/master-data/containers",
  "/master-data/organisms",
  "/master-data/antibiotics",
  "/master-data/narrative-templates",
  // **Sample labels**, not offered to laboratories for now (the owner's
  // decision, 2026-12-31). It was never a menu entry: `labelsOffered` reads
  // this for the buttons and the search box that lead to it.
  "/samples/labels",
]);

/** Exported so `landing.ts` can keep its own `/operations` tab resolution
 * from disagreeing with this list — see the note there. */
export function isHidden(href: string): boolean {
  return HIDDEN_HREFS.has(href);
}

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
  if (HIDDEN_HREFS.has(item.href)) return false;
  if (item.visibleWhen !== undefined) return item.visibleWhen(can);
  // Default-deny: an entry with neither gate is a mistake, and the safe
  // reading of a mistake is "nobody", never "everybody".
  if (item.permission === undefined) return false;
  if (!can(item.permission)) return false;
  if (item.anyOf === undefined) return true;
  return item.anyOf.some((code) => can(code));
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
