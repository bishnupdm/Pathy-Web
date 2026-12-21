"use client";

import Link from "next/link";

import { formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { StickyBar } from "@/components/ui/sticky-bar";
import { StatusBadge } from "@/components/status-badge";
import { patientName } from "@/features/patients/types";
import { SAMPLE_LABEL, SAMPLE_TONE } from "@/features/samples/types";
import { SheetTests } from "./sheet-tests";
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
 *
 * ## It is headed by the register, not by Orders
 *
 * The crumbs read `Reports › ORD-… › Liver Panel` and used to read
 * `Orders › …`. Two things were wrong with that. The order screens are
 * being withdrawn from the operational path
 * (`docs/UI_IMPLEMENTATION_PLAN.md` §V), so the first crumb pointed at a
 * rail entry that is not there; and a technologist reaches this sheet from
 * the reporting register or the laboratory queue, so `Orders` named a
 * screen they had not been on. A breadcrumb that does not retrace the
 * journey is worse than none — it offers a way back to somewhere the
 * reader has never been.
 *
 * The middle crumb is the **registration**, and it goes to the register
 * narrowed to that one row rather than to the order. The registration
 * number is the thing printed on the bill and spoken at the counter; the
 * order screen is an implementation of it.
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
          { label: "Reports", href: "/report-register" },
          {
            label: orderItem.order.orderNumber,
            // The register narrowed to this registration — its own search
            // matches an order number. A link back to a list of one is a
            // link back to where the reader came from.
            href: `/report-register?search=${encodeURIComponent(orderItem.order.orderNumber)}`,
          },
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

          {/* "Reg. no.", as the bill and the register both name it, and not
              a link into the order screen — see the crumbs above. */}
          <Identity label="Reg. no.">
            <span className="font-mono">{orderItem.order.orderNumber}</span>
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
              // "Not recorded", never "not required". The sheet cannot tell
              // the two apart — `SheetHeader` carries the specimen, not the
              // test's `requires_specimen` — and with specimen tracking off
              // (§V) a configured test routinely has no tube. Claiming the
              // test needs none would be a statement about the catalogue
              // made from the absence of a row.
              "No specimen recorded"
            )}
          </Identity>
        </div>
      </StickyBar>

      {/* The registration's other tests, so moving between them does not go
          through a screen that is no longer in the rail. Renders nothing on
          a single-test registration, or without `order:read`. */}
      <SheetTests orderId={orderItem.orderId} current={orderItem.id} />

      {/* When the specimen was drawn, which is what a patient's age — and so
          the reference range — is computed at. Omitted where there is no
          specimen to have drawn: a laboratory that does not track collection
          would otherwise be told the tube was taken at the moment the order
          was placed, which is a date nobody recorded. */}
      {sheet.sample === null ? null : (
        <p className="text-caption text-ink-muted">
          Specimen taken {formatDateTime(sheet.drawnAt)}.
        </p>
      )}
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
