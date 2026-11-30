"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";

import { ApiError, apiData } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/status-badge";
import { DeliveryPanel } from "@/features/reports/delivery-panel";
import { ReportActions, openReportPdf } from "@/features/reports/report-actions";
import { REPORT_LABEL, REPORT_TONE, reportPatientName } from "@/features/reports/types";
import type { ReportDetail, ReportVersion } from "@/features/reports/types";

/**
 * One report and every version it has had — docs/PHASES.md Phase 12.2,
 * docs/DESIGN.md §36.
 *
 * ## Released state is stated, not implied
 *
 * §36 asks that a released report "visually communicate immutability", and
 * the way it does that here is by saying so in words next to the version
 * number and the moment — because a badge alone does not tell somebody that
 * what they are looking at can no longer be changed.
 *
 * ## Every version is openable
 *
 * "Every prior version retrievable" is the phase's own requirement, and a
 * history that listed versions without letting anyone read them would not
 * meet it. Each row opens the PDF that version was released as — the stored
 * bytes, never re-rendered.
 */
export default function ReportPage({ params }: { params: Promise<{ reportId: string }> }) {
  const { reportId } = use(params);

  const [detail, setDetail] = useState<ReportDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    apiData<ReportDetail>(`/api/v1/reports/${reportId}`)
      .then((loaded) => {
        if (!active) return;
        setDetail(loaded);
        setError(null);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setError(
          caught instanceof ApiError
            ? caught.status === 404
              ? "That report does not exist in this laboratory."
              : caught.message
            : "Could not load this report.",
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reportId]);

  if (loading) return <p className="text-body text-ink-secondary">Loading…</p>;

  if (error || !detail) {
    return (
      <p role="alert" className="rounded-sm bg-error-soft px-md py-sm text-small text-error">
        {error ?? "Could not load this report."}
      </p>
    );
  }

  const { report, versions } = detail;

  return (
    <div className="flex flex-col gap-xl">
      <Link href="/reports" className="text-small text-ink-secondary hover:text-ink">
        ← Back to reports
      </Link>

      <PageHeader
        title={report.reportNumber}
        description={[reportPatientName(report), report.patient?.patientCode]
          .filter(Boolean)
          .join(" · ")}
        action={<ReportActions report={report} onChanged={setDetail} />}
      />

      <section className="grid gap-lg rounded-sm border border-border bg-surface p-xl sm:grid-cols-2 lg:grid-cols-4">
        <Detail label="Status">
          <StatusBadge tone={REPORT_TONE[report.status]}>{REPORT_LABEL[report.status]}</StatusBadge>
        </Detail>

        <Detail label="Current version">
          {report.currentVersionNumber === null ? "—" : `Version ${report.currentVersionNumber}`}
        </Detail>

        <Detail label="Released">
          {report.releasedAt === null ? (
            <span className="text-ink-muted">Not yet</span>
          ) : (
            formatDateTime(report.releasedAt)
          )}
        </Detail>

        <Detail label="Order">
          <Link href={`/orders/${report.orderId}`} className="text-primary hover:underline">
            <span className="font-mono">{report.order?.orderNumber ?? "View order"}</span>
          </Link>
        </Detail>
      </section>

      {/* §36: a released document has to say that it cannot be changed. */}
      {report.status === "RELEASED" ? (
        <p
          role="status"
          className="rounded-sm border border-border bg-surface-subtle px-md py-sm text-small text-ink-secondary"
        >
          This version has been released and can no longer be changed. A correction is an amendment
          — a new version carrying a reason, with this one kept exactly as it went out.
        </p>
      ) : null}

      {report.status === "AMENDED" ? (
        <p role="alert" className="rounded-sm bg-error-soft px-md py-sm text-small text-error">
          Version {report.currentVersionNumber} supersedes what the patient holds and has not been
          released. Release it so they have the corrected report.
        </p>
      ) : null}

      {/* Delivery sits above the version history: getting the report to the
          patient is what somebody opened this screen to do, and the history
          is what they consult when it did not work (docs/DESIGN.md §36). */}
      <DeliveryPanel report={report} />

      <History reportId={report.id} versions={versions} />
    </div>
  );
}

/** Every version, newest first, each openable as the PDF it was released as. */
function History({ reportId, versions }: { reportId: string; versions: readonly ReportVersion[] }) {
  const [error, setError] = useState<string | null>(null);

  return (
    <section className="flex flex-col gap-md">
      <h2 className="text-section-title text-ink">Versions</h2>

      {error ? (
        <p role="alert" className="rounded-sm bg-error-soft px-md py-sm text-small text-error">
          {error}
        </p>
      ) : null}

      <ol className="flex flex-col gap-md">
        {versions.map((version) => (
          <li
            key={version.id}
            className="flex flex-wrap items-start justify-between gap-lg rounded-sm border border-border bg-surface p-lg"
          >
            <div className="flex flex-col gap-xs">
              <span className="flex flex-wrap items-center gap-md">
                <span className="text-body font-semibold text-ink">
                  Version {version.versionNumber}
                </span>
                {version.releasedAt === null ? (
                  <StatusBadge tone="submitted">Not released</StatusBadge>
                ) : (
                  <StatusBadge tone="completed">
                    Released {formatDateTime(version.releasedAt)}
                  </StatusBadge>
                )}
              </span>

              <span className="text-caption text-ink-muted">
                Generated {formatDateTime(version.generatedAt)}
              </span>

              {version.releaseReason ? (
                <span className="text-small text-ink-secondary">
                  Reason: {version.releaseReason}
                </span>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => {
                void openReportPdf(reportId, version.id).catch(() =>
                  setError("Could not open that version."),
                );
              }}
              className="text-small text-primary hover:underline"
            >
              Open PDF
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** One labelled fact in the details grid. */
function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-xs">
      <span className="text-label text-ink-muted">{label}</span>
      <span className="text-body text-ink">{children}</span>
    </div>
  );
}
