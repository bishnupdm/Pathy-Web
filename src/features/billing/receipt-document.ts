/**
 * The payment receipt document — `GET /api/v1/payments/:id/receipt`
 * (docs/UI_IMPLEMENTATION_PLAN.md §AD.6).
 *
 * A transcription of `ReceiptDocument` on the server. Every amount is the
 * decimal string PostgreSQL derived and the amount in words arrives
 * written out, so nothing here is composed or calculated in the browser —
 * the rule `bill-document.ts` already states for the bill.
 *
 * **A receipt is not a bill.** It acknowledges one payment; a bill states
 * what is owed and lists every payment. Its balance is the balance *after
 * this payment*, which differs from the invoice's current balance the
 * moment a later instalment is taken.
 */

export interface ReceiptPatient {
  name: string;
  code: string;
  gender: string;
  age: string;
  ageIsEstimated: boolean;
  phone: string | null;
}

export interface ReceiptPaymentBlock {
  number: string;
  amount: string;
  method: string;
  reference: string | null;
  paidAt: string;
  receivedBy: string | null;
  voided: boolean;
}

export interface ReceiptInvoiceBlock {
  number: string;
  raisedAt: string;
  status: string;
  total: string;
  /** Both summed in SQL, as they stood at this payment. */
  previouslyPaid: string;
  balanceAfter: string;
}

export interface ReceiptOrderBlock {
  number: string;
  placedAt: string;
  visitNumber: string | null;
  referringDoctor: string | null;
}

export interface ReceiptBranchBlock {
  name: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  letterhead: string | null;
  footer: string | null;
}

import type { DocumentChrome } from "@/features/document-templates/types";

export interface ReceiptDocument {
  branch: ReceiptBranchBlock;
  patient: ReceiptPatient;
  payment: ReceiptPaymentBlock;
  invoice: ReceiptInvoiceBlock;
  order: ReceiptOrderBlock;
  amountInWords: string;
  generatedAt: string;
  watermark: string | null;
  /** Resolved from the version the payment was stamped with. */
  chrome?: DocumentChrome;
}
