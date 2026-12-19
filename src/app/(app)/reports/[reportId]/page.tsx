"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";

import { ApiError, apiData } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { DescriptionList, Fact } from "@/components/ui/description-list";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { StatusBadge } from "@/components/status-badge";
import { tabHref } from "@/features/operations/tabs";
import { DeliveryPanel } from "@/features/reports/delivery-panel";
import { ReportActions, openReportPdf } from "@/features/reports/report-actions";
import { VersionCard } from "@/features/reports/version-card";
import {
  REPORT_LABEL,
  REPORT_TONE,
  reportCoverage,
  reportPatientName,
} from "@/features/reports/types";
import type { ReportCoverage, ReportDetail, ReportVersion } from "@/features/reports/types";
import type { Order } from "@/features/orders/types";

/**
 * One report and every version it has had — docs/PHASES.md Phase 12.2,
 * docs/DESIGN.md §36.
 *
 * ## Released state is stated, not implied
 *
 * §36 asks that a released report "visually communicate immutability", and
 * the way it does that here is by saying so in words next to the version
 * number and the moment — because a badge alone does not tell somebody that
 * what they are looking at can no longer be changed. `VersionCard` carries
 * the sealed treatment; this screen carries the sentence about the report
 * as a whole.
 *
 * ## Every version is openable
 *
 * "Every prior version retrievable" is the phase's own requirement, and a
 * history that listed versions without letting anyone read them would not
 * meet it. Each card opens the PDF that version was released as — the
 * stored bytes, never re-rendered. There is deliberately no control
 * anywhere on this screen that re-renders an existing version.
 *
 * ## It says which tests are not on the document
 *
 * Generation renders what has been verified and omits the rest, so a
 * partially reported order produces a report that is silent about the tests
 * still at the bench (docs/UI_IMPLEMENTATION_PLAN.md §R.2 A-5). The count
 * comes from `order_items.status` on `GET /orders/:id`; **the stored PDF is
 * not annotated**, because the browser must not write on a document it did
 * not render (§R.3 B-12).
 */
export default function ReportPage({ params }: { params: Promise<{ reportId: string }> }) {
  const { reportId } = use(params);

  const [detail, setDetail] = useState<ReportDetail | null>(null);
  const [coverage, setCoverage] = useState<ReportCoverage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    apiData<ReportDetail>(`/api/v1/reports/${reportId}`, { signal: controller.signal })
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setDetail(loaded);
        setError(null);
        setLoading(false);

        // The order's lines, for what is **not** on the document. A second
        // request rather than a new field on the report: the order already
        // answers this, and the report endpoint is shared with the list.
        // Its failure is swallowed — the coverage line is context, and a
        // report screen that would not open because of it would be worse
        // than one that cannot count.
        // `void`, not returned: chained into the promise above, a failure
        // to count would land in the report's own error state and claim the
        // report could not be loaded when it had been.
        void apiData<Order>(`/api/v1/orders/${loaded.report.orderId}`, {
          signal: controller.signal,
        })
          .then((order) => {
            if (!controller.signal.aborted) setCoverage(reportCoverage(order.items));
          })
          .catch(() => undefined);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          caught instanceof ApiError
            ? caught.status === 404
              ? "That report does not exist in this laboratory."
              : caught.message
            : "Could not load this report.",
        );
        setLoading(false);
      });

    return () => controller.abort();
  }, [reportId]);

  if (loading) return <DetailSkeleton label="Loading the report" />;

  if (error || !detail) {
    return (
      <Alert tone="error" title="Report not available">
        {error ?? "Could not load this report."}
      </Alert>
    );
  }

  const { report, versions } = detail;

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        crumbs={[{ label: "Reports", href: tabHref("reports") }, { label: report.reportNumber }]}
        title={report.reportNumber}
        status={
          <StatusBadge tone={REPORT_TONE[report.status]}>{REPORT_LABEL[report.status]}</StatusBadge>
        }
        description={[reportPatientName(report), report.patient?.patientCode]
          .filter(Boolean)
          .join(" · ")}
        action={<ReportActions report={report} onChanged={setDetail} />}
      />

      <Surface level="outline" padding="lg">
        <DescriptionList columns={4}>
          <Fact label="Current version">
            {report.currentVersionNumber === null ? null : `Version ${report.currentVersionNumber}`}
          </Fact>
          <Fact label="Released" numeric>
            {report.releasedAt === null ? (
              <span className="text-ink-muted">Not yet</span>
            ) : (
              formatDateTime(report.releasedAt)
            )}
          </Fact>
          <Fact label="Order" mono>
            <Link href={`/orders/${report.orderId}`} className="text-primary hover:underline">
              {report.order?.orderNumber ?? "View order"}
            </Link>
          </Fact>
          <Fact label="Patient">
            {report.patient ? (
              <Link
                href={`/patients/${report.patient.id}`}
                className="text-primary hover:underline"
              >
                {reportPatientName(report)}
              </Link>
            ) : null}
          </Fact>
        </DescriptionList>
      </Surface>

      {/* §36: a released document has to say that it cannot be changed. */}
      {report.status === "RELEASED" ? (
        <Alert tone="success" title="Released and sealed">
          This version has been released and can no longer be changed. A correction is an amendment
          — a new version carrying a reason, with this one kept exactly as it went out.
        </Alert>
      ) : null}

      {report.status === "AMENDED" ? (
        <Alert tone="error" title="The patient holds a superseded report">
          Version {report.currentVersionNumber} supersedes what the patient holds and has not been
          released. Release it so they have the corrected report.
        </Alert>
      ) : null}

      <Coverage coverage={coverage} />

      {/* Delivery sits above the version history: getting the report to the
          patient is what somebody opened this screen to do, and the history
          is what they consult when it did not work (docs/DESIGN.md §36). */}
      <DeliveryPanel report={report} />

      <section className="flex flex-col gap-md">
        <h2 className="text-section-title text-ink">Versions</h2>

        {openError ? <Alert tone="error">{openError}</Alert> : null}

        <ol className="flex flex-col gap-md">
          {versions.map((version: ReportVersion) => (
            <VersionCard
              key={version.id}
              report={report}
              version={version}
              onOpen={() => {
                setOpenError(null);
                void openReportPdf(report.id, version.id).catch(() =>
                  setOpenError(
                    `Could not open version ${String(version.versionNumber)}. The stored document could not be fetched.`,
                  ),
                );
              }}
            />
          ))}
        </ol>
      </section>
    </div>
  );
}

/**
 * Which ordered tests are on the document — §R.2 A-5.
 *
 * Says nothing at all until the order's lines have been read, and nothing
 * about a document it cannot count: a silent omission is the failure mode
 * this exists to close, and a wrong count would be a worse one.
 */
function Coverage({ coverage }: { coverage: ReportCoverage | null }) {
  if (coverage === null || coverage.total === 0) return null;

  if (coverage.outstanding.length === 0) {
    return (
      <p className="text-caption text-ink-muted">
        All {coverage.total} {coverage.total === 1 ? "test" : "tests"} on this order are reported on
        this document.
      </p>
    );
  }

  return (
    <Alert
      tone="warning"
      title={`${String(coverage.reported)} of ${String(coverage.total)} tests reported`}
    >
      {coverage.outstanding.length === 1
        ? "This test is not on the document: "
        : "These tests are not on the document: "}
      {coverage.outstanding.join(", ")}. A report generated now carries only what has been verified.
    </Alert>
  );
}
