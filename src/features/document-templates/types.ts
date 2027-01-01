/**
 * Document templates, as the API carries them
 * (docs/API.md §22, docs/UI_IMPLEMENTATION_PLAN.md §AD).
 *
 * A transcription of the server's shapes, not a second definition of them.
 * Every value here was decided by `DocumentTemplatesService` or
 * `BrandingService`; the browser chooses how it is drawn and nothing about
 * what it says — the same rule `features/reports/document-model.ts`
 * already states for the report document.
 */

export const DOCUMENT_TYPES = ["REPORT", "INVOICE", "RECEIPT"] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

/** `FULL_PAGE` is one A4 image behind the whole sheet, not a band. */
export type ChromeMode = "NONE" | "BUILT" | "UPLOAD" | "FULL_PAGE";
export type ImageFit = "CONTAIN" | "COVER" | "FILL";
export type Alignment = "LEFT" | "CENTER" | "RIGHT";
export type HeaderLayout = "LOGO_LEFT" | "LOGO_CENTER" | "LOGO_RIGHT";
export type PageSize = "A4" | "A5";
/** How a `BUILT` band is composed — a layout, never a palette. */
export type DocumentTheme = "CLASSIC" | "CURVE" | "BOLD" | "ELEGANT";
export type DocumentFont = "HELVETICA" | "ARIAL" | "TIMES" | "GEORGIA" | "SYSTEM";

/** The size a report's results print in. `usual` is what it was before there was a choice. */
export const TEXT_SIZE_PX = { min: 10, max: 18, usual: 12.7 } as const;

/** Where the patient's block stops growing, so that its columns never meet. */
export const TEXT_BLOCK_MAX_PX = { A4: 16, A5: 12.7 } as const;

/** What each document type is called on screen, and what it is for. */
export const DOCUMENT_LABELS: Record<DocumentType, { label: string; blurb: string }> = {
  REPORT: {
    label: "Report",
    blurb: "The clinical document a patient and their doctor read.",
  },
  INVOICE: {
    label: "Bill",
    blurb: "What was charged, what was paid and what is still owing.",
  },
  RECEIPT: {
    label: "Receipt",
    blurb: "Acknowledges one payment against a bill.",
  },
};

export interface Branding {
  name: string | null;
  tagline: string | null;
  logoFileId: string | null;
  secondaryLogoFileId: string | null;
  registrationNumber: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  website: string | null;
  primaryColor: string | null;
  secondaryColor: string | null;
  textColor: string | null;
  accentColor: string | null;
  fontFamily: DocumentFont;
  version: number;
}

export interface DocumentTemplate {
  id: string;
  /**
   * Server-owned, and **declared here on purpose**.
   *
   * The view extends the entity, so these three arrive whether or not the
   * browser wants them — and `forbidNonWhitelisted` means echoing one back
   * in a `PUT` is a 400 rather than a field quietly ignored. Declaring
   * them is what lets `templateBody` strip them under the type checker
   * instead of by memory.
   */
  tenantId: string;
  createdAt: string;
  updatedAt: string;
  branchId: string | null;
  documentType: DocumentType;
  name: string;
  status: "ACTIVE" | "INACTIVE";
  theme: DocumentTheme;

  pageSize: PageSize;
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;

  headerMode: ChromeMode;
  headerFileId: string | null;
  /** The whole-page letterhead, for `FULL_PAGE`. */
  pageImageFileId: string | null;
  /** Clear space from the paper's edge, under `FULL_PAGE` only. */
  letterheadTopMm: number;
  letterheadBottomMm: number;
  /** The header to go back to when the letterhead is switched off. */
  designHeaderMode: Exclude<ChromeMode, "FULL_PAGE">;
  headerHeightMm: number;
  headerFit: ImageFit;
  headerAlign: Alignment;
  headerLayout: HeaderLayout;
  headerShowLogo: boolean;
  headerShowTagline: boolean;
  headerShowContact: boolean;
  headerShowAddress: boolean;
  headerShowWebsite: boolean;
  headerRepeat: boolean;
  headerRule: boolean;

  footerMode: ChromeMode;
  footerFileId: string | null;
  footerHeightMm: number;
  footerFit: ImageFit;
  footerAlign: Alignment;
  footerShowContact: boolean;
  footerShowPageNumbers: boolean;
  footerRepeat: boolean;
  footerRule: boolean;
  footerAccreditationText: string | null;
  footerCertificationText: string | null;
  footerRegistrationText: string | null;
  footerDisclaimerText: string | null;
  footerThankYouText: string | null;

  title: string | null;
  showBarcode: boolean;
  showBodyWatermark: boolean;
  showReferringDoctor: boolean;
  showPatientContact: boolean;
  textSizePx: number;
  showUnits: boolean;
  showReferenceRanges: boolean;
  showAbnormalFlags: boolean;
  showMethod: boolean;
  showSpecimen: boolean;
  showTimeline: boolean;
  showSignatures: boolean;
  signatureHeightMm: number;
  showDepartmentTotals: boolean;
  showPaymentHistory: boolean;
  showAmountInWords: boolean;
  showBalanceDue: boolean;
  showReceivedBy: boolean;
  bodyNote: string | null;
  disclaimer: string | null;

  version: number;
  /** True when this row is a branch's override rather than the default. */
  isOverride: boolean;
  currentVersionNumber: number | null;
}

// -------------------------------------------------------- resolved chrome

export interface ChromePalette {
  primary: string;
  secondary: string;
  text: string;
  /** The brand accent — the curve, the icon discs, the badge rules. */
  accent: string;
}

export interface ChromePage {
  size: PageSize;
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
}

export type ContactGlyph = "PHONE" | "EMAIL" | "PLACE" | "WEB";

export interface ChromeHeader {
  mode: ChromeMode;
  theme: DocumentTheme;
  heightMm: number;
  align: Alignment;
  repeat: boolean;
  rule: boolean;
  fit: ImageFit;
  layout: HeaderLayout;
  /** Already inlined as a data URI by the server. */
  image: string | null;
  logo: string | null;
  secondaryLogo: string | null;
  name: string;
  tagline: string | null;
  contact: readonly string[];
  /** What each `contact` entry is. Absent from older stored versions. */
  contactKinds?: readonly ContactGlyph[];
  address: string | null;
  registrationNumber: string | null;
}

export interface ChromeFooter {
  mode: ChromeMode;
  theme: DocumentTheme;
  heightMm: number;
  align: Alignment;
  repeat: boolean;
  rule: boolean;
  fit: ImageFit;
  image: string | null;
  contact: readonly string[];
  showPageNumbers: boolean;
  /** Absent from versions stored before a letterhead could carry them. */
  numbersOnLetterhead?: boolean;
  /** Only the lines the laboratory wrote. Never a seeded claim. */
  lines: readonly string[];
  disclaimer: string | null;
}

export interface ChromeBody {
  showBarcode: boolean;
  /** A faint motif behind the body, in the accent ink. */
  showWatermark: boolean;
  showReferringDoctor: boolean;
  showPatientContact: boolean;
  /** The report's alone. Absent from a bill, and from versions stored before it. */
  textSizePx?: number;
  showUnits: boolean;
  showReferenceRanges: boolean;
  showAbnormalFlags: boolean;
  showMethod: boolean;
  showSpecimen: boolean;
  showTimeline: boolean;
  showSignatures: boolean;
  signatureHeightMm: number;
  showDepartmentTotals: boolean;
  showPaymentHistory: boolean;
  showAmountInWords: boolean;
  showBalanceDue: boolean;
  showReceivedBy: boolean;
  note: string | null;
  disclaimer: string | null;
}

export interface DocumentChrome {
  documentType: DocumentType;
  templateId: string;
  theme: DocumentTheme;
  /**
   * A whole-page letterhead, already inlined. Null unless the header mode
   * is `FULL_PAGE`.
   *
   * A property of the page rather than of a band: painted behind the whole
   * sheet, and while it is present no band is drawn at all. The band
   * heights still reserve their space so body text cannot run over the
   * artwork's own head and foot.
   */
  pageImage: string | null;
  page: ChromePage;
  palette: ChromePalette;
  fontStack: string;
  header: ChromeHeader | null;
  footer: ChromeFooter | null;
  body: ChromeBody;
  title: string | null;
}

/** What an image upload may be. SVG is refused — it can carry script. */
export const IMAGE_ACCEPT = "image/png,image/jpeg,image/webp";

/** Two megabytes, the same cap the server enforces. */
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
