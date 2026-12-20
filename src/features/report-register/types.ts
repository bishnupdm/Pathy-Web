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

export type RegisterSort = "OLDEST" | "NEWEST";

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
 * The words on the tabs.
 *
 * Deliberately the vocabulary a laboratory already uses out loud, and
 * deliberately **not** `ReportStatus`'s wording: "Awaiting release" is a
 * sentence about a document, and three of these rows have no document yet.
 */
export const STAGE_LABEL: Record<RegisterStage, string> = {
  NEW: "New",
  IN_PROGRESS: "In progress",
  FINAL: "Final",
  SIGNED_OFF: "Signed off",
  AMENDED: "Amended",
};

/**
 * What each stage actually means, said in full where there is room for it —
 * the statistics panel and the empty states.
 *
 * A five-way split nobody can define is a filter row people stop trusting,
 * and these five are not self-evident: "Final" and "Signed off" are one
 * word apart and a release apart.
 */
export const STAGE_MEANING: Record<RegisterStage, string> = {
  NEW: "Registered. No result has been stated on any test yet.",
  IN_PROGRESS: "Some results are entered or submitted; the order is not finished.",
  FINAL: "Every test is reported, or a report is generated. Ready to go out.",
  SIGNED_OFF: "A report has been released. The patient has it.",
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
 * Oldest first by default — the opposite of every other list screen in this
 * application, and the same choice the worklist makes for the same reason:
 * a register is read to find what has been waiting longest.
 */
export function sortFrom(requested: string | null): RegisterSort {
  return requested === "NEWEST" ? "NEWEST" : "OLDEST";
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
  href: string;
}

export function nextAction(
  row: RegisterRow,
  can: (permission: string) => boolean,
  entryHref: (item: RegisterItem) => string,
): NextAction | null {
  if (row.stage === "NEW" || row.stage === "IN_PROGRESS") {
    if (!can("result:enter")) return null;

    // One outstanding test opens its own sheet; several open the order,
    // which is where the lines are listed. Guessing one of several would
    // send a technician to a test they did not choose.
    const outstanding = row.items.filter((item) => item.status !== "COMPLETED");
    const only = outstanding.length === 1 ? outstanding[0] : undefined;

    return {
      label: "Enter results",
      href: only ? entryHref(only) : `/orders/${row.orderId}`,
    };
  }

  if (row.stage === "FINAL") {
    if (row.report === null) {
      return can("report:generate") ? { label: "Generate", href: `/orders/${row.orderId}` } : null;
    }
    return can("report:release") ? { label: "Release", href: `/reports/${row.report.id}` } : null;
  }

  if (row.stage === "AMENDED" && row.report !== null) {
    return can("report:release")
      ? { label: "Release amendment", href: `/reports/${row.report.id}` }
      : null;
  }

  if (row.stage === "SIGNED_OFF" && row.report !== null && !row.report.delivered) {
    return can("report:deliver")
      ? { label: "Send report", href: `/reports/${row.report.id}` }
      : null;
  }

  return null;
}

/** Where `View` goes: the document when there is one, else the order. */
export function viewHref(row: RegisterRow): string {
  return row.report === null ? `/orders/${row.orderId}` : `/reports/${row.report.id}`;
}
