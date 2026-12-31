"use client";

import type { ReactNode } from "react";

import { StatusBadge } from "@/components/status-badge";
import { reportCoverage } from "@/features/reports/types";
import { useCaseTests } from "./case-tests";
import { SheetTests } from "./sheet-tests";
import { RESULT_LABEL, RESULT_TONE } from "./types";
import type { ResultStatus, SheetHeader } from "./types";

/**
 * The heading of one result sheet — the test, and how far along it is.
 * docs/UI_IMPLEMENTATION_PLAN.md §Z.6.
 *
 * ## Why this exists at all
 *
 * The screen used to carry a `PageHeader`: the test name as an `h1`, a
 * status badge beside it, the patient under it, and the method under that.
 * With the sidebar stating the patient and the breadcrumb stating the
 * registration, the test name was on the screen three times — crumb, title,
 * and the band above the table — and the block was **removed by explicit
 * instruction on 2026-12-22**.
 *
 * What survived the removal is the part that is not a repetition: the
 * **name of what is being reported** and the **status of the record**. A
 * status is a claim rather than an identifier — it is the one thing in that
 * block no other surface was saying — which is the same reason §T.11 kept
 * the bill's badge when its own header block went.
 *
 * ## One component, three disciplines
 *
 * All three result screens render this, for the reason `SheetHeaderPanel`
 * is one component rather than three: a quantitative sheet saying "Draft"
 * where a culture says nothing is three screens drifting apart. The
 * quantitative grid renders it inside the surface that holds the table, as
 * a report prints a section heading over its columns; the other two render
 * it flush, because they have no single table for it to sit on.
 */
export function SheetDocumentHead({
  sheet,
  status,
  trailing,
  inset = true,
}: {
  sheet: SheetHeader;
  /** The furthest-behind status on the sheet, or null if nothing is stated. */
  status: ResultStatus | null;
  /** Anything the discipline counts — the quantitative sheet's parameters. */
  trailing?: ReactNode;
  /**
   * Padded for a surface, or flush for a page.
   *
   * The quantitative sheet puts this inside the bordered surface that
   * holds its table, so the band needs the surface's own gutter. The other
   * two put it straight on the page, where that gutter would indent the
   * heading away from everything under it.
   */
  inset?: boolean;
}) {
  const { test, id, orderId } = sheet.orderItem;
  const tests = useCaseTests(orderId);

  // Over a case of several tests the band is what they are chosen from.
  if (tests.length > 1) {
    const { reported, total } = reportCoverage(tests);
    const state = status === null ? "Nothing entered" : RESULT_LABEL[status];

    return (
      <header className={`@container bg-card-header p-sm ${inset ? "" : "rounded-xl"}`}>
        <h2 className="sr-only-label">
          {test?.name ?? "Results"}, {state}
        </h2>
        {/* What is known about them goes beside the tests where there is room for both,
            and on a line under them where there is not. The width is the card's own:
            the case's sidebar takes as much of the screen as a phone does. */}
        <div className="flex flex-col gap-sm @min-[56rem]:flex-row">
          <SheetTests tests={tests} current={id} status={state} />
          <div className="flex flex-wrap items-baseline justify-between gap-x-md px-sm text-caption text-ink-secondary @min-[56rem]:flex-col @min-[56rem]:flex-nowrap @min-[56rem]:items-end @min-[56rem]:justify-start @min-[56rem]:py-sm">
            <p className="text-small font-semibold text-ink" data-numeric>
              {reported} of {total} done
            </p>
            <p className="flex flex-wrap gap-x-md">
              {test?.method ? <span>Method: {test.method}</span> : null}
              {trailing}
            </p>
          </div>
        </div>
      </header>
    );
  }

  return (
    <header
      className={
        "flex flex-wrap items-baseline justify-between gap-md border-b border-border " +
        (inset ? "bg-card-header px-lg py-md" : "pb-md")
      }
    >
      <h2 className="flex flex-wrap items-baseline gap-sm text-card-title text-primary">
        {sheet.orderItem.test?.name ?? "Results"}
        {sheet.orderItem.test?.code ? (
          <span className="font-mono text-caption font-normal text-ink-secondary">
            {sheet.orderItem.test.code}
          </span>
        ) : null}
        {/* The badge is inside the heading so a screen reader announces the
            state with the name it belongs to, rather than as a stray word
            after it. */}
        {status ? (
          <StatusBadge tone={RESULT_TONE[status]} size="sm">
            {RESULT_LABEL[status]}
          </StatusBadge>
        ) : (
          <StatusBadge tone="pending" size="sm">
            Nothing entered
          </StatusBadge>
        )}
      </h2>

      <div className="flex flex-wrap items-baseline gap-md text-caption text-ink-secondary">
        {/* The method qualifies the values under it, which is where a report
            prints it too. It was the page header's `meta` until that block
            went. */}
        {sheet.orderItem.test?.method ? <span>Method: {sheet.orderItem.test.method}</span> : null}
        {trailing}
      </div>
    </header>
  );
}
