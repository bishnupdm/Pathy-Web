import type { PaymentMethod } from "@/features/billing/types";
import type { OrderPriority } from "@/features/orders/types";
import type { Choice } from "@/features/orders/use-order-selection";

/** Rupees off, or a share of the total. */
export type DiscountMode = "AMOUNT" | "PERCENT";

/**
 * What is being billed.
 *
 * Every field here is one the server stores. The boxes that had no column —
 * a collection charge, where a sample was drawn, a collection agent — are
 * gone rather than shown and refused (docs/UI_IMPLEMENTATION_PLAN.md §AS).
 */
export interface QuickBillCase {
  /** Empty is `Self`: nobody referred them. */
  referrerId: string;
  /** Empty until somebody chooses; the sheet supplies the default. */
  branchId: string;
  priority: OrderPriority;
  remarks: string;
  chosen: readonly Choice[];
  discount: string;
  discountMode: DiscountMode;
  /** What was handed over. Ignored while `payInFull` is set. */
  received: string;
  /**
   * Whatever the bill comes to was taken.
   *
   * A flag rather than a copied figure: a test added after pressing "Full
   * payment" would otherwise leave the bill part-paid with nobody told.
   */
  payInFull: boolean;
  mode: PaymentMethod;
}

export const EMPTY_QUICK_BILL_CASE: QuickBillCase = {
  referrerId: "",
  branchId: "",
  priority: "ROUTINE",
  remarks: "",
  chosen: [],
  discount: "",
  discountMode: "AMOUNT",
  received: "",
  payInFull: false,
  mode: "CASH",
};
