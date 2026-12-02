"use client";

import Link from "next/link";

import { formatMoney } from "@/lib/money";
import { MoneySummary } from "@/components/ui/money-summary";
import { Surface } from "@/components/ui/surface";
import { StatusBadge } from "@/components/status-badge";
import type { Patient, Visit } from "@/features/patients/types";
import { OrderBuilder } from "@/features/orders/order-builder";
import {
  ORDER_LABEL,
  ORDER_TONE,
  PRIORITY_LABEL,
  isPackageCharge,
  itemLabel,
} from "@/features/orders/types";
import type { Order } from "@/features/orders/types";

/**
 * Step ③ — what the patient is here for.
 *
 * `OrderBuilder` is composed **unchanged** while there is no order: the same
 * catalogue search, the same keyboard listbox, the same specimen plan UI-15
 * put on it, the same exact integer-paise running total, and the same single
 * `POST /api/v1/orders`. Nothing about the request this workspace sends
 * differs from the standalone screen's (R-1, acceptance 1).
 *
 * Once the order is placed the step becomes a **record** rather than a form.
 * An order is amended on `/orders/[orderId]`, under the rules that screen
 * enforces — it takes the order's row lock, refuses an amendment to a billed
 * order, and knows which lines a specimen has already been drawn for. A
 * second set of those controls here would be a second implementation of the
 * one place money and specimens are allowed to disagree.
 */
export function OrderStep({
  patient,
  visit,
  order,
  onPlaced,
}: {
  patient: Patient;
  visit: Visit;
  order: Order | null;
  onPlaced: (order: Order) => void;
}) {
  if (!order) {
    return <OrderBuilder patient={patient} visit={visit} onPlaced={onPlaced} />;
  }

  const charges = order.items.filter(isPackageCharge);
  const standalone = order.items.filter((item) => item.testId !== null && item.packageId === null);
  const contained = (packageId: string) =>
    order.items.filter((item) => item.packageId === packageId && item.testId !== null);

  return (
    <div className="flex flex-col gap-lg">
      <div className="flex flex-wrap items-center gap-md">
        <span className="font-mono text-card-title text-ink">{order.orderNumber}</span>
        <StatusBadge tone={ORDER_TONE[order.status]} size="sm">
          {ORDER_LABEL[order.status]}
        </StatusBadge>
        {order.priority === "ROUTINE" ? null : (
          <StatusBadge tone="verification" size="sm">
            {PRIORITY_LABEL[order.priority]}
          </StatusBadge>
        )}
      </div>

      <Surface level="outline" as="ul" className="flex flex-col">
        {charges.map((charge) => (
          <li key={charge.id} className="border-b border-border px-lg py-md last:border-b-0">
            <div className="flex flex-wrap items-baseline justify-between gap-md">
              <span className="text-body text-ink">{itemLabel(charge)}</span>
              <span className="text-body text-ink" data-numeric>
                {formatMoney(charge.netAmount)}
              </span>
            </div>
            {/* The tests a package paid for, which the API returns as their
                own zero-priced lines. Named, because "what was ordered" is
                not the same question as "what was charged". */}
            <p className="mt-xs text-caption text-ink-muted">
              {contained(charge.packageId ?? "")
                .map((item) => itemLabel(item))
                .join(", ")}
            </p>
          </li>
        ))}

        {standalone.map((item) => (
          <li
            key={item.id}
            className="flex flex-wrap items-baseline justify-between gap-md border-b border-border px-lg py-md last:border-b-0"
          >
            <span className="text-body text-ink">{itemLabel(item)}</span>
            <span className="text-body text-ink" data-numeric>
              {formatMoney(item.netAmount)}
            </span>
          </li>
        ))}
      </Surface>

      {/* Every figure is a decimal string the server derived in NUMERIC.
          Nothing here adds one up (docs/DATABASE.md §2). */}
      <MoneySummary
        caption="Order totals"
        rows={[
          { label: "Subtotal", value: formatMoney(order.totalAmount) },
          { label: "Discount", value: formatMoney(order.discountAmount), negative: true },
          { label: "Total", value: formatMoney(order.netAmount), emphasis: true },
        ]}
      />

      <Link href={`/orders/${order.id}`} className="text-small text-primary hover:underline">
        Open the order to amend or cancel it
      </Link>
    </div>
  );
}
