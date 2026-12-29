"use client";

import Link from "next/link";

import { useAuth } from "@/lib/auth-context";
import { formatMoney, toMinorUnits } from "@/lib/money";
import { useMediaQuery } from "@/lib/use-media-query";
import { mediaQuery } from "@/styles/breakpoints";
import { StatusBadge } from "@/components/status-badge";
import { DataTable } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { ROW_ACTION } from "@/components/ui/icon-link";
import { resultHref } from "@/features/results/types";
import type { SpecimenSituation } from "@/features/samples/lineage";
import { SpecimenNote } from "@/features/samples/specimen-note";
import {
  ORDER_ITEM_TONE,
  includedIn,
  isPackageCharge,
  itemLabel,
  orderItemStatusLabel,
} from "./types";
import type { Order, OrderItem } from "./types";

interface Line {
  item: OrderItem;
  /** Paid for by the package above it, so it has no price of its own. */
  included: boolean;
}

/** Each package, the tests it paid for, then the tests ordered on their own. */
function linesOf(items: readonly OrderItem[]): Line[] {
  const charges = items.filter(isPackageCharge);
  return [
    ...charges.flatMap((charge) => [
      { item: charge, included: false },
      ...includedIn(items, charge).map((item) => ({ item, included: true })),
    ]),
    ...items
      .filter((item) => item.testId !== null && item.packageId === null)
      .map((item) => ({ item, included: false })),
  ];
}

/**
 * What the case is for: each test, how far it has got, and the way to its
 * results. Money is shown as it arrived and never worked out here.
 */
export function CaseTests({
  order,
  situationFor,
}: {
  order: Order;
  situationFor: (item: OrderItem) => SpecimenSituation;
}) {
  const phone = useMediaQuery(mediaQuery.mobile);
  const lines = linesOf(order.items);
  const discounted = order.items.some((item) => toMinorUnits(item.discount) > 0n);
  const live = order.status !== "CANCELLED";

  if (phone) {
    return (
      <ul aria-label="Tests on this case" className="flex flex-col gap-md">
        {lines.map((line) => (
          <li
            key={line.item.id}
            className="flex flex-col gap-md rounded-xl border border-border bg-surface p-lg"
          >
            <div className="flex items-start justify-between gap-md">
              <Name line={line} situation={situationFor(line.item)} />
              <Price line={line} amount={line.item.netAmount} />
            </div>
            {isPackageCharge(line.item) && line.item.status !== "CANCELLED" ? null : (
              <div className="flex min-h-[28px] items-center justify-between gap-md">
                <Status item={line.item} />
                <ResultsAction item={line.item} live={live} />
              </div>
            )}
          </li>
        ))}
      </ul>
    );
  }

  const columns: Column<Line>[] = [
    {
      key: "test",
      header: "Test",
      render: (line) => <Name line={line} situation={situationFor(line.item)} />,
    },
    { key: "status", header: "Status", render: ({ item }) => <Status item={item} /> },
    {
      key: "price",
      header: "Price",
      numeric: true,
      render: (line) => <Price line={line} amount={line.item.price} />,
    },
    ...(discounted
      ? [
          {
            key: "discount",
            header: "Discount",
            numeric: true,
            render: ({ item }: Line) =>
              toMinorUnits(item.discount) > 0n ? (
                <span className="whitespace-nowrap">−{formatMoney(item.discount)}</span>
              ) : null,
          },
          {
            key: "net",
            header: "Net",
            numeric: true,
            render: ({ item, included }: Line) => (included ? null : formatMoney(item.netAmount)),
          },
        ]
      : []),
    {
      key: "results",
      header: "Results",
      width: "136px",
      render: ({ item }) => <ResultsAction item={item} live={live} />,
    },
  ];

  return (
    <DataTable
      columns={columns}
      rows={lines}
      rowKey={(line) => line.item.id}
      caption={`Tests on case ${order.orderNumber}`}
      emptyState={null}
    />
  );
}

/** Taken off the case. It stays listed, and is no part of what is owed. */
const REMOVED = "text-ink-muted line-through";

function Name({ line, situation }: { line: Line; situation: SpecimenSituation }) {
  return (
    <div className={line.included ? "tablet:pl-lg" : undefined}>
      <span
        className={
          line.item.status === "CANCELLED"
            ? REMOVED
            : line.included
              ? "text-ink-secondary"
              : "font-medium text-ink"
        }
      >
        {itemLabel(line.item)}
      </span>
      {isPackageCharge(line.item) ? (
        <span className="ml-sm text-caption text-ink-muted">Package</span>
      ) : null}
      <SpecimenNote situation={situation} />
    </div>
  );
}

function Price({ line, amount }: { line: Line; amount: string }) {
  return line.included ? (
    <span className="text-caption text-ink-muted">Included</span>
  ) : (
    <span
      className={`whitespace-nowrap ${line.item.status === "CANCELLED" ? REMOVED : "text-ink"}`}
      data-numeric
    >
      {formatMoney(amount)}
    </span>
  );
}

/** A package is a price and is never reported on, so it has no progress. */
function Status({ item }: { item: OrderItem }) {
  if (isPackageCharge(item) && item.status !== "CANCELLED") return null;
  return (
    <StatusBadge tone={ORDER_ITEM_TONE[item.status] ?? "pending"} size="sm">
      {orderItemStatusLabel(item.status)}
    </StatusBadge>
  );
}

function ResultsAction({ item, live }: { item: OrderItem; live: boolean }) {
  const { can } = useAuth();
  if (item.testId === null || item.status === "CANCELLED") return null;

  const href = resultHref(item.id, item.test?.resultType);
  const name = itemLabel(item);
  if (live && item.status !== "COMPLETED" && can("result:enter")) {
    return (
      <Link href={href} aria-label={`Enter results for ${name}`} className={ROW_ACTION}>
        Enter results
      </Link>
    );
  }
  return can("result:read") ? (
    <Link
      href={href}
      aria-label={`View results for ${name}`}
      className="inline-flex h-[28px] items-center rounded-sm border border-border px-md text-small font-medium whitespace-nowrap text-ink-secondary transition-colors duration-fast hover:border-border-strong hover:text-primary"
    >
      View results
    </Link>
  ) : null;
}
