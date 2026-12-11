"use client";

import Link from "next/link";

import { formatMoney } from "@/lib/money";
import { MoneySummary } from "@/components/ui/money-summary";
import { StatusBadge } from "@/components/status-badge";
import { ORDER_LABEL, ORDER_TONE, PRIORITY_LABEL } from "@/features/orders/types";
import type { Order } from "@/features/orders/types";
import { OrderedLines, orderLines } from "./ordered-lines";

/**
 * Stage ② once the order exists — what was ordered, as a record.
 *
 * Placing the order is the one thing this stage used to do and no longer
 * does: the selection and the catalogue moved to `TestSelectionStep` and the
 * placing moved to the review, so going back to Tests after an order exists
 * shows what is on it rather than a form that could build a second one.
 *
 * The lines are `OrderedLines`, the same table the review uses — the review
 * shows a selection before the order and the order afterwards, and the
 * figures a receptionist reads back should not change shape depending on
 * which tab they are standing on.
 *
 * An order is amended on `/orders/[orderId]`, under the rules that screen
 * enforces — it takes the order's row lock, refuses an amendment to a billed
 * order, and knows which lines a specimen has already been drawn for. A
 * second set of those controls here would be a second implementation of the
 * one place money and specimens are allowed to disagree.
 */
export function OrderStep({ order }: { order: Order }) {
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

      <OrderedLines lines={orderLines(order)} caption="The tests on this order" />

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
