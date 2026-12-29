import type { InvoiceStatus } from "@/features/billing/types";
import type { Patient } from "@/features/patients/types";

/** Which discipline a test reports in — re-exported from the result feature. */
type ResultType = "QUANTITATIVE" | "MICROBIOLOGY" | "NARRATIVE";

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

/**
 * A test from the catalogue, with the four fields the order screen reads
 * beyond name, code and price.
 *
 * `GET /api/v1/tests` returns the whole entity — `CatalogueService.list`
 * selects no column list — so these arrive on every row already. That is
 * what lets the builder say which tubes an order will plan *before* it is
 * placed, which is the last moment a receptionist can still ask the patient
 * (docs/UI_IMPLEMENTATION_PLAN.md §R.2 A-9).
 *
 * `sampleTypeId` is nullable, but a null does **not** mean "no tube needed"
 * — `requiresSpecimen` is what says that. The pair expresses three states
 * and `specimenRequirement` reads both; a test needing a specimen and
 * naming no type cannot be ordered at all.
 *
 * `containerId` is read alongside `sampleTypeId` rather than as decoration:
 * the two together are what decides which tube a test is drawn into
 * (`planSpecimens`).
 */
export interface OrderableTest extends Orderable {
  departmentId: string | null;
  /**
   * Whether this test needs a specimen — `tests.requires_specimen`.
   *
   * Read alongside `sampleTypeId`, never instead of it. The pair expresses
   * three states and the preview says all three: configured (`true` + a
   * type), deliberately specimen-free (`false`), and **not configured**
   * (`true` + no type), which cannot be ordered at all.
   *
   * Optional on the type because a server that predates the column omits
   * it; `specimenRequirement` treats an absent value as `true`, which is
   * the column's own default.
   */
  requiresSpecimen?: boolean;
  sampleTypeId: string | null;
  /**
   * The tube it is drawn into. Null is "unspecified", and groups with the
   * named container of its sample type where that type asks for exactly one
   * — never a reason on its own to plan a second draw.
   */
  containerId: string | null;
  resultType: ResultType;
  /** Minutes. Null where the test states no target. */
  turnaroundTime: number | null;
}

/**
 * What `GET /api/v1/packages/:id` returns: the package, plus the tests it
 * contains.
 *
 * The list endpoint does not carry them, which is why a package's
 * contribution to the specimen plan needs this detail call — one per
 * package, once (`PackagesService.detail`).
 */
export interface PackageDetail extends Orderable {
  tests: OrderableTest[];
}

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
  createdAt?: string;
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
  /**
   * The visit the order hangs off, carrying the referring doctor.
   *
   * "Referred by" is the visit's property, never the order's or the
   * invoice's own (`docs/DATABASE.md`'s inheritance chain). The case
   * sidebar states it on every screen about an order and reads it here.
   */
  visit?: {
    id: string;
    visitNumber: string;
    doctor?: { id: string; name: string } | null;
  } | null;
  branch?: { id: string; name: string } | null;
}

/** A row of `GET /api/v1/orders`: the order, plus what the cases list says of it. */
export interface CaseRow extends OrderSummary {
  tests: { name: string }[];
  /** Tests still standing, and how many of them are reported. */
  lines: { total: number; reported: number };
  /** The standing bill. Null is "not billed"; absent is "you may not see". */
  bill?: {
    id: string;
    invoiceNumber: string;
    status: InvoiceStatus;
    discount: string;
    total: string;
    paidAmount: string;
    balanceAmount: string;
  } | null;
}

/** `GET /api/v1/orders/summary`: how many cases are at each status. */
export interface CaseSummary {
  total: number;
  counts: Record<OrderStatus, number>;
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

export const ORDER_ITEM_TONE: Record<
  OrderItemStatus,
  "pending" | "processing" | "completed" | "cancelled"
> = {
  PENDING: "pending",
  IN_PROGRESS: "processing",
  COMPLETED: "completed",
  CANCELLED: "cancelled",
};

/**
 * An ordered test's own status, as a person reads it.
 *
 * The order has `ORDER_LABEL` above; its lines had nothing, and the order
 * screen rendered `item.status.toLowerCase()` instead — so the one column
 * that answers "where is this test" showed the schema's own identifier,
 * `in_progress`, underscore included (PRA-016).
 *
 * Deliberately not merged with `ORDER_LABEL`: the two enums share three
 * member names and differ on the fourth (`CONFIRMED` against `PENDING`), so
 * one map over both would be a lookup that happens to work rather than one
 * that is right.
 */
export const ORDER_ITEM_LABEL: Record<OrderItemStatus, string> = {
  PENDING: "Pending",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

/**
 * The label for a status that arrived over the wire.
 *
 * `OrderItemStatus` is a compile-time promise about data this application
 * does not produce, so a bare `ORDER_ITEM_LABEL[status]` returns `undefined`
 * for anything the server adds later — and a line whose status cell is blank
 * says nothing at all about where its test is.
 *
 * An unrecognised value is therefore returned **as it came**. It reads as
 * unmapped rather than as absent, and it is still the truth: showing
 * "Unknown" would discard what the server actually said, and showing a
 * guessed label would be the silent error this exists to prevent.
 *
 * A value carrying no characters is the one case where returning it as it
 * came says nothing: an empty cell is indistinguishable from a rendering
 * fault, and whitespace is indistinguishable from an empty cell. Those get
 * a word instead, because "this line's status is missing" is itself worth
 * stating — and it is a statement about the data rather than a guess at it.
 */
export function orderItemStatusLabel(status: string): string {
  const known = ORDER_ITEM_LABEL[status as OrderItemStatus];
  if (known !== undefined) return known;

  return status.trim() === "" ? "Unknown status" : status;
}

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

/**
 * The tests a package's price paid for.
 *
 * Matched on when they were added as well: a package taken off a case and put
 * back is on it twice, and each has its own tests.
 */
export function includedIn(items: readonly OrderItem[], charge: OrderItem): OrderItem[] {
  return items.filter(
    (item) =>
      item.testId !== null &&
      item.packageId === charge.packageId &&
      item.createdAt === charge.createdAt,
  );
}

/** Whether its tests can still be changed. A finished or cancelled case is a record. */
export function isOpenCase(order: Pick<Order, "status">): boolean {
  return order.status === "CONFIRMED" || order.status === "IN_PROGRESS";
}

/** What a line is for, in one string. */
export function itemLabel(item: OrderItem): string {
  if (isPackageCharge(item)) return item.package?.name ?? "Package";
  return item.test?.name ?? "Test";
}
