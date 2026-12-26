import type { StatusTone } from "@/styles/tokens";
import type { PatientGender } from "@/features/patients/types";
import type { ReportStatus } from "@/features/reports/types";
import type { ResultType } from "@/features/results/types";

/**
 * The reporting register — `GET /api/v1/report-register`.
 *
 * One row is an **order**, not a report. Two of the five stages describe
 * registrations for which no `reports` row exists at all, which is exactly
 * why this is a list of its own rather than a filter on `/reports`: the
 * release queue is the tail of the day, and a register is the whole of it.
 *
 * The stage is derived by PostgreSQL in the same statement that pages the
 * rows (`ReportRegisterService`). Nothing here re-derives it, and nothing
 * here narrows a page client-side — a filtered page would disagree with its
 * own total.
 *
 * A row says nothing about **where the specimen is**. That was built and
 * removed by explicit instruction and is register item **B-24**
 * (`docs/UI_IMPLEMENTATION_PLAN.md` §R.3, §U.5) — deferred, not declined.
 * The collection queue answers it properly today; a one-bit version here
 * was a second, weaker answer on a different screen.
 */
export const REGISTER_STAGES = ["NEW", "IN_PROGRESS", "FINAL", "SIGNED_OFF", "AMENDED"] as const;
export type RegisterStage = (typeof REGISTER_STAGES)[number];

export type StageFilter = RegisterStage | "ALL";

export type RegisterSort = "URGENT" | "OLDEST" | "NEWEST";

export interface RegisterItem {
  orderItemId: string;
  testId: string;
  name: string;
  code: string;
  resultType: ResultType;
  status: string;
}

export interface RegisterRow {
  orderId: string;
  orderNumber: string;
  registeredAt: string;
  priority: "ROUTINE" | "URGENT" | "STAT";
  orderStatus: string;
  stage: RegisterStage;
  branch: { id: string; name: string | null; code: string | null };
  patient: {
    id: string;
    name: string;
    code: string;
    gender: PatientGender;
    dateOfBirth: string | null;
    dobIsEstimated: boolean;
    phone: string | null;
  } | null;
  doctor: { id: string; name: string } | null;
  lines: { total: number; reported: number };
  report: {
    id: string;
    reportNumber: string;
    status: ReportStatus;
    versionNumber: number | null;
    releasedAt: string | null;
    delivered: boolean;
  } | null;
  items: RegisterItem[];
}

export interface RegisterSummary {
  from: string;
  to: string;
  total: number;
  counts: Record<RegisterStage, number>;
  delivered: number;
  released: number;
}

/**
 * The words on the tabs. They were "Final" and "Signed off", which sound
 * alike and are a release apart. The API keeps its own names.
 */
export const STAGE_LABEL: Record<RegisterStage, string> = {
  NEW: "New",
  IN_PROGRESS: "In progress",
  FINAL: "Ready to release",
  SIGNED_OFF: "Released",
  AMENDED: "Amended",
};

/**
 * What each stage actually means, said in full where there is room for it —
 * the statistics panel and the empty states.
 *
 * A five-way split nobody can define is a filter row people stop trusting,
 * and these five are not self-evident.
 */
export const STAGE_MEANING: Record<RegisterStage, string> = {
  NEW: "Registered. No result has been stated on any test yet.",
  IN_PROGRESS: "Some results are entered or submitted; the order is not finished.",
  FINAL: "Every test is reported, or a report is generated. Ready to go out.",
  SIGNED_OFF: "A report has been released. It may still need sending.",
  AMENDED: "Released, then superseded. The patient holds the older document.",
};

/**
 * Stage tones, on docs/DESIGN.md §6's badge palette.
 *
 * `AMENDED` takes the rejected tone for the same reason `REPORT_TONE` gives
 * it one: the patient is holding a document the laboratory has superseded,
 * which is a problem to act on rather than a step in a process.
 *
 * `FINAL` takes `verification` — amber, "waiting on a person" — rather than
 * the `submitted` blue the reports list gives `GENERATED`. The two are not
 * the same state: `GENERATED` is a document waiting to be released, while
 * `FINAL` is that **plus** every order whose tests are all reported and
 * which has no document yet. Amber is also what makes the five readable as
 * a bar: §6 has `processing` and `submitted` share a palette on purpose,
 * which is harmless on a labelled badge and useless on a chart, and this
 * screen draws both.
 */
export const STAGE_TONE: Record<RegisterStage, StatusTone> = {
  NEW: "pending",
  IN_PROGRESS: "processing",
  FINAL: "verification",
  SIGNED_OFF: "completed",
  AMENDED: "rejected",
};

/**
 * The same five as a solid fill, for the proportion bar.
 *
 * Written out rather than derived from `STAGE_TONE` by string surgery:
 * Tailwind generates a utility only when it finds the class **literally**
 * in the source, so a `"text-…".replace("text-", "bg-")` produces a class
 * name that exists in the DOM and in no stylesheet.
 */
export const STAGE_BAR: Record<RegisterStage, string> = {
  NEW: "bg-status-pending-fg",
  IN_PROGRESS: "bg-status-processing-fg",
  FINAL: "bg-status-verification-fg",
  SIGNED_OFF: "bg-status-completed-fg",
  AMENDED: "bg-status-rejected-fg",
};

/** The stage a URL asked for, when it asked for one this screen knows. */
export function stageFrom(requested: string | null): StageFilter {
  if (requested === "ALL") return requested;
  return REGISTER_STAGES.includes(requested as RegisterStage)
    ? (requested as RegisterStage)
    : "ALL";
}

/**
 * Urgent work first, then oldest first — as the worklist orders itself, and
 * for its reason: this is read to find what has been waiting longest.
 */
export function sortFrom(requested: string | null): RegisterSort {
  return requested === "NEWEST" || requested === "OLDEST" ? requested : "URGENT";
}

/** Only the two worth filtering by; anything else on a URL is ignored. */
export function priorityFrom(requested: string | null): "STAT" | "URGENT" | "" {
  return requested === "STAT" || requested === "URGENT" ? requested : "";
}

/** `UNSENT`: released, and the patient has not been sent the current version. */
export function deliveryFrom(requested: string | null): "UNSENT" | "" {
  return requested === "UNSENT" ? requested : "";
}

/**
 * `24 YRS / F`, as a laboratory writes it on a report header.
 *
 * Age comes from `date_of_birth` only. `dobIsEstimated` says the birth date
 * was derived from a stated age rather than given, which is worth marking —
 * a reference range was selected against it — but it does not change which
 * column the age is computed from, because there is deliberately only one
 * (AGENTS.md).
 */
export function ageSex(patient: NonNullable<RegisterRow["patient"]>, years: number | null): string {
  const age = years === null ? "—" : `${String(years)} YRS`;
  const sex = patient.gender === "MALE" ? "M" : patient.gender === "FEMALE" ? "F" : "O";
  return `${age} / ${sex}`;
}

/**
 * The one action this row is waiting for, if any.
 *
 * A register's job is to say what to do next, and the competing design —
 * a fixed `Enter results` beside a fixed `View` on every row — offers the
 * wrong verb on four rows out of five. The permission is checked here so a
 * caller is never shown a button that opens on a refusal (PRA-034), and the
 * server re-checks it regardless (`docs/UI_UX.md` §9.1).
 */
export interface NextAction {
  label: string;
  /**
   * Where it goes, or `null` when the verb is a **write** rather than a
   * journey.
   *
   * Generating a report is the one of these that is not navigation: it
   * renders a PDF, takes a second or two, and can refuse because nothing
   * has been verified. It used to be a link to the order screen, where
   * `OrderReportButton` performed it — and with the order screens out of
   * the operational path (§V) the act has to happen where it is offered.
   */
  href: string | null;
  /** `generate` posts; everything else navigates. */
  kind: "link" | "generate";
}

/** The sheet for the first line still waiting to be reported on. */
function firstOutstanding(
  row: RegisterRow,
  entryHref: (item: RegisterItem) => string,
): string | null {
  const outstanding = row.items.filter((item) => item.status !== "COMPLETED");
  const first = outstanding[0] ?? row.items[0];
  return first ? entryHref(first) : null;
}

export function nextAction(
  row: RegisterRow,
  can: (permission: string) => boolean,
  entryHref: (item: RegisterItem) => string,
): NextAction | null {
  if (row.stage === "NEW" || row.stage === "IN_PROGRESS") {
    if (!can("result:enter")) return null;

    // The first outstanding line, whether there is one of them or six.
    //
    // It used to send a multi-test registration to the order screen so the
    // lines could be picked from a list. `SheetTests` puts that list on the
    // sheet itself, so the journey is now one click to the first test and
    // one more to any of its siblings — and it needs no screen that has
    // been withdrawn from the rail.
    const href = firstOutstanding(row, entryHref);
    return href === null ? null : { label: "Enter results", href, kind: "link" };
  }

  if (row.stage === "FINAL") {
    if (row.report === null) {
      // A write, performed here. See `NextAction.href`.
      return can("report:generate") ? { label: "Generate", href: null, kind: "generate" } : null;
    }
    return can("report:release")
      ? { label: "Release", href: `/reports/${row.report.id}`, kind: "link" }
      : null;
  }

  if (row.stage === "AMENDED" && row.report !== null) {
    return can("report:release")
      ? { label: "Release amendment", href: `/reports/${row.report.id}`, kind: "link" }
      : null;
  }

  if (row.stage === "SIGNED_OFF" && row.report !== null && !row.report.delivered) {
    return can("report:deliver")
      ? { label: "Send report", href: `/reports/${row.report.id}`, kind: "link" }
      : null;
  }

  return null;
}

/**
 * Where `View` goes.
 *
 * The document when there is one; otherwise the first test's own sheet,
 * which is where everything there is to see about this registration
 * currently lives. **Never the order screen** — §V withdrew those from the
 * operational path, and a row whose only destination was one would be a row
 * that goes nowhere.
 *
 * `null` for a registration carrying no test line at all — a package charge
 * is money, not a finding — and the screen renders no link rather than one
 * that lands on nothing.
 */
export function viewHref(
  row: RegisterRow,
  entryHref: (item: RegisterItem) => string,
): string | null {
  if (row.report !== null) return `/reports/${row.report.id}`;
  return firstOutstanding(row, entryHref);
}
