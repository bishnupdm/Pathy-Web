import { formatDecimal } from "@/lib/format";
import type { StatusTone } from "@/styles/tokens";
import type { Patient } from "@/features/patients/types";
import type { OrderItemStatus, OrderPriority, OrderStatus } from "@/features/orders/types";
import type { SampleStatus } from "@/features/samples/types";

export type ResultStatus = "DRAFT" | "SUBMITTED" | "UNDER_VERIFICATION" | "VERIFIED" | "RELEASED";
export type ResultFlag = "NORMAL" | "LOW" | "HIGH" | "CRITICAL_LOW" | "CRITICAL_HIGH";
export type ParameterDataType = "NUMERIC" | "TEXT" | "OPTION" | "BOOLEAN";

/** The bounds a value was interpreted against (docs/DATABASE.md §13). */
export interface ReferenceRange {
  id: string;
  gender: "MALE" | "FEMALE" | "OTHER" | "ANY";
  ageMin: number | null;
  ageMax: number | null;
  ageUnit: "DAY" | "MONTH" | "YEAR";
  lowValue: string | null;
  highValue: string | null;
  criticalLow: string | null;
  criticalHigh: string | null;
  effectiveFrom: string;
  effectiveTo: string | null;
}

/**
 * One measured value (docs/DATABASE.md §25).
 *
 * `value` and `deltaPercent` are decimal **strings**. Nothing here parses
 * one to a number: a laboratory value rounded through a JavaScript double
 * is wrong in a way nobody can see on screen (docs/DATABASE.md §2).
 */
export interface Result {
  id: string;
  orderItemId: string;
  testParameterId: string;
  sampleId: string | null;
  branchId: string;
  value: string | null;
  unit: string | null;
  flag: ResultFlag | null;
  status: ResultStatus;
  referenceRangeId: string | null;
  previousResultId: string | null;
  deltaPercent: string | null;
  enteredBy: string | null;
  verifiedBy: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  /** The range it was stated against, where the answer carries it. */
  referenceRange?: ReferenceRange | null;
}

export interface SheetParameter {
  id: string;
  name: string;
  code: string;
  dataType: ParameterDataType;
  unit: string | null;
  isCalculated: boolean;
  formula: string | null;
  displayOrder: number;
}

export interface SheetRow {
  parameter: SheetParameter;
  /**
   * The units this parameter can be switched between, its own included. Empty
   * for most, and absent from a server older than this screen.
   */
  unitChoices?: string[];
  options: { id: string; value: string; label: string | null }[];
  result: Result | null;
  referenceRange: ReferenceRange | null;
  /** This patient's last reported value for the same parameter. */
  previous: { value: string; unit: string | null; at: string } | null;
  criticalAcknowledged: boolean;
  /** Why a verifier sent this value back, while it still stands sent back. */
  returnedReason: string | null;
}

/** Everything `GET /api/v1/order-items/:id/results` answers with. */
export interface EntrySheet {
  orderItem: {
    id: string;
    orderId: string;
    status: OrderItemStatus;
    test: { id: string; name: string; code: string; method: string | null } | null;
    order: {
      id: string;
      orderNumber: string;
      status: OrderStatus;
      priority: OrderPriority;
      /**
       * When the registration was taken — the first of the four stamps a
       * report prints, and what the context rail states as `Registered`.
       */
      createdAt: string;
      patient?: Patient;
      /**
       * The visit the order hangs off, carrying the referring doctor.
       *
       * Loaded by `ResultLifecycleService.loadSheet` so that every sheet
       * can say who sent the patient — the same fact the report's head
       * resolves (`ReportDocumentService`). Optional throughout: a server
       * that predates that relation omits it, and `Self` is a real answer
       * a visit may carry, so an absent doctor is not an absent visit.
       */
      visit?: {
        id: string;
        visitNumber: string;
        doctor?: { id: string; name: string } | null;
      } | null;
    };
  };
  sample: { id: string; barcode: string; status: SampleStatus; collectedAt: string | null } | null;
  /** When the specimen was taken — what the patient's age was computed at. */
  drawnAt: string;
  enterable: boolean;
  blockedReason: string | null;
  /**
   * Whether submitting hands the sheet to a second person, or finishes it.
   *
   * `REQUIRE_RESULT_VERIFICATION` on the server, carried on the sheet
   * beside `blockedReason` rather than fetched as client configuration: it
   * is the same kind of fact, and the screen has to know it to label its
   * own primary button. A laboratory that signs on submission is told
   * `Submit results`, and one that does not is told `Submit for
   * verification` — the button says what will happen, which is what
   * `docs/DESIGN.md` §35 asks of a high-risk action.
   */
  requiresVerification: boolean;
  rows: SheetRow[];
}

export interface ResultVersion {
  id: string;
  versionNumber: number;
  value: string | null;
  unit: string | null;
  flag: ResultFlag | null;
  status: ResultStatus;
  reason: string | null;
  createdAt: string;
}

export interface CriticalAcknowledgement {
  id: string;
  resultVersion: number;
  notifiedPerson: string;
  notifiedAt: string;
  readBack: string;
  notifiedBy: string | null;
}

/**
 * Result status, mapped to the badge tones of docs/DESIGN.md §6 — which
 * names these five states exactly (§34).
 *
 * Separate from any synchronisation tone: the two vocabularies are never
 * merged into one badge (docs/PRD.md §16).
 */
export const RESULT_TONE: Record<
  ResultStatus,
  "pending" | "submitted" | "verification" | "verified" | "completed"
> = {
  DRAFT: "pending",
  SUBMITTED: "submitted",
  UNDER_VERIFICATION: "verification",
  VERIFIED: "verified",
  RELEASED: "completed",
};

/**
 * `UNDER_VERIFICATION` reads as **"Being reviewed"** rather than "Under
 * verification" — docs/UI_IMPLEMENTATION_PLAN.md §R.2 A-7.
 *
 * It is a claim, not a gate: it says somebody has the sheet open so a
 * second verifier does not start reading the same panel, and `verify`
 * accepts a sheet in either state. The worklist deliberately counts it as
 * still awaiting verification. Wording that made it sound like a completed
 * validation step would describe a second sign-off this laboratory does not
 * have (§R.3 B-1), and that is a safety claim rather than a cosmetic one.
 */
export const RESULT_LABEL: Record<ResultStatus, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Submitted",
  UNDER_VERIFICATION: "Being reviewed",
  VERIFIED: "Verified",
  RELEASED: "Released",
};

/**
 * How an abnormal value reads.
 *
 * Arrows rather than words alone because a technician scans a column of
 * twenty parameters looking for the two that moved — but the word is always
 * there too, since status is never communicated by colour or glyph alone
 * (docs/DESIGN.md §6).
 */
export const FLAG_LABEL: Record<ResultFlag, string> = {
  NORMAL: "Normal",
  LOW: "Low",
  HIGH: "High",
  CRITICAL_LOW: "Critically low",
  CRITICAL_HIGH: "Critically high",
};

export const FLAG_GLYPH: Record<ResultFlag, string> = {
  NORMAL: "",
  LOW: "↓",
  HIGH: "↑",
  CRITICAL_LOW: "↓↓",
  CRITICAL_HIGH: "↑↑",
};

export const FLAG_TONE: Record<ResultFlag, "verified" | "verification" | "rejected"> = {
  NORMAL: "verified",
  LOW: "verification",
  HIGH: "verification",
  CRITICAL_LOW: "rejected",
  CRITICAL_HIGH: "rejected",
};

export function isCritical(flag: ResultFlag | null): boolean {
  return flag === "CRITICAL_LOW" || flag === "CRITICAL_HIGH";
}

/**
 * A stored measurement, as the text a person would have typed to produce
 * it — ready to put back into an input.
 *
 * `numeric(14,4)` pads every value to four decimal places, so a keyed-in
 * `7` reads back as `7.0000`; `formatDecimal` drops the trailing zeros
 * without touching a significant digit. The difference from `formatDecimal`
 * is only what an absent value becomes: an empty box, not an em dash.
 */
export function measurementInput(value: string | null | undefined): string {
  return value === null || value === undefined || value === "" ? "" : formatDecimal(value);
}

/** Whether a value has been stated, and so is no longer a draft. */
const isStated = (row: SheetRow): boolean => row.result !== null && row.result.status !== "DRAFT";

/**
 * The unit a row is read in: a stated value's own, which a later change of unit
 * leaves alone, and otherwise the one the parameter is entered in now.
 */
export const unitOf = (row: SheetRow): string | null =>
  isStated(row) ? (row.result?.unit ?? null) : row.parameter.unit;

/** The range beside it, in that same unit. */
export const rangeOf = (row: SheetRow): ReferenceRange | null =>
  isStated(row) && row.result?.referenceRange !== undefined
    ? row.result.referenceRange
    : row.referenceRange;

/** The units to offer on this row. Nothing where there is only one, or no box to fill. */
export const unitChoicesOf = (sheet: EntrySheet, row: SheetRow): readonly string[] =>
  sheet.enterable && !isStated(row) ? (row.unitChoices ?? []) : [];

/**
 * The unit a number is being typed for, sent with it where the parameter has
 * another one it could be read in. The server refuses the number once the unit
 * is no longer that.
 */
export const typedUnit = (row: SheetRow): { unit?: string | null } =>
  (row.unitChoices ?? []).length > 1 ? { unit: row.parameter.unit } : {};

/**
 * The reference range as a report prints it: `6 – 8.3`.
 *
 * Real ranges are often one-sided — a parameter may have an upper limit and
 * no meaningful lower one — so a missing bound becomes `< x` or `> x`
 * rather than a blank half.
 */
export function formatRange(range: ReferenceRange | null): string {
  if (!range) return "—";

  const low = measurementInput(range.lowValue);
  const high = measurementInput(range.highValue);

  if (low && high) return `${low} – ${high}`;
  if (high) return `< ${high}`;
  if (low) return `> ${low}`;
  return "—";
}

/** `+100%` / `−12.5%`, with the sign a clinician reads as direction. */
export function formatDelta(deltaPercent: string | null): string | null {
  if (deltaPercent === null) return null;

  const trimmed = measurementInput(deltaPercent);
  if (trimmed === "" || trimmed === "0") return "no change";

  return trimmed.startsWith("-") ? `${trimmed.replace("-", "−")}%` : `+${trimmed}%`;
}

// ---------------------------------------------------------------- Phase 11.5

/**
 * How far along one ordered test is, as the worklist reports it
 * (docs/PHASES.md Phase 11.5).
 *
 * Derived on the server from the results on the line, never here: the list
 * is paginated, and a stage computed in the browser would disagree with the
 * total the server counted.
 */
export type WorklistStage = "PENDING" | "IN_PROGRESS" | "AWAITING_VERIFICATION";

export const WORKLIST_STAGES: readonly WorklistStage[] = [
  "PENDING",
  "IN_PROGRESS",
  "AWAITING_VERIFICATION",
];

export const STAGE_LABEL: Record<WorklistStage, string> = {
  PENDING: "Not started",
  IN_PROGRESS: "In progress",
  AWAITING_VERIFICATION: "Awaiting verification",
};

export const STAGE_TONE: Record<WorklistStage, "pending" | "processing" | "submitted"> = {
  PENDING: "pending",
  IN_PROGRESS: "processing",
  AWAITING_VERIFICATION: "submitted",
};

/** One line of the department worklist. */
export interface WorklistRow {
  orderItemId: string;
  orderId: string;
  orderNumber: string;
  priority: OrderPriority;
  branchId: string;
  stage: WorklistStage;
  test: { id: string; name: string; code: string; resultType: ResultType } | null;
  department: { id: string; name: string } | null;
  patient: { id: string; name: string; code: string | null } | null;
  sample: { id: string; barcode: string; receivedAt: string | null } | null;
  elapsedMinutes: number | null;
  turnaroundTarget: number | null;
  breached: boolean;
}

/**
 * Which discipline a test reports in (docs/PHASES.md Phase 11.1).
 *
 * The worklist carries every discipline because every one of them is work
 * the laboratory owes — a list that omitted one would quietly under-report
 * the queue. All three have an entry screen since Phases 11.3 and 11.4, and
 * `resultHref` is the single place that decides which (below).
 */
export type ResultType = "QUANTITATIVE" | "MICROBIOLOGY" | "NARRATIVE";

export const RESULT_TYPE_LABEL: Record<ResultType, string> = {
  QUANTITATIVE: "Quantitative",
  MICROBIOLOGY: "Microbiology",
  NARRATIVE: "Narrative",
};

/**
 * An elapsed interval, as a laboratory says it out loud.
 *
 * Minutes below an hour, then hours, then days — "3 d 4 h" is read at a
 * glance where "4,560 min" has to be worked out.
 */
export function formatElapsed(minutes: number | null): string {
  if (minutes === null) return "—";
  if (minutes < 60) return `${String(Math.max(minutes, 0))} min`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${String(hours)} h ${String(minutes % 60)} min`;

  return `${String(Math.floor(hours / 24))} d ${String(hours % 24)} h`;
}

/**
 * The sheet's own state: the **furthest behind** any stated parameter on
 * it, or null where nothing has been stated.
 *
 * A panel with four verified values and one still submitted is a panel that
 * is not verified, and rounding that up would tell a verifier the job was
 * done. A parameter with nothing in it is not a state the sheet is in at
 * all — a blank draft is ordinary work in progress, not a state to report.
 */
export function sheetStatus(sheet: EntrySheet): ResultStatus | null {
  const order: ResultStatus[] = [
    "DRAFT",
    "SUBMITTED",
    "UNDER_VERIFICATION",
    "VERIFIED",
    "RELEASED",
  ];

  let lowest: ResultStatus | null = null;

  for (const row of sheet.rows) {
    const status = row.result?.status;
    // A parameter with nothing in it is not a state the sheet is in.
    if (!status || row.result?.value === null) continue;
    if (lowest === null || order.indexOf(status) < order.indexOf(lowest)) lowest = status;
  }

  return lowest;
}

/** Results that have been stated and are waiting for somebody to sign them. */
export function awaitingVerification(sheet: EntrySheet): SheetRow[] {
  return sheet.rows.filter(
    (row) => row.result?.status === "SUBMITTED" || row.result?.status === "UNDER_VERIFICATION",
  );
}

/** Results a correction would supersede. */
export function amendable(sheet: EntrySheet): SheetRow[] {
  return sheet.rows.filter(
    (row) =>
      !row.parameter.isCalculated &&
      (row.result?.status === "VERIFIED" || row.result?.status === "RELEASED"),
  );
}

/** A sheet with nothing left to submit or to sign, so its report comes next. */
export interface SignedOff {
  /** When the last value that no released report carries was signed. Null where all are on one. */
  newest: string | null;
  /** How many of the test's values nobody filled in. */
  empty: number;
}

/** Null while anything stated is still a draft or waits for a signature. */
export function signedOff(
  stated: readonly Pick<Result, "status" | "updatedAt">[],
  empty = 0,
): SignedOff | null {
  if (stated.length === 0) return null;
  if (stated.some(({ status }) => status !== "VERIFIED" && status !== "RELEASED")) return null;

  // One spelling of a moment, so the latest is also the last in order.
  const held = stated.filter(({ status }) => status === "VERIFIED").map((one) => one.updatedAt);
  return { newest: held.sort().at(-1) ?? null, empty };
}

/**
 * How one parameter's line reads — what the entry grid's row treatment keys
 * on (docs/UI_IMPLEMENTATION_PLAN.md §F.14).
 *
 * Two states beyond the five a result can be in:
 *
 * - **`BLANK`** — nothing has been stated. An empty draft, or a calculated
 *   parameter whose inputs are incomplete. **It is not an error and must
 *   not look like one** (docs/UI_UX.md §11.5): a partially reported panel
 *   carries one as a matter of course, and the worklist and order
 *   completion both ignore it.
 * - **`RETURNED`** — a verifier sent this value back, and the withdrawal
 *   still stands. The server reports `returnedReason` only while the
 *   current version is that withdrawal, so a re-stated value drops out of
 *   it by itself; nothing here works that out.
 *
 * Derived from what the server sent and nothing else. In particular a value
 * is never read as verified because the sheet is: the furthest-behind
 * parameter is what `sheetStatus` reports, and each row still says its own
 * state.
 */
export type RowState = "BLANK" | "RETURNED" | ResultStatus;

export function rowState(row: SheetRow): RowState {
  if (row.returnedReason !== null) return "RETURNED";
  if (!row.result || row.result.value === null) return "BLANK";
  return row.result.status;
}

export const ROW_STATE_LABEL: Record<RowState, string> = {
  ...RESULT_LABEL,
  BLANK: "Not entered",
  RETURNED: "Sent back",
};

export const ROW_STATE_TONE: Record<RowState, StatusTone> = {
  ...RESULT_TONE,
  BLANK: "neutral",
  RETURNED: "rejected",
};

/**
 * A version's marker on the history timeline.
 *
 * Decorative only: every entry carries its status as a badge in words, and
 * the marker is there to let the eye find the amendments down a long
 * column (docs/DESIGN.md §6, §66).
 */
export const VERSION_TONE: Record<ResultStatus, "neutral" | "primary" | "success" | "warning"> = {
  DRAFT: "neutral",
  SUBMITTED: "primary",
  UNDER_VERIFICATION: "warning",
  VERIFIED: "success",
  RELEASED: "success",
};

// ------------------------------------------------- Phases 11.3 and 11.4

/**
 * Where a result is entered, given the discipline its test reports in
 * (docs/PHASES.md Phase 11.1).
 *
 * Three screens, because §17 says three result shapes: a grid of parameters,
 * a susceptibility grid and four sections of prose have nothing in common
 * below the header. One helper, so that every place which links to result
 * entry — the worklist, the order, the specimen — sends people to the same
 * one rather than each deciding for itself.
 */
export function resultHref(orderItemId: string, resultType: ResultType | undefined): string {
  switch (resultType) {
    case "MICROBIOLOGY":
      return `/results/${orderItemId}/microbiology`;
    case "NARRATIVE":
      return `/results/${orderItemId}/narrative`;
    default:
      return `/results/${orderItemId}`;
  }
}

/** What a culture grew. NULL is the fourth state: nobody has read the plate. */
export type CultureResult = "NO_GROWTH" | "GROWTH" | "MIXED_GROWTH";

export const CULTURE_RESULTS: readonly CultureResult[] = ["NO_GROWTH", "GROWTH", "MIXED_GROWTH"];

export const CULTURE_LABEL: Record<CultureResult, string> = {
  NO_GROWTH: "No growth",
  GROWTH: "Growth",
  MIXED_GROWTH: "Mixed growth",
};

/** How an isolate answered one antibiotic — S, I, R. */
export type Susceptibility = "SUSCEPTIBLE" | "INTERMEDIATE" | "RESISTANT";

export const SUSCEPTIBILITIES: readonly Susceptibility[] = [
  "SUSCEPTIBLE",
  "INTERMEDIATE",
  "RESISTANT",
];

/**
 * The letters a report prints, and the words beneath them.
 *
 * Both are always rendered: `S` alone is not a label a patient's clinician
 * should have to decode, and status is never carried by a glyph alone
 * (docs/DESIGN.md §6).
 */
export const SUSCEPTIBILITY_LETTER: Record<Susceptibility, string> = {
  SUSCEPTIBLE: "S",
  INTERMEDIATE: "I",
  RESISTANT: "R",
};

export const SUSCEPTIBILITY_LABEL: Record<Susceptibility, string> = {
  SUSCEPTIBLE: "Susceptible",
  INTERMEDIATE: "Intermediate",
  RESISTANT: "Resistant",
};

export const SUSCEPTIBILITY_TONE: Record<Susceptibility, "verified" | "verification" | "rejected"> =
  {
    SUSCEPTIBLE: "verified",
    INTERMEDIATE: "verification",
    RESISTANT: "rejected",
  };

export interface SusceptibilityRow {
  id: string;
  antibioticId: string;
  antibioticName: string;
  antibioticCode: string;
  interpretation: Susceptibility;
  mic: string | null;
}

export interface IsolateRow {
  id: string;
  organismId: string;
  organismName: string;
  organismCode: string;
  gramStain: string | null;
  colonyCount: string | null;
  note: string | null;
  displayOrder: number;
  susceptibilities: SusceptibilityRow[];
}

export interface MicroResult {
  id: string;
  orderItemId: string;
  sampleId: string | null;
  branchId: string;
  cultureResult: CultureResult | null;
  colonyCount: string | null;
  note: string | null;
  status: ResultStatus;
  isolates: IsolateRow[];
  enteredBy: string | null;
  verifiedBy: string | null;
  verifiedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

/** One isolate as a version froze it (docs/DATABASE.md §25.1). */
export interface IsolateSnapshot {
  organismId: string;
  organismName: string;
  organismCode: string;
  colonyCount: string | null;
  note: string | null;
  susceptibilities: {
    antibioticId: string;
    antibioticName: string;
    antibioticCode: string;
    interpretation: Susceptibility;
    mic: string | null;
  }[];
}

export interface MicroVersion {
  id: string;
  versionNumber: number;
  cultureResult: CultureResult | null;
  colonyCount: string | null;
  note: string | null;
  isolates: IsolateSnapshot[];
  status: ResultStatus;
  reason: string | null;
  createdAt: string;
}

/** The header every result sheet carries, whatever its discipline. */
export interface SheetHeader {
  orderItem: EntrySheet["orderItem"];
  sample: EntrySheet["sample"];
  drawnAt: string;
  enterable: boolean;
  blockedReason: string | null;
  /** Whether submitting hands the sheet on, or finishes it — see `EntrySheet`. */
  requiresVerification: boolean;
}

/**
 * What submitting a sheet does, in the words the button and its toast use.
 *
 * ## Why one function and not three strings
 *
 * All three entry screens say this, and a laboratory told "Submitted for
 * verification" by its chemistry sheet and "Submitted and signed off" by
 * its culture sheet would be two screens describing different procedures.
 * The wording follows `requiresVerification` off the sheet, so it can only
 * be wrong in one place.
 *
 * ## Why the wording changes at all
 *
 * A button says what will happen (`docs/DESIGN.md` §45). Where
 * `REQUIRE_RESULT_VERIFICATION` is off, submitting *is* the sign-off: the
 * same transaction writes `VERIFIED` against the submitter and completes
 * the line. "Submit for verification" would name a queue nobody is going
 * to read it from, and a technician who went looking for a verifier would
 * be looking for a step this laboratory does not have.
 *
 * It is said plainly rather than hidden, because the submitter's name does
 * go on the report: `amended` keeps "waiting to be verified again" only
 * where somebody really is waiting.
 */
export function submitWording(sheet: { requiresVerification: boolean }): {
  action: string;
  submitted: string;
  amended: string;
} {
  return sheet.requiresVerification
    ? {
        action: "Submit for verification",
        submitted: "Submitted for verification",
        amended: "Amended — the correction is waiting to be verified again",
      }
    : {
        action: "Submit results",
        submitted: "Submitted and signed off",
        amended: "Amended — the correction is signed off",
      };
}

/** What `GET /api/v1/order-items/:id/micro-result` answers with. */
export interface MicroSheet extends SheetHeader {
  /** What the finding said when this was read; sent back with a save. */
  revision: string;
  result: MicroResult | null;
  organisms: { id: string; name: string; code: string; gramStain: string }[];
  antibiotics: { id: string; name: string; code: string; antibioticClass: string | null }[];
  versions: MicroVersion[];
}

export interface NarrativeResult {
  id: string;
  orderItemId: string;
  sampleId: string | null;
  branchId: string;
  grossDescription: string | null;
  microscopy: string | null;
  impression: string | null;
  note: string | null;
  status: ResultStatus;
  enteredBy: string | null;
  verifiedBy: string | null;
  verifiedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface NarrativeVersion {
  id: string;
  versionNumber: number;
  grossDescription: string | null;
  microscopy: string | null;
  impression: string | null;
  note: string | null;
  status: ResultStatus;
  reason: string | null;
  createdAt: string;
}

/** What `GET /api/v1/order-items/:id/narrative-result` answers with. */
export interface NarrativeSheet extends SheetHeader {
  /** As on `MicroSheet`. */
  revision: string;
  result: NarrativeResult | null;
  templates: {
    id: string;
    name: string;
    code: string;
    grossDescription: string | null;
    microscopy: string | null;
    impression: string | null;
    note: string | null;
  }[];
  versions: NarrativeVersion[];
}

/**
 * The four sections of a narrative report, in the order a report prints
 * them (docs/PHASES.md Phase 11.4).
 *
 * The impression is marked required because it is the diagnosis: the server
 * refuses a submission without one, and so does a CHECK constraint.
 */
export const NARRATIVE_SECTIONS = [
  { key: "grossDescription", label: "Gross description", required: false },
  { key: "microscopy", label: "Microscopy", required: false },
  { key: "impression", label: "Impression", required: true },
  { key: "note", label: "Note", required: false },
] as const;

export type NarrativeSection = (typeof NARRATIVE_SECTIONS)[number]["key"];
