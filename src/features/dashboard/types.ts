/** The dashboard payload — mirrors `DashboardService` on the server. */

import type { PaymentMethod, PaymentStatus } from "@/features/billing/types";

export interface UrgentOrder {
  id: string;
  orderNumber: string;
  priority: string;
  status: string;
  createdAt: string;
  patientName: string | null;
  patientCode: string | null;
}

export interface PendingSample {
  id: string;
  barcode: string;
  createdAt: string;
  sampleTypeName: string | null;
  orderNumber: string | null;
  priority: string | null;
  patientName: string | null;
  patientCode: string | null;
}

/** One ordered test waiting for a verifier (docs/PHASES.md Phase 11.5). */
export interface AwaitingResult {
  orderItemId: string;
  orderId: string;
  orderNumber: string;
  priority: string;
  testName: string | null;
  departmentName: string | null;
  submittedAt: string | null;
  patientName: string | null;
  patientCode: string | null;
}

/** One report nobody has sent (docs/PHASES.md Phase 12.2). */
export interface AwaitingReport {
  id: string;
  reportNumber: string;
  status: string;
  generatedAt: string | null;
  patientName: string | null;
  patientCode: string | null;
}

export interface UnpaidInvoice {
  id: string;
  invoiceNumber: string;
  /** NUMERIC as a string. Formatted through `Intl`, never parsed to a number. */
  balanceAmount: string;
  total: string;
  status: string;
  createdAt: string;
  patientName: string | null;
  patientCode: string | null;
}

export interface RecentPayment {
  id: string;
  paymentNumber: string;
  amount: string;
  method: PaymentMethod;
  status: PaymentStatus;
  paidAt: string;
  invoiceId: string;
  invoiceNumber: string;
  patientName: string | null;
  patientCode: string | null;
}

/**
 * Each section is **absent**, not empty, when the caller lacks the
 * permission for the screen it links to. A section that is present but
 * zero is a real empty queue; a section that is missing is one this person
 * is not allowed to see. The screen must not render them the same way.
 */
export interface DashboardSummary {
  date: string;
  branchIds: string[];
  /** The first steps, sent to the owner of a new laboratory. */
  setup?: { details: boolean; tests: boolean; team: boolean; firstCase: boolean };
  orders?: {
    today: number;
    active: number;
    urgent: UrgentOrder[];
  };
  samples?: {
    awaitingCollection: number;
    awaitingReception: number;
    /**
     * Absent — not zero — for a caller who cannot read results. The figure
     * is about specimens but the screen it links to is the result sheet,
     * so it follows that screen's permission.
     */
    awaitingResults?: number;
    oldestPending: PendingSample[];
  };
  /**
   * §25's "Results Awaiting Verification", arriving with Phase 11.5 — the
   * slice that gives it data. The one still missing, reports awaiting
   * release, belongs to Phase 12.2 and stays absent rather than zero.
   */
  results?: {
    awaitingVerification: number;
    oldestAwaiting: AwaitingResult[];
  };
  /**
   * §25's last tile, arriving with Phase 12.2 — the slice that gives it
   * data. With this, none of the six §25 named is absent any more.
   */
  reports?: {
    awaitingRelease: number;
    oldestAwaiting: AwaitingReport[];
  };
  billing?: {
    outstanding: string;
    unpaidCount: number;
    unpaid: UnpaidInvoice[];
    /** Newest first. Absent for a caller who may not read payments. */
    recentPayments?: RecentPayment[];
  };
}
