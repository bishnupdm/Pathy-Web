"use client";

import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { patientName } from "@/features/patients/types";
import { SheetTests } from "./sheet-tests";
import type { SheetHeader as Header } from "./types";

/**
 * The head of every result screen, whatever discipline it reports in —
 * docs/DESIGN.md §33, §35.
 *
 * §33 opens with patient, order and test, and that is not decoration: the
 * single worst outcome any of these screens can produce is a correct
 * finding filed against the wrong person. So this is one component rather
 * than three, and the three disciplines cannot drift into saying different
 * things above their grids.
 *
 * ## What it stopped saying, and where those things went
 *
 * It used to be a `PageHeader` with a pinned strip of facts beneath it, and
 * both were **removed by explicit instruction on 2026-12-22** once the
 * sidebar carried what they held (docs/UI_IMPLEMENTATION_PLAN.md §Z.5,
 * §Z.6). Between the strip, the title, the badge, the patient line and the
 * breadcrumb, the test name was on the screen three times and the patient
 * twice, with the grid pushed that far down every sheet.
 *
 * Each of those facts is now said once:
 *
 * | Fact | Where it is said |
 * | --- | --- |
 * | Patient, age, sex, phone, blood group | `SheetContext`, the sidebar |
 * | Registration number | The middle crumb |
 * | Specimen and when it was drawn | `SheetContext` |
 * | Test name, status, method | `SheetDocumentHead`, over the grid |
 * | The registration's other tests | `SheetTests`, below |
 *
 * What is left here is the **breadcrumb**, a **visually hidden `h1`**, and
 * the row of sibling tests. The hidden heading is not optional furniture: a
 * page with no level-one heading is a page a screen reader cannot announce,
 * and the last crumb is a crumb rather than a heading — the same thing
 * §T.11 kept when the bill's header block went.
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
export function SheetHeaderPanel({ sheet, title }: { sheet: Header; title?: string }) {
  const { orderItem } = sheet;
  const test = title ?? orderItem.test?.name ?? "Results";

  return (
    <div className="flex flex-col gap-md">
      <Breadcrumbs
        crumbs={[
          { label: "Reports", href: "/report-register" },
          {
            label: orderItem.order.orderNumber,
            // The register narrowed to this registration — its own search
            // matches an order number. A link back to a list of one is a
            // link back to where the reader came from.
            href: `/report-register?search=${encodeURIComponent(orderItem.order.orderNumber)}`,
          },
          { label: test },
        ]}
      />

      {/* Announced, never drawn. It names the three things §33 opens with,
          because a screen reader's first statement about this page should
          not be narrower than the one a sighted reader gets from the
          heading, the crumb and the sidebar together. */}
      <h1 className="sr-only-label">
        {[test, orderItem.order.orderNumber, patient(sheet)].filter(Boolean).join(" · ")}
      </h1>

      {/* The registration's other tests, so moving between them does not go
          through a screen that is no longer in the rail. Renders nothing on
          a single-test registration, or without `order:read`. */}
      <SheetTests orderId={orderItem.orderId} current={orderItem.id} />
    </div>
  );
}

/** `Devtosh Maity · P-2026-000008`, or nothing where no patient was sent. */
function patient(sheet: Header): string {
  const record = sheet.orderItem.order.patient;
  if (!record) return "";

  return [patientName(record), record.patientCode].filter(Boolean).join(" · ");
}
