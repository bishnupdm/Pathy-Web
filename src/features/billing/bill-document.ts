/**
 * The bill document, as `GET /api/v1/invoices/:id/bill` returns it
 * (docs/UI_IMPLEMENTATION_PLAN.md §T.5).
 *
 * A mirror of the server's `BillDocument`, and nothing more. There is no
 * second assembly here: the browser does not decide what is on the bill, it
 * renders what the server resolved. That is what makes the preview on the
 * screen and the PDF the printer produces **one document** rather than two
 * compositions that agree until somebody edits one (§T.7 note 1).
 *
 * Every amount is a **decimal string**, not a number — NUMERIC cannot
 * survive a round trip through a double (docs/DATABASE.md §2) — and nothing
 * here parses one. `totalInWords` and `paidInWords` arrive already written
 * out, for the same reason: the figure and its transcription are produced
 * once, together, from one value.
 */

export interface BillBranch {
  name: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  /** A data URI the server inlined, or null where no letterhead is set. */
  letterhead: string | null;
  footer: string | null;
}

export interface BillPatient {
  name: string;
  code: string;
  gender: string;
  /** Already computed — "28 y", "7 m", "—". The browser does no date maths. */
  age: string;
  ageIsEstimated: boolean;
  phone: string | null;
}

export interface BillIdentityBlock {
  number: string;
  raisedAt: string;
  status: string;
}

export interface BillOrderBlock {
  number: string;
  placedAt: string;
  referringDoctor: string | null;
  visitNumber: string | null;
}

export interface BillLine {
  serial: number;
  label: string;
  isPackage: boolean;
  /** A test the package above it paid for; it carries no money. */
  included: boolean;
  price: string;
  discount: string;
  netAmount: string;
  cancelled: boolean;
  departmentName: string | null;
}

/**
 * What one department's work came to.
 *
 * **Charged figures only.** Money is received against the bill rather than
 * against a department, so there is deliberately no paid or balance column
 * — the server declines to invent one and the screen must not either.
 */
export interface BillDepartmentTotal {
  departmentId: string | null;
  name: string;
  price: string;
  discount: string;
  netAmount: string;
}

export interface BillTotals {
  subtotal: string;
  discount: string;
  tax: string;
  total: string;
  paid: string;
  balance: string;
  totalInWords: string;
  paidInWords: string;
}

export interface BillPaymentLine {
  number: string;
  amount: string;
  /** Already labelled by the server — "Cash", "Bank transfer". */
  method: string;
  reference: string | null;
  paidAt: string;
  receivedBy: string | null;
  voided: boolean;
}

import type { DocumentChrome } from "@/features/document-templates/types";

export interface BillDocument {
  branch: BillBranch;
  patient: BillPatient;
  bill: BillIdentityBlock;
  order: BillOrderBlock;
  lines: readonly BillLine[];
  departments: readonly BillDepartmentTotal[];
  totals: BillTotals;
  /** Completed payments only — the paper states what was received. */
  payments: readonly BillPaymentLine[];
  generatedAt: string;
  /** "CANCELLED" for a withdrawn bill, null otherwise. */
  watermark: string | null;
  /**
   * The furniture this document prints in
   * (docs/UI_IMPLEMENTATION_PLAN.md §AD).
   *
   * Resolved from the **version the invoice was stamped with**, so a bill
   * opened six weeks later shows on screen what the patient is holding
   * rather than what the laboratory prints today.
   *
   * Optional, so a fixture without one still draws exactly what this
   * screen drew before templates existed.
   */
  chrome?: DocumentChrome;
}
