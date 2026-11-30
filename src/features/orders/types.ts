import type { Patient } from "@/features/patients/types";

export type OrderStatus = "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
export type OrderItemStatus = "PENDING" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
export type OrderPriority = "ROUTINE" | "URGENT" | "STAT";

export const ORDER_PRIORITIES: readonly OrderPriority[] = ["ROUTINE", "URGENT", "STAT"];

/** A catalogue entry that can be ordered. Tests and packages share this shape. */
export interface Orderable {
  id: string;
  name: string;
  code: string;
  price: string;
}

/** Which discipline a test reports in — re-exported from the result feature. */
type ResultType = "QUANTITATIVE" | "MICROBIOLOGY" | "NARRATIVE";

export interface OrderItem {
  id: string;
  testId: string | null;
  packageId: string | null;
  /** Decimal strings, never numbers (docs/DATABASE.md §2). */
  price: string;
  discount: string;
  netAmount: string;
  status: OrderItemStatus;
  /**
   * `resultType` decides which of the three entry screens this line opens
   * (docs/PHASES.md Phase 11.1). It is read, never inferred from whether the
   * test has parameters.
   */
  test: { id: string; name: string; code: string; resultType?: ResultType } | null;
  package: { id: string; name: string; code: string } | null;
}

/**
 * The shape `GET /api/v1/orders` returns: everything about the order except
 * its lines. Listing joins across `order_items` would multiply rows and
 * break `skip`/`take` pagination, so `OrdersService.list` never selects
 * `items` — only `GET /api/v1/orders/:id` does (see `Order` below).
 */
export interface OrderSummary {
  id: string;
  orderNumber: string;
  branchId: string;
  patientId: string;
  visitId: string;
  status: OrderStatus;
  priority: OrderPriority;
  totalAmount: string;
  discountAmount: string;
  netAmount: string;
  version: number;
  createdAt: string;
  patient?: Patient;
  visit?: { id: string; visitNumber: string } | null;
  branch?: { id: string; name: string } | null;
}

/** The shape `GET /api/v1/orders/:id` returns: a summary plus its lines. */
export interface Order extends OrderSummary {
  items: OrderItem[];
}

/**
 * Business status, mapped to the badge tones of docs/DESIGN.md §6.
 *
 * Separate from any synchronisation tone — the two vocabularies are never
 * merged into one badge (docs/PRD.md §16).
 */
export const ORDER_TONE: Record<OrderStatus, "pending" | "processing" | "completed" | "cancelled"> =
  {
    CONFIRMED: "pending",
    IN_PROGRESS: "processing",
    COMPLETED: "completed",
    CANCELLED: "cancelled",
  };

export const ORDER_LABEL: Record<OrderStatus, string> = {
  CONFIRMED: "Confirmed",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export const PRIORITY_LABEL: Record<OrderPriority, string> = {
  ROUTINE: "Routine",
  URGENT: "Urgent",
  STAT: "Stat",
};

/**
 * A line that is a package's charge, rather than a test.
 *
 * The API expands a package into one charge line plus one zero-priced line
 * per test it contained. Screens group on that: the charge is what was paid,
 * the test lines are what was ordered.
 */
export function isPackageCharge(item: OrderItem): boolean {
  return item.testId === null && item.packageId !== null;
}

/** What a line is for, in one string. */
export function itemLabel(item: OrderItem): string {
  if (isPackageCharge(item)) return item.package?.name ?? "Package";
  return item.test?.name ?? "Test";
}
