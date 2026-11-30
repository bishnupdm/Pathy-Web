/**
 * Reports (docs/API.md §20, docs/PHASES.md Phase 12.2).
 *
 * The report is the identity — its number never changes. What changes is
 * which version is current, and every previous one stays retrievable with
 * the PDF it was released as.
 */
export type ReportStatus = "GENERATED" | "RELEASED" | "AMENDED";

export interface ReportVersion {
  id: string;
  reportId: string;
  versionNumber: number;
  fileId: string;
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

/** How a report's patient reads on one line. */
export function reportPatientName(report: Report): string {
  if (!report.patient) return "—";
  return [report.patient.firstName, report.patient.lastName].filter(Boolean).join(" ");
}
