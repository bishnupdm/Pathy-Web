"use client";

import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/status-badge";
import { patientName } from "@/features/patients/types";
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
 * ## Who, what and which tube now live in the sidebar
 *
 * This used to carry a pinned strip of four facts — patient, registration,
 * test, specimen — kept on screen for as long as the sheet was open. Those
 * four are now in `SheetContext`, the shell's right sidebar, and the strip
 * was **removed by explicit instruction on 2026-12-22**
 * (docs/UI_IMPLEMENTATION_PLAN.md §Z.5): the same five things said twice,
 * a hundred pixels apart, is a second thing to disagree with the first, and
 * it was pushing the grid down the page on every sheet.
 *
 * What is left states identity once, in the places a page header already
 * has for it:
 *
 * - **The patient is the header's description** — name and patient code,
 *   the same line the report screen puts there. It cannot scroll away and
 *   it cannot be minimised, which is what the strip was for.
 * - **The registration is the middle crumb** and **the test is the
 *   `h1`**, so both are named by the furniture rather than repeated under
 *   it.
 * - **The specimen is in the sidebar only.** It is the one of the four that
 *   had nowhere else to go, and it is also the one a technologist checks
 *   once on arrival rather than while typing — the tube is in their hand.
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
  /** Overrides the patient line. Given one, the caller owns what it says. */
  description?: string;
}) {
  const { orderItem } = sheet;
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
        // Who this is, on the line a page header keeps for it. Not a link:
        // the sidebar's Patient section carries that, and a name in a
        // header is an identifier rather than a destination.
        description={description ?? (patient ? patientLine(patient) : undefined)}
        meta={orderItem.test?.method ? <span>Method: {orderItem.test.method}</span> : undefined}
      />

      {/* The registration's other tests, so moving between them does not go
          through a screen that is no longer in the rail. Renders nothing on
          a single-test registration, or without `order:read`. */}
      <SheetTests orderId={orderItem.orderId} current={orderItem.id} />
    </>
  );
}

/** `Devtosh Maity · P-2026-000008`, the report screen's own description. */
function patientLine(patient: NonNullable<Header["orderItem"]["order"]["patient"]>): string {
  return [patientName(patient), patient.patientCode].filter(Boolean).join(" · ");
}
