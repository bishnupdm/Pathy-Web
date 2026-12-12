"use client";

import Link from "next/link";

import { ageInYears } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { StickyBar } from "@/components/ui/sticky-bar";
import { genderLabel, patientName } from "@/features/patients/types";
import type { Patient, Visit } from "@/features/patients/types";
import type { Order } from "@/features/orders/types";
import { isOutstanding } from "@/features/billing/types";
import type { Invoice } from "@/features/billing/types";

/**
 * Who this registration is for, and what it comes to — pinned.
 *
 * The one rule this bar exists for: **the worst outcome any screen in this
 * product can produce is correct work filed against the wrong person**
 * (docs/DESIGN.md §27, §65). A four-stage workspace is the longest single
 * interaction a receptionist has, so identity cannot be something they
 * scrolled past three steps ago — it is on screen at every step, which is
 * acceptance 8.
 *
 * It sticks to the **bottom** rather than the top: the step rail and the
 * panel's own heading are at the top of the reading order, and a bar at the
 * foot is beside the controls somebody is actually using by the time the
 * money matters.
 *
 * The money shown is the figure that is currently true: the invoice's
 * balance once an invoice exists, the order's total before that, and the
 * selection's running total before **that** — which is the one figure here
 * the browser works out itself, in integer paise through `bigint`, because
 * there is no order yet to ask the server about (`useOrderSelection`). Every
 * other value is a decimal string from the server (docs/DATABASE.md §2).
 *
 * Showing the order's total while a selection was still being assembled was
 * the alternative, and it read `₹0.00` beside eight hundred rupees of chosen
 * tests.
 *
 * ## Its height is a number the Review step also reads
 *
 * `--context-bar-height` pins how tall this bar is allowed to grow, because
 * the Review step's billing sidebar is sticky from the **top** of the same
 * scrollport and has to stop short of this bar's **bottom** — a plain
 * `sticky top` with no floor would eventually scroll its lower edge
 * underneath this bar, which paints over it. See the sidebar's own `bottom`
 * inset in `ReviewStep`, and the variable's definition in `globals.css` for
 * the arithmetic.
 */
export function ContextBar({
  patient,
  visit,
  order,
  invoice,
  draftTotal = null,
  showMoney = true,
}: {
  patient: Patient | null;
  visit: Visit | null;
  order: Order | null;
  invoice: Invoice | null;
  /**
   * The running total of a selection that is not an order yet, as a decimal
   * string. Null once there is an order, which has a total of its own.
   */
  draftTotal?: string | null;
  /**
   * Whether to carry the figure at all.
   *
   * Off on the review, whose own summary column states the same money in
   * more detail a few centimetres above — and an outstanding balance
   * repeated in a bar pinned across the bottom of the screen reads as a
   * second, louder demand for it (UI-13.6). The identifiers stay, because
   * what this bar is *for* is making sure the work is filed against the
   * right person (docs/DESIGN.md §27, §65).
   */
  showMoney?: boolean;
}) {
  if (!patient) return null;

  const age = ageInYears(patient.dateOfBirth);

  return (
    <StickyBar
      edge="bottom"
      level="band"
      as="aside"
      aria-label="This registration"
      // `no-print`: a bar pinned to a screen is not part of a receipt.
      className="no-print flex min-h-(--context-bar-height) flex-wrap items-center gap-x-xl gap-y-xs border-t border-border px-lg py-md"
    >
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-sm">
        <Link href={`/patients/${patient.id}`} className="text-body text-ink hover:underline">
          {patientName(patient)}
        </Link>
        <span className="font-mono text-caption text-ink-secondary">{patient.patientCode}</span>
        <span className="text-caption text-ink-secondary">
          {genderLabel(patient.gender)}
          {age === null ? "" : ` · ${patient.dobIsEstimated ? "≈" : ""}${String(age)}y`}
        </span>
        {visit?.branch?.name ? (
          <span className="text-caption text-ink-secondary">{visit.branch.name}</span>
        ) : null}
      </span>

      {visit ? (
        <span className="text-caption text-ink-secondary">
          Visit <span className="font-mono text-ink">{visit.visitNumber}</span>
        </span>
      ) : null}

      {order ? (
        <span className="text-caption text-ink-secondary">
          Order{" "}
          <Link href={`/orders/${order.id}`} className="font-mono text-primary hover:underline">
            {order.orderNumber}
          </Link>
        </span>
      ) : null}

      {!showMoney ? null : (
        <span className="ml-auto flex items-baseline gap-sm">
          <span className="text-caption text-ink-muted">
            {/* The invoice's own status decides this, rather than a figure
              compared here: settlement is the server's conclusion. */}
            {invoice
              ? isOutstanding(invoice)
                ? "Balance"
                : "Settled"
              : order || draftTotal === null
                ? "Order total"
                : "Selected"}
          </span>
          <span className="text-section-title text-ink" data-numeric>
            {invoice
              ? formatMoney(invoice.balanceAmount)
              : order
                ? formatMoney(order.netAmount)
                : formatMoney(draftTotal ?? "0.00")}
          </span>
        </span>
      )}
    </StickyBar>
  );
}
