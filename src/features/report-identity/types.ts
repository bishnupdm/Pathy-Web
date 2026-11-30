/**
 * A branch's report identity (docs/API.md §18, docs/PHASES.md Phase 12.1).
 *
 * What the laboratory prints at the head and foot of a report, and who is
 * authorised to sign one.
 */
export interface Signatory {
  id: string;
  branchId: string;
  userId: string | null;
  name: string;
  designation: string | null;
  registrationNumber: string | null;
  signatureFileId: string | null;
  displayOrder: number;
  status: "ACTIVE" | "INACTIVE";
}

export interface ReportIdentity {
  branchId: string;
  /** What staff call the place. Distinct from `legalName` on purpose. */
  branchName: string;
  /**
   * The entity accountable for the report. A report prints this and falls
   * back to `branchName` only when it is unset — printing the branch name
   * where the legal name belongs is a compliance problem, not a cosmetic
   * one (docs/DATABASE.md §5.1).
   */
  legalName: string | null;
  accreditationNumber: string | null;
  /** The address block. Plain text; line breaks are kept. */
  address: string | null;
  phone: string | null;
  email: string | null;
  reportFooter: string | null;
  letterheadFileId: string | null;
  signatories: Signatory[];
}

/** What an image upload may be. SVG is refused — it can carry script. */
export const IMAGE_ACCEPT = "image/png,image/jpeg,image/webp";

/** Two megabytes, the same cap the server enforces. */
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
