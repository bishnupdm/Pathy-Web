"use client";

import { use, useEffect, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { StickyBar } from "@/components/ui/sticky-bar";
import { StatusBadge } from "@/components/status-badge";
import { DeliveryPanel } from "@/features/reports/delivery-panel";
import { ReportActions, openReportPdf } from "@/features/reports/report-actions";
import { CaseContext } from "@/features/case-context/case-context";
import { ReportPreviewPane } from "@/features/reports/report-preview-pane";
import { ReportSheet } from "@/features/reports/report-sheet";
import { EnterResultsLink } from "@/features/results/enter-results-link";
import { VersionCard } from "@/features/reports/version-card";
import type { ReportDocument } from "@/features/reports/document-model";
import {
  REPORT_LABEL,
  REPORT_TONE,
  reportCoverage,
  reportPatientName,
} from "@/features/reports/types";
import type { ReportCoverage, ReportDetail, ReportVersion } from "@/features/reports/types";
import type { Order } from "@/features/orders/types";

/**
 * One report — the document, what it is about, and the three acts that can
 * be performed on it. docs/PHASES.md Phase 12.2, docs/DESIGN.md §36.
 *
 * ## It is a workspace now, not a fact sheet
 *
 * It used to be a column of panels *about* a document nobody could see
 * without opening a second tab, and that is backwards: the decision this
 * screen exists for — release this, or do not — is a decision about what
 * the document **says**. So the document is the main column, the facts
 * around it are a rail beside it, and the acts are a bar pinned to the foot
 * where they stay reachable from any scroll position.
 *
 * The document is the **real PDF**, embedded. Not a second layout drawn in
 * the browser from the same model, which is the defect
 * `docs/UI_IMPLEMENTATION_PLAN.md` §T.1 exists to prevent — see
 * `ReportPreviewPane` for the full argument and for why a released version
 * is never re-rendered.
 *
 * ## Released state is stated, not implied
 *
 * §36 asks that a released report "visually communicate immutability", and
 * the way it does that here is by saying so in words — beside the version
 * selector, and again as a statement above the history. A badge alone does
 * not tell somebody that what they are looking at can no longer be changed.
 *
 * ## Every version is openable
 *
 * "Every prior version retrievable" is the phase's own requirement. The
 * selector switches the pane between them and each card still opens its own
 * PDF in a tab. There is deliberately no control anywhere on this screen
 * that re-renders an existing version.
 *
 * ## It says which tests are not on the document
 *
 * Generation renders what has been verified and omits the rest, so a
 * partially reported order produces a report that is silent about the tests
 * still at the bench (§R.2 A-5). The count comes from `order_items.status`
 * on `GET /orders/:id`; **the stored PDF is not annotated**, because the
 * browser must not write on a document it did not render (§R.3 B-12).
 */
export default function ReportPage({ params }: { params: Promise<{ reportId: string }> }) {
  const { reportId } = use(params);

  const [detail, setDetail] = useState<ReportDetail | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [coverage, setCoverage] = useState<ReportCoverage | null>(null);
  const [document, setDocument] = useState<ReportDocument | null>(null);
  const [documentError, setDocumentError] = useState<string | null>(null);
  const [shown, setShown] = useState<ReportVersion | null>(null);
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
          .then((fetched) => {
            if (controller.signal.aborted) return;
            setOrder(fetched);
            setCoverage(reportCoverage(fetched.items));
          })
          .catch(() => undefined);

        // The document itself — the rail reads it for context and
        // `ReportSheet` draws the page from it.
        //
        // Its failure is **kept**, not swallowed. It used to be dropped
        // because nothing but a rail depended on it; the main column does
        // now, and a dropped rejection would leave the pane waiting on a
        // document that is never coming — which is the state a deployment
        // with the `reports` feature off is permanently in.
        void apiData<ReportDocument>(`/api/v1/orders/${loaded.report.orderId}/report/preview`, {
          signal: controller.signal,
        })
          .then((model) => {
            if (!controller.signal.aborted) setDocument(model);
          })
          .catch((caught: unknown) => {
            if (controller.signal.aborted) return;
            setDocumentError(
              caught instanceof ApiError ? caught.message : "The document could not be assembled.",
            );
          });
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

  // The current version is what opens, reconciled during render rather than
  // from an effect — an effect would paint an empty pane once first, and a
  // released report must never appear to have no document.
  const current = detail?.versions.find((one) => one.id === detail.report.currentVersionId);
  const [seenVersion, setSeenVersion] = useState<string | null>(null);
  if (detail && seenVersion !== (current?.id ?? null)) {
    setSeenVersion(current?.id ?? null);
    setShown(current ?? detail.versions[0] ?? null);
  }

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
    <div className="flex flex-col gap-lg">
      {/* Everything the operator works with, and nothing the printer
          reproduces: the sheet below is the printed copy. */}
      <div className="no-print flex flex-col gap-lg">
        <PageHeader
          crumbs={[{ label: "Reports", href: "/report-register" }, { label: report.reportNumber }]}
          title={report.reportNumber}
          status={
            <StatusBadge tone={REPORT_TONE[report.status]}>
              {REPORT_LABEL[report.status]}
            </StatusBadge>
          }
          description={[reportPatientName(report), report.patient?.patientCode]
            .filter(Boolean)
            .join(" · ")}
        />

        {report.status === "AMENDED" ? (
          <Alert tone="error" title="The patient holds a superseded report">
            Version {report.currentVersionNumber} supersedes what the patient holds and has not been
            released. Release it so they have the corrected report.
          </Alert>
        ) : null}

        <Coverage coverage={coverage} />

        {/* One column. The context rail used to be a second grid track
          here and is now the shell's right sidebar (§AA), which is pinned
          beside `main`, full height, minimises to a strip, and does not
          take width from the document at every breakpoint to do it. */}
        <div className="flex min-w-0 flex-col gap-lg">
          <ReportPreviewPane
            report={report}
            versions={versions}
            selected={shown}
            onSelect={setShown}
            document={document}
            documentError={documentError}
          />

          {report.status === "RELEASED" ? (
            <Alert tone="success" title="Released and sealed">
              This version has been released and can no longer be changed. A correction is an
              amendment — a new version carrying a reason, with this one kept exactly as it went
              out.
            </Alert>
          ) : null}

          {/* Delivery sits above the version history: getting the report to
              the patient is what somebody opened this screen to do, and the
              history is what they consult when it did not work (§36). */}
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

        {/* The case sidebar — one rail for this registration, identical on
          the bill and the result sheets (§AC). It is given the case and
          reads its own data, so this screen cannot make it differ from
          theirs. */}
        <CaseContext orderId={report.orderId} patientId={report.patientId} />
      </div>

      {/* The printer's copy of the live document — the same component the
          pane shows on screen, revealed only by `@media print`.

          Rendered always rather than built inside a print handler, which is
          the one moment the page cannot be sure its data has arrived; and
          only while the live document is the one on screen, so Ctrl-P
          cannot print something different from what is being read. A
          stored version is printed from its own PDF, which is the artifact
          the patient was given. */}
      {document !== null && shown === null ? (
        <div className="report-print-only">
          <ReportSheet document={document} chrome={document.chrome} />
        </div>
      ) : null}

      {/* The acts, pinned to the foot of the scrollport. Releasing is the
          decision this screen exists for and it must not require scrolling
          past the document to reach — which is exactly what it required
          when it lived in the page header above a full-page PDF.

          `ReportActions` brings its own confirmations, and `Modal` is
          `fixed inset-0 z-(--z-overlay)` rather than a portal — so nesting
          it here puts an overlay-level element inside a `--z-page-sticky`
          stacking context (`stacking.test.tsx` documents that ladder). It
          is safe **because this bar is the last thing in the page**:
          nothing in this subtree paints after it, so the confirmation
          still covers the screen, and the shell's own overlays — the
          command palette, toasts — sit outside this subtree and correctly
          stay above it. Anything added below this bar would break that, so
          add it above. */}
      <StickyBar
        edge="bottom"
        as="section"
        aria-label="Report actions"
        className="no-print -mx-lg mt-lg border-t border-border bg-surface px-lg py-md"
      >
        <div className="flex flex-wrap items-center justify-between gap-md">
          <EnterResultsLink order={order} />
          <ReportActions report={report} onChanged={setDetail} />
        </div>
      </StickyBar>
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
