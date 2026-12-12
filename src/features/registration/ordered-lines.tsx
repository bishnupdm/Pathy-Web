"use client";

import { formatMoney, subtractMoney, toMinorUnits } from "@/lib/money";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { isPackageCharge, itemLabel } from "@/features/orders/types";
import type { Order } from "@/features/orders/types";
import { discountProblem } from "@/features/orders/use-order-selection";
import type { Selection } from "@/features/orders/use-order-selection";

/**
 * One line of what has been ordered, whether or not the order exists yet.
 *
 * Normalised on purpose. The review shows a **selection** before the order is
 * placed and the **order** afterwards, and those arrive in two different
 * shapes from two different places — a catalogue row the browser chose, and
 * `GET /orders/:id`'s lines. Rendering them through one row type is what
 * keeps the table the same table across the one gesture in this workspace
 * that changes what the screen is looking at.
 */
export interface OrderedLine {
  key: string;
  /** The test's or the package's name. */
  label: string;
  code: string | null;
  /**
   * The department, where it is known.
   *
   * Known for a selection, because the catalogue row carries
   * `departmentId`; **null for a placed order**, because `GET /orders/:id`'s
   * lines carry `test: { id, name, code, resultType }` and no department, and
   * one `GET /tests/:id` per line to recover a label would be a handful of
   * requests for a column. The column is omitted rather than guessed.
   */
  department: string | null;
  isPackage: boolean;
  /** The tests a package paid for — the server's own zero-priced lines. */
  contains: string[];
  /** Decimal strings, all three. Nothing here is a number. */
  price: string;
  discount: string;
  net: string;
}

/**
 * The lines of a selection, before any order exists.
 *
 * The net is worked out in integer paise through `bigint`, the sanctioned
 * exception (`lib/money.ts`): there is no order yet, so there is no server
 * figure to show instead. An invalid discount contributes nothing — the stage
 * that owns the selection refuses to leave it in that state, and a table is
 * not the place to argue about it.
 */
export function draftLines(
  selected: readonly Selection[],
  departmentName: (id: string | null) => string | null,
): OrderedLine[] {
  return selected.map((row) => {
    const typed = row.discount.trim();
    const valid = typed !== "" && discountProblem(row) === null;

    return {
      key: row.item.id,
      label: row.item.name,
      code: row.item.code,
      department: row.kind === "test" ? departmentName(row.item.departmentId) : null,
      isPackage: row.kind === "package",
      contains: [],
      price: row.item.price,
      discount: valid ? typed : "0.00",
      net: valid ? subtractMoney(row.item.price, typed) : row.item.price,
    };
  });
}

/**
 * The lines of a placed order — every figure the server's own.
 *
 * `order_items.net_amount` is a generated column, so the final price cannot
 * disagree with the price and the discount it came from (docs/DATABASE.md
 * §2). A package is **one charge** plus one zero-priced line per test it
 * contained; the charge is what was paid and the test lines are what was
 * ordered, so the charge carries them rather than the table listing them as
 * free rows nobody asked for.
 */
export function orderLines(order: Order): OrderedLine[] {
  const contained = (packageId: string) =>
    order.items
      .filter((item) => item.packageId === packageId && item.testId !== null)
      .map((item) => itemLabel(item));

  return order.items.flatMap((item) => {
    // A package's own test lines are folded into its charge, not listed.
    if (item.packageId !== null && item.testId !== null) return [];

    return [
      {
        key: item.id,
        label: itemLabel(item),
        code: item.test?.code ?? item.package?.code ?? null,
        department: null,
        isPackage: isPackageCharge(item),
        contains: isPackageCharge(item) ? contained(item.packageId ?? "") : [],
        price: item.price,
        discount: item.discount,
        net: item.netAmount,
      },
    ];
  });
}

/**
 * What has been ordered, as a compact table — Phase UI-13.3.
 *
 * The department column appears only where the rows actually know it, which
 * is before the order is placed. Showing an empty column after that would
 * imply the information had gone missing rather than never having been on the
 * wire.
 */
export function OrderedLines({
  lines,
  caption = "Ordered tests",
}: {
  lines: readonly OrderedLine[];
  caption?: string;
}) {
  const showDepartment = lines.some((line) => line.department !== null);
  /**
   * The discount column appears only where something is discounted.
   *
   * A column of `₹0.00` down every row of every order is a column that
   * never says anything — and it costs the four that do say something the
   * width they need. Compared in integer paise, like every other money
   * comparison in this product (docs/DATABASE.md §2).
   */
  const showDiscount = lines.some((line) => toMinorUnits(line.discount) > 0n);

  const columns: Column<OrderedLine>[] = [
    {
      key: "label",
      header: "Test",
      render: (line) => (
        <div className="flex min-w-0 flex-col gap-[2px]">
          <span className="flex items-center gap-xs text-body text-ink">
            {line.label}
            {line.isPackage ? (
              <span className="rounded-pill bg-status-neutral-bg px-xs text-caption text-status-neutral-fg">
                package
              </span>
            ) : null}
          </span>

          <span className="text-caption text-ink-muted">
            {line.code === null ? null : <span className="font-mono">{line.code}</span>}
            {/* What the package covers, named — "what was ordered" is not
                the same question as "what was charged". */}
            {line.contains.length > 0 ? ` · ${line.contains.join(", ")}` : ""}
          </span>
        </div>
      ),
    },
    ...(showDepartment
      ? [
          {
            key: "department",
            header: "Department",
            width: "160px",
            render: (line: OrderedLine) => (
              <span className="text-small text-ink-secondary">{line.department ?? "—"}</span>
            ),
          },
        ]
      : []),
    {
      key: "price",
      header: "Price",
      numeric: true,
      width: "110px",
      render: (line) => formatMoney(line.price),
    },
    ...(showDiscount
      ? [
          {
            key: "discount",
            header: "Discount",
            numeric: true,
            width: "110px",
            render: (line: OrderedLine) => (
              <span className={toMinorUnits(line.discount) > 0n ? "text-ink" : "text-ink-muted"}>
                {formatMoney(line.discount)}
              </span>
            ),
          },
        ]
      : []),
    {
      key: "net",
      header: showDiscount ? "Final" : "Amount",
      numeric: true,
      width: "120px",
      render: (line) => <span className="font-semibold">{formatMoney(line.net)}</span>,
    },
  ];

  return (
    <DataTable
      columns={columns}
      rows={lines}
      rowKey={(line) => line.key}
      caption={caption}
      density="compact"
      emptyState={
        <EmptyState
          title="Nothing ordered yet."
          description="Go back to Tests and add what the patient needs."
        />
      }
    />
  );
}
