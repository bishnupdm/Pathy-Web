"use client";

import Link from "next/link";

import { ageInYears } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { Surface } from "@/components/ui/surface";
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
 * (docs/DESIGN.md §27, §65). A five-step workspace is the longest single
 * interaction a receptionist has, so identity cannot be something they
 * scrolled past three steps ago — it is on screen at every step, which is
 * acceptance 8.
 *
 * It sticks to the **bottom** rather than the top: the step rail and the
 * panel's own heading are at the top of the reading order, and a bar at the
 * foot is beside the controls somebody is actually using by the time the
 * money matters.
 *
 * The money shown is the invoice's balance once an invoice exists, and the
 * order's total before that — the figure that is currently true, never a
 * sum computed here. Both are decimal strings from the server
 * (docs/DATABASE.md §2).
 */
export function ContextBar({
  patient,
  visit,
  order,
  invoice,
}: {
  patient: Patient | null;
  visit: Visit | null;
  order: Order | null;
  invoice: Invoice | null;
}) {
  if (!patient) return null;

  const age = ageInYears(patient.dateOfBirth);

  return (
    <Surface
      level="band"
      as="aside"
      aria-label="This registration"
      className="sticky bottom-0 z-10 flex flex-wrap items-center gap-x-xl gap-y-xs border-t border-border px-lg py-md"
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

      <span className="ml-auto flex items-baseline gap-sm">
        <span className="text-caption text-ink-muted">
          {/* The invoice's own status decides this, rather than a figure
              compared here: settlement is the server's conclusion. */}
          {invoice ? (isOutstanding(invoice) ? "Balance" : "Settled") : "Order total"}
        </span>
        <span className="text-section-title text-ink" data-numeric>
          {invoice ? formatMoney(invoice.balanceAmount) : formatMoney(order?.netAmount ?? "0.00")}
        </span>
      </span>
    </Surface>
  );
}
