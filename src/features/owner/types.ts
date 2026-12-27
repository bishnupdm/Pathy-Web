/** What the owner's pages and the price page are told (docs/API.md §26). Amounts are rupees, as text. */

export type Cycle = "MONTHLY" | "YEARLY";

export interface Plan {
  id: string;
  name: string;
  description: string;
  monthlyPrice: string | null;
  yearlyPrice: string | null;
  /** Null is no limit. */
  maxBranches: number | null;
  maxCasesPerMonth: number | null;
  reportsIncluded: boolean;
}

/**
 * What choosing it would mean for this laboratory.
 *
 * BUY no paid plan is running · TODAY a bigger one, less what is unused ·
 * NEXT from the next payment · CURRENT what they have
 */
export interface Offer {
  cycle: Cycle;
  price: string;
  credit: string;
  starts: "BUY" | "TODAY" | "NEXT" | "CURRENT";
}

export interface PlatformInvoice {
  id: string;
  status: "DUE" | "PAID" | "VOID";
  /** Given when it is paid. */
  number: string | null;
  planName: string;
  cycle: Cycle;
  startsWhenPaid: boolean;
  price: string;
  credit: string;
  taxRate: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
  dueAt: string;
  paidAt: string | null;
  periodStartsAt: string | null;
  periodEndsAt: string | null;
  paidHow: "ONLINE" | "BY_HAND" | null;
}

export interface BillingDetails {
  name: string;
  address: string;
  stateCode: string;
  gstin: string | null;
}

export interface PlanView {
  stage: "NONE" | "TRIAL" | "ACTIVE" | "DUE" | "RESTRICTED";
  coveredUntil: string | null;
  restrictedFrom: string | null;
  cancelled: boolean;
  plan: {
    id: string;
    name: string;
    cycle: Cycle;
    price: string;
    maxBranches: number | null;
    maxCasesPerMonth: number | null;
  } | null;
  next: { name: string; cycle: Cycle } | null;
  reportsIncluded: boolean;
  usage: { branches: number; casesThisMonth: number };
  details: BillingDetails | null;
  onSale: boolean;
  payOnline: boolean;
  /** Prices are before this. Null when none is charged. */
  taxRate: string | null;
  plans: (Plan & { offers: Offer[] })[];
  /** The one to pay first, then those paid. */
  invoices: PlatformInvoice[];
  seller: { name: string; email: string; phone: string };
  states: Record<string, string>;
}
