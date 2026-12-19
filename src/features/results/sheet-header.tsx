"use client";

import Link from "next/link";

import { formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { StickyBar } from "@/components/ui/sticky-bar";
import { StatusBadge } from "@/components/status-badge";
import { patientName } from "@/features/patients/types";
import { SAMPLE_LABEL, SAMPLE_TONE } from "@/features/samples/types";
import { RESULT_LABEL, RESULT_TONE } from "./types";
import type { ResultStatus, SheetHeader as Header } from "./types";

/**
 * The head of every result screen, whatever discipline it reports in —
 * docs/DESIGN.md §33, §35.
 *
 * §33 opens with patient, order and test, and that is not decoration: the
 * single worst outcome any of these screens can produce is a correct
 * finding filed against the wrong person. §35 asks for the same list again
 * before a verifier signs anything. So it is one component rather than
 * three, and the three disciplines cannot drift into showing different
 * things above their grids.
 *
 * ## The identity bar is sticky, and that is the point
 *
 * A panel of twenty parameters scrolls the title off the screen, and from
 * that moment the technician is typing numbers into an anonymous grid. So
 * who, what and which tube stay pinned to the top of the scroll area for as
 * long as the sheet is open (docs/UI_IMPLEMENTATION_PLAN.md §F.14).
 *
 * It is **one** identity surface rather than a bar above a fact grid saying
 * the same five things twice: a second copy is a second thing to disagree
 * with the first.
 */
export function SheetHeaderPanel({
  sheet,
  status,
  title,
  description,
}: {
  sheet: Header;
  /** The furthest-behind status on the sheet, or null if nothing is stated. */
  status: ResultStatus | null;
  title?: string;
  description?: string;
}) {
  const { orderItem, sample } = sheet;
  const patient = orderItem.order.patient;

  return (
    <>
      <PageHeader
        crumbs={[
          { label: "Orders", href: "/orders" },
          { label: orderItem.order.orderNumber, href: `/orders/${orderItem.orderId}` },
          { label: orderItem.test?.name ?? "Results" },
        ]}
        title={title ?? orderItem.test?.name ?? "Results"}
        status={
          status ? (
            <StatusBadge tone={RESULT_TONE[status]}>{RESULT_LABEL[status]}</StatusBadge>
          ) : (
            <StatusBadge tone="pending">Nothing entered</StatusBadge>
          )
        }
        description={description}
        meta={orderItem.test?.method ? <span>Method: {orderItem.test.method}</span> : undefined}
      />

      {/* Sticky to the top of the scrolling area, opaque, and above the
          table's own sticky header. `top-0` lands on the scrollport's
          padding edge, which is the top of what the operator can see. */}
      <StickyBar className="-mt-xl bg-surface pt-xl pb-sm">
        <div className="flex flex-wrap items-center gap-x-xl gap-y-sm rounded-xl border border-border bg-surface px-lg py-md">
          <Identity label="Patient">
            {patient ? (
              <Link href={`/patients/${patient.id}`} className="text-primary hover:underline">
                {patientName(patient)}
              </Link>
            ) : (
              "—"
            )}
            {patient?.patientCode ? (
              <span className="ml-sm font-mono text-caption text-ink-muted">
                {patient.patientCode}
              </span>
            ) : null}
          </Identity>

          <Identity label="Order">
            <Link
              href={`/orders/${orderItem.orderId}`}
              className="font-mono text-primary hover:underline"
            >
              {orderItem.order.orderNumber}
            </Link>
          </Identity>

          <Identity label="Test">{orderItem.test?.name ?? "—"}</Identity>

          <Identity label="Specimen">
            {sample ? (
              <span className="flex flex-wrap items-center gap-sm">
                <Link
                  href={`/samples/${sample.id}`}
                  className="font-mono text-primary hover:underline"
                >
                  {sample.barcode}
                </Link>
                <StatusBadge tone={SAMPLE_TONE[sample.status]} size="sm">
                  {SAMPLE_LABEL[sample.status]}
                </StatusBadge>
              </span>
            ) : (
              "No specimen required"
            )}
          </Identity>
        </div>
      </StickyBar>

      <p className="text-caption text-ink-muted">Specimen taken {formatDateTime(sheet.drawnAt)}.</p>
    </>
  );
}

/** One labelled fact in the identity bar. */
function Identity({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-xs">
      <span className="text-label text-ink-muted">{label}</span>
      <span className="text-body text-ink">{children}</span>
    </div>
  );
}
