import type { PaymentMethod } from "@/features/billing/types";
import type { OrderableTest } from "@/features/orders/types";

/**
 * One department's worth of a bill.
 *
 * A tile adds one of these and removing it takes the whole group with it.
 * It is a **grouping of one order's lines**, not an order of its own: a
 * quick bill produces one order whose items happen to span several
 * departments, exactly as `/registration` does. `tests.department_id` is
 * what puts a line in a group, so nothing here invents a relationship the
 * schema does not have.
 */
export interface InvestigationGroup {
  /** The department. Tiles are the departments catalogue. */
  departmentId: string;
  /** Its name, for the heading — "LAB Investigations". */
  label: string;
  chosen: readonly OrderableTest[];
  /** Money taken against this group. Decimal string; empty means none. */
  paid: string;
  /** A concession on this group. Decimal string; empty means none. */
  discount: string;
  /**
   * Where the specimen was drawn, or null when the optional field has been
   * removed. Null and "" are different: one is "not asked", the other is
   * "asked and left blank".
   */
  collectedAt: string | null;
}

/** Whether the bill's own discount is a sum of money or a percentage. */
export type DiscountMode = "AMOUNT" | "PERCENT";

/**
 * Stage ② of the quick-bill sheet.
 *
 * Every amount is a **decimal string**, never a number, for the reason the
 * whole system does it: NUMERIC cannot survive a round trip through a
 * double (docs/DATABASE.md §2). Nothing here is added up by JavaScript
 * arithmetic — `case-figures.ts` does it in integer paise through
 * `lib/money.ts`, which is the one sanctioned exception.
 */
export interface QuickBillCase {
  /** The referring doctor — `doctors`, and `visits.doctor_id`. */
  referrerId: string;
  /** The collection centre — a branch of this laboratory. */
  branchId: string;
  /** The collection agent. No master exists for one yet; see `CaseDetails`. */
  agentId: string;
  groups: readonly InvestigationGroup[];
  /** A concession on the whole bill, on top of the groups' own. */
  discount: string;
  discountMode: DiscountMode;
  /** Charged for collecting the specimen, added to what is owed. */
  collectionCharge: string;
  mode: PaymentMethod;
  remarks: string;
}

export const EMPTY_QUICK_BILL_CASE: QuickBillCase = {
  referrerId: "",
  branchId: "",
  agentId: "",
  groups: [],
  discount: "",
  discountMode: "AMOUNT",
  collectionCharge: "",
  mode: "CASH",
  remarks: "",
};

export function emptyGroup(departmentId: string, label: string): InvestigationGroup {
  return {
    departmentId,
    label,
    chosen: [],
    paid: "",
    discount: "",
    // Shown by default, because the counter that draws the specimen is the
    // one piece of this a clerk can only record while the patient is there.
    collectedAt: "",
  };
}
