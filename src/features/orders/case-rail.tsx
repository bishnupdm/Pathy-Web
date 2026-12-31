"use client";

import Link from "next/link";
import { useId } from "react";
import type { ReactNode } from "react";

import { formatShortDate } from "@/lib/format";
import { formatMoney, toMinorUnits } from "@/lib/money";
import type { Part } from "@/lib/use-part";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Surface, SurfaceHead } from "@/components/ui/surface";
import { INVOICE_LABEL, INVOICE_TONE } from "@/features/billing/types";
import type { Invoice } from "@/features/billing/types";
import { REPORT_LABEL, REPORT_TONE } from "@/features/reports/types";
import type { ReportDetail } from "@/features/reports/types";
import { labelsOffered } from "@/features/samples/labels-offered";
import { SAMPLE_LABEL, SAMPLE_TONE } from "@/features/samples/types";
import type { Sample } from "@/features/samples/types";
import { isOpenCase } from "./types";
import type { Order } from "./types";

const LINK_BUTTON =
  "inline-flex h-[32px] items-center justify-center rounded-md border border-border-strong bg-surface " +
  "px-md text-small text-ink transition-colors duration-fast hover:bg-surface-subtle";

function RailCard({
  title,
  badge,
  children,
}: {
  title: string;
  badge?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <Surface as="section" aria-labelledby={id}>
      <SurfaceHead as="h2" title={title} titleId={id} action={badge} />
      <div className="flex flex-col gap-md px-xl py-lg">{children}</div>
    </Surface>
  );
}

/** A part that did not load, which is not a part with nothing in it. */
function NotLoaded({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <Alert
      tone="error"
      action={
        <Button type="button" size="sm" onClick={onRetry}>
          Try again
        </Button>
      }
    >
      Could not load {what}.
    </Alert>
  );
}

const LOADING = <p className="text-small text-ink-muted">Loading…</p>;

function Money({
  label,
  amount,
  strong = false,
  due = false,
}: {
  label: string;
  amount: string;
  strong?: boolean;
  due?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-md">
      <dt className="text-small text-ink-secondary">{label}</dt>
      <dd
        data-numeric
        className={
          due
            ? "text-card-title font-semibold text-amount-due"
            : strong
              ? "text-body font-semibold text-ink"
              : "text-small text-ink"
        }
      >
        {amount}
      </dd>
    </div>
  );
}

/**
 * What the case costs and what is still owed.
 *
 * Every figure is the server's. Without `billing:read` it is the case's own
 * price and says nothing about payment.
 */
export function BillCard({
  order,
  bill,
  onRetry,
}: {
  order: Order;
  bill: Part<Invoice | null>;
  onRetry: () => void;
}) {
  const raised = bill.data;
  const discount = raised?.discount ?? order.discountAmount;
  const owes = raised !== null && toMinorUnits(raised.balanceAmount) > 0n;

  return (
    <RailCard
      title="Bill"
      badge={
        raised ? (
          <StatusBadge tone={INVOICE_TONE[raised.status]} size="sm">
            {INVOICE_LABEL[raised.status]}
          </StatusBadge>
        ) : bill.state === "ready" ? (
          <span className="text-small text-ink-muted">Not billed yet</span>
        ) : null
      }
    >
      {bill.state === "failed" ? (
        <NotLoaded what="the bill" onRetry={onRetry} />
      ) : bill.state === "loading" ? (
        LOADING
      ) : (
        <dl className="flex flex-col gap-sm">
          {toMinorUnits(discount) > 0n ? (
            <>
              <Money label="Subtotal" amount={formatMoney(raised?.subtotal ?? order.totalAmount)} />
              <Money label="Discount" amount={`−${formatMoney(discount)}`} />
            </>
          ) : null}
          {raised && toMinorUnits(raised.tax) > 0n ? (
            <Money label="Tax" amount={formatMoney(raised.tax)} />
          ) : null}
          <Money label="Total" amount={formatMoney(raised?.total ?? order.netAmount)} strong />
          {raised ? <Money label="Paid" amount={formatMoney(raised.paidAmount)} /> : null}
          {owes ? (
            <Money label="Amount due" amount={formatMoney(raised.balanceAmount)} due />
          ) : null}
        </dl>
      )}
      {raised ? (
        <>
          <Link href={`/billing/${raised.id}`} className={LINK_BUTTON}>
            View bill
          </Link>
          <p className="text-caption text-ink-muted">
            <span className="whitespace-nowrap">{raised.invoiceNumber}</span>
            {!isOpenCase(order)
              ? null
              : toMinorUnits(raised.paidAmount) > 0n
                ? ". Money has been received, so the tests cannot be changed. For another test, make a new case."
                : ". To cancel this case, cancel its bill first."}
          </p>
        </>
      ) : null}
    </RailCard>
  );
}

/** Where the report stands. Making one is the page's own next step. */
export function ReportCard({
  report,
  reported,
  total,
  onRetry,
}: {
  report: Part<ReportDetail | null>;
  reported: number;
  total: number;
  onRetry: () => void;
}) {
  const made = report.data?.report ?? null;
  return (
    <RailCard
      title="Report"
      badge={
        made ? (
          <StatusBadge tone={REPORT_TONE[made.status]} size="sm">
            {REPORT_LABEL[made.status]}
          </StatusBadge>
        ) : null
      }
    >
      {report.state === "failed" ? (
        <NotLoaded what="the report" onRetry={onRetry} />
      ) : report.state === "loading" ? (
        LOADING
      ) : made ? (
        <>
          <p className="text-small text-ink-secondary">
            {made.reportNumber}
            {made.releasedAt === null ? "" : ` · released ${formatShortDate(made.releasedAt)}`}
          </p>
          <Link href={`/reports/${made.id}`} className={LINK_BUTTON}>
            Open report
          </Link>
        </>
      ) : (
        <p className="text-small text-ink-muted">
          {total === 0
            ? "There are no tests to report on."
            : reported === total
              ? "Every test is reported. The report has not been made yet."
              : reported === 0
                ? "Waiting for results."
                : "Waiting for the remaining results."}
        </p>
      )}
    </RailCard>
  );
}

/** The tubes, planned when the case was created. The barcode is the link. */
export function SamplesCard({
  orderId,
  samples,
  onRetry,
}: {
  orderId: string;
  samples: Part<Sample[]>;
  onRetry: () => void;
}) {
  if (samples.state === "failed") {
    return (
      <RailCard title="Samples">
        <NotLoaded what="the samples" onRetry={onRetry} />
      </RailCard>
    );
  }
  if (samples.data === null || samples.data.length === 0) return null;

  return (
    <RailCard
      title="Samples"
      badge={
        labelsOffered() ? (
          <Link
            href={`/samples/labels?orderId=${orderId}`}
            className="text-small font-medium text-primary hover:underline"
          >
            Print labels
          </Link>
        ) : undefined
      }
    >
      <ul className="-my-sm divide-y divide-border">
        {samples.data.map((sample) => (
          <li key={sample.id} className="flex items-center justify-between gap-md py-sm">
            <span className="flex min-w-0 flex-col">
              <span className="text-small text-ink">
                {sample.sampleType?.name ?? "Specimen"}
                {sample.container ? ` · ${sample.container.name}` : ""}
                {sample.replacesSampleId ? " · recollection" : ""}
              </span>
              <Link
                href={`/samples/${sample.id}`}
                className="font-mono text-caption text-primary hover:underline"
              >
                {sample.barcode}
              </Link>
            </span>
            <StatusBadge tone={SAMPLE_TONE[sample.status]} size="sm">
              {SAMPLE_LABEL[sample.status]}
            </StatusBadge>
          </li>
        ))}
      </ul>
    </RailCard>
  );
}
