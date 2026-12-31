import { ApiError } from "@/lib/api-client";
import type { OrderItem } from "@/features/orders/types";

/**
 * Reports (docs/API.md §20, docs/PHASES.md Phase 12.2).
 *
 * The report is the identity — its number never changes. What changes is
 * which version is current, and every previous one stays retrievable with
 * what it said.
 */
export type ReportStatus = "GENERATED" | "RELEASED" | "AMENDED";

export interface ReportVersion {
  id: string;
  reportId: string;
  versionNumber: number;
  generatedAt: string;
  /** Null while this version has not gone to the patient. */
  releasedAt: string | null;
  createdBy: string | null;
  /** Why this version exists. Null on version 1. */
  releaseReason: string | null;
}

export interface Report {
  id: string;
  reportNumber: string;
  branchId: string;
  patientId: string;
  orderId: string;
  status: ReportStatus;
  currentVersionId: string | null;
  currentVersionNumber: number | null;
  releasedAt: string | null;
  createdAt: string;
  updatedAt: string;
  patient?: {
    id: string;
    patientCode: string;
    firstName: string;
    lastName: string | null;
  } | null;
  order?: { id: string; orderNumber: string } | null;
}

export interface ReportDetail {
  report: Report;
  versions: ReportVersion[];
  /**
   * A result was signed after the unreleased version was made. Releasing makes it
   * again. Absent from a server older than this screen.
   */
  outOfDate?: boolean;
}

export const REPORT_STATUSES: readonly ReportStatus[] = ["GENERATED", "RELEASED", "AMENDED"];

export const REPORT_LABEL: Record<ReportStatus, string> = {
  GENERATED: "Awaiting release",
  RELEASED: "Released",
  AMENDED: "Amended, not released",
};

/**
 * Report status, on docs/DESIGN.md §6's badge tones.
 *
 * `AMENDED` takes the rejected tone rather than a neutral one: the patient
 * is holding a document the laboratory has superseded, which is a problem
 * to act on rather than a step in a process.
 */
export const REPORT_TONE: Record<ReportStatus, "submitted" | "completed" | "rejected"> = {
  GENERATED: "submitted",
  RELEASED: "completed",
  AMENDED: "rejected",
};

/**
 * What one version is, relative to the report it belongs to —
 * docs/UI_IMPLEMENTATION_PLAN.md §F.16, task 2.
 *
 * Four states, and the distinction that matters is between the two released
 * ones: a **sealed** version is the document the patient holds now, and a
 * **superseded** one is a document they may still be holding. Both are
 * immutable and both stay openable, which is the phase's own requirement;
 * neither is ever re-rendered.
 *
 * `SUPERSEDING` is the urgent state — a correction that exists and has not
 * gone out — and it is why `AMENDED` is the strongest status on the list
 * (docs/UI_UX.md §11.7).
 */
export type VersionState = "SEALED" | "SUPERSEDED" | "SUPERSEDING" | "AWAITING_RELEASE";

export function versionState(report: Report, version: ReportVersion): VersionState {
  if (version.releasedAt !== null) {
    return version.id === report.currentVersionId ? "SEALED" : "SUPERSEDED";
  }

  return report.status === "AMENDED" ? "SUPERSEDING" : "AWAITING_RELEASE";
}

/**
 * Which ordered tests are on the document and which are not —
 * docs/UI_IMPLEMENTATION_PLAN.md §R.2 A-5.
 *
 * Generation renders what has been verified and silently omits the rest, so
 * a partially reported order produces a report that says nothing about the
 * two tests still at the bench. That is the one place a quiet interface
 * becomes a clinical problem, so the screen says it.
 *
 * Counted from `order_items.status`, where `COMPLETED` means the line was
 * reported — never from a client-side guess at what has been verified.
 * **The stored PDF is not annotated** (§R.3 B-12): this is a statement on
 * the screen beside the document, not a change to the document.
 *
 * Cancelled lines are not work and are excluded from both halves. A package
 * line carries a charge rather than a finding and has no `test`, so it is
 * not counted either.
 */
export interface ReportCoverage {
  reported: number;
  total: number;
  /** The live test lines that are not reported, named. */
  outstanding: string[];
}

export function reportCoverage(items: readonly OrderItem[]): ReportCoverage {
  const live = items.filter((item) => item.test !== null && item.status !== "CANCELLED");

  return {
    reported: live.filter((item) => item.status === "COMPLETED").length,
    total: live.length,
    outstanding: live
      .filter((item) => item.status !== "COMPLETED")
      .map((item) => item.test?.name ?? "A test"),
  };
}

/** How a report's patient reads on one line. */
export function reportPatientName(report: Report): string {
  if (!report.patient) return "—";
  return [report.patient.firstName, report.patient.lastName].filter(Boolean).join(" ");
}

/**
 * How a failed render reads — docs/UI_IMPLEMENTATION_PLAN.md UI-9 task 6.
 *
 * **503 is not an error in the request.** Rendering needs Chromium, and
 * when there is none the server answers 503 rather than 500 precisely
 * because the request was fine and a dependency was not
 * (`chromium-pdf.renderer.ts`). A receptionist who sees "something went
 * wrong" will try again and again; one who is told the renderer is not
 * installed will tell somebody who can install it.
 *
 * The server's own message is passed through rather than summarised: it
 * names both fixes, and whoever reads it is deploying.
 */
export interface RenderFailure {
  tone: "warning" | "error";
  title: string;
  message: string;
}

export function renderFailure(caught: unknown, fallback: string): RenderFailure {
  if (caught instanceof ApiError && caught.status === 503) {
    return {
      tone: "warning",
      title: "The report renderer is unavailable",
      message: caught.message,
    };
  }

  return {
    tone: "error",
    title: "Could not render the report",
    message: caught instanceof ApiError ? caught.message : fallback,
  };
}
