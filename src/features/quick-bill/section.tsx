import { useId } from "react";
import type { ReactNode } from "react";

/**
 * One numbered stage of the quick-bill sheet.
 *
 * The sheet is **one page, not a wizard**. Everything a counter clerk needs
 * is in front of them at once; the numbers and the rule joining them say
 * what order to work in without hiding anything behind a "Next". That is
 * the difference from `/registration`, which is a three-stage workspace
 * because each of its stages writes a record before the next can begin —
 * here nothing is gated, so nothing is gated away.
 *
 * The rail is `aria-hidden` and the ordering is carried by the `<ol>` the
 * caller wraps these in, exactly as `Timeline` does it: a screen reader
 * gets "list item 1 of 2" and the heading, rather than a stray digit read
 * out before every section.
 *
 * The connector stops at the last stage so the sheet does not appear to
 * continue past its end — again `Timeline`'s rule, and the reason `last` is
 * a prop rather than something this component could work out alone.
 */
export function QuickBillSection({
  step,
  title,
  last = false,
  children,
}: {
  /** The digit in the marker. 1-based, and the caller's to keep in order. */
  step: number;
  title: string;
  /** Drops the connector below the marker. */
  last?: boolean;
  children: ReactNode;
}) {
  const headingId = useId();

  return (
    <li className="flex gap-lg">
      <div aria-hidden="true" className="flex w-7 shrink-0 flex-col items-center">
        {/* A bordered square rather than a filled disc: the marker is a
            position in a sheet, not a status, and a filled primary dot
            beside live fields reads as one (docs/DESIGN.md §6). */}
        <span
          data-numeric
          className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-caption font-semibold text-ink-secondary"
        >
          {step}
        </span>
        {last ? null : <span className="mt-xs w-px flex-1 bg-border" />}
      </div>

      <section aria-labelledby={headingId} className={"min-w-0 flex-1 " + (last ? "" : "pb-huge")}>
        <h2 id={headingId} className="text-section-title text-ink">
          {title}
        </h2>
        <div className="mt-lg">{children}</div>
      </section>
    </li>
  );
}
