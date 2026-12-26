/**
 * The report document — `GET /api/v1/orders/:id/report/preview`.
 *
 * The same flat, fully-resolved structure the PDF is rendered from
 * (`ReportDocument` on the server), as JSON: every name, age, range and
 * image is settled before it arrives, so nothing here has to ask a
 * question to draw a page.
 *
 * ## It is read to draw the report
 *
 * It used to declare only the handful of fields the context rail showed,
 * because the screen embedded the server's PDF and a browser-drawn layout
 * was ruled out. **That was reversed by explicit instruction on
 * 2026-12-21**: `ReportSheet` lays the document out on screen from this
 * model, and the stored PDF remains the artifact a released version hands
 * back.
 *
 * The one rule that survives the reversal, because it is what keeps the two
 * renderings from disagreeing: **nothing here is composed in the browser.**
 * Every string on the page comes from this model — the wording, the
 * grouping, the reference ranges, the attribution, the age. The browser
 * chooses how it is painted and nothing about what it says.
 */
import type { DocumentChrome } from "@/features/document-templates/types";

export interface ReportDocument {
  branch: ReportBranch;
  patient: ReportPatient;
  order: ReportOrder;
  /** Null for a preview: nothing has been stored, so there is no number. */
  report: { number: string; version: number; releasedAt: string | null } | null;
  /** Registered, collected, received, reported — the four stamps. */
  timeline: ReportTimeline;
  /** Ordered tests with nothing signed off yet. Empty on a complete report. */
  awaiting: readonly string[];
  sections: readonly ReportDocumentSection[];
  signatories: readonly ReportSignatory[];
  generatedAt: string;
  /** The banner across the page, or null once there is a real report. */
  watermark: string | null;
  /**
   * The furniture this document prints in
   * (docs/UI_IMPLEMENTATION_PLAN.md §AD).
   *
   * Travels with the model because they are one document: `ReportSheet`
   * draws this on screen while `ReportHtmlService` draws the same model on
   * paper, and the pair is only safe while **neither composes anything**
   * (§Y.4). A screen that took the body from the model and the head from
   * nothing would be exactly the divergence that rule prevents.
   *
   * Optional, so a fixture or an older response without one still draws —
   * as the pre-template document did, which is what keeps this file's
   * suite meaning what it meant.
   */
  chrome?: DocumentChrome;
}

export interface ReportBranch {
  name: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  accreditationNumber: string | null;
  /** The uploaded letterhead, already inlined as a data URI. */
  letterhead: string | null;
  footer: string | null;
}

export interface ReportPatient {
  name: string;
  code: string;
  gender: string;
  /** Already computed — "45 y", "7 m", "—". Never arithmetic in a browser. */
  age: string;
  /** The age was derived from a stated age rather than a birth date. */
  ageIsEstimated: boolean;
}

export interface ReportOrder {
  number: string;
  placedAt: string;
  priority: string;
  referringDoctor: string | null;
}

export interface ReportTimeline {
  registeredAt: string;
  collectedAt: string | null;
  receivedAt: string | null;
  /** When this version of the document was produced. Null for a preview. */
  reportedAt: string | null;
}

export interface ReportSignatory {
  name: string;
  designation: string | null;
  registrationNumber: string | null;
  /** The signature image, inlined. Null where none was uploaded. */
  signature: string | null;
}

export interface ReportAttribution {
  name: string;
  designation: string | null;
  registrationNumber: string | null;
}

export interface ReportSpecimen {
  barcode: string | null;
  collectedAt: string | null;
  receivedAt: string | null;
}

interface ReportSectionBase {
  testName: string;
  testCode: string;
  method: string | null;
  departmentName: string | null;
  specimen: ReportSpecimen | null;
  /**
   * Nothing has been stated against this line yet.
   *
   * A preview prints the form the result will fill in — parameters, units
   * and the ranges that will interpret them, with no values. A generated
   * report never carries one: it prints verified findings and stays silent
   * about the rest.
   */
  pending: boolean;
  verified: boolean;
  verifiedBy: ReportAttribution | null;
  verifiedAt: string | null;
}

export type QuantitativeFlag = "LOW" | "HIGH" | "CRITICAL_LOW" | "CRITICAL_HIGH" | "NORMAL";

export interface QuantitativeRow {
  parameter: string;
  /** The value as text. Never a number — see docs/DATABASE.md §2. */
  value: string;
  unit: string | null;
  /** `6 – 8.3`, `< 5`, or null where no range applied to this patient. */
  referenceRange: string | null;
  flag: QuantitativeFlag | null;
}

export interface IsolateBlock {
  organism: string;
  colonyCount: string | null;
  note: string | null;
  susceptibilities: readonly {
    antibiotic: string;
    interpretation: "SUSCEPTIBLE" | "INTERMEDIATE" | "RESISTANT";
    mic: string | null;
  }[];
}

export interface CultureBlock {
  result: string | null;
  colonyCount: string | null;
  note: string | null;
  isolates: readonly IsolateBlock[];
}

export interface NarrativeBlock {
  grossDescription: string | null;
  microscopy: string | null;
  impression: string | null;
  note: string | null;
}

/**
 * The three layouts a section reports in.
 *
 * A discriminated union, as on the server, so the sheet cannot render a
 * susceptibility grid with no isolates or a narrative with a reference
 * range column.
 */
export type ReportDocumentSection =
  | (ReportSectionBase & { kind: "QUANTITATIVE"; rows: readonly QuantitativeRow[] })
  | (ReportSectionBase & { kind: "MICROBIOLOGY"; culture: CultureBlock })
  | (ReportSectionBase & { kind: "NARRATIVE"; narrative: NarrativeBlock });
