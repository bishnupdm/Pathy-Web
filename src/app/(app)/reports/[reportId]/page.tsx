"use client";

import { use, useState } from "react";
import { ClipboardList, TriangleAlert } from "lucide-react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useApi } from "@/lib/use-api";
import { useUrlFilter } from "@/lib/use-url-filter";
import { Alert } from "@/components/ui/alert";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { Button } from "@/components/ui/button";
import { MenuLink } from "@/components/ui/menu";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { StickyBar } from "@/components/ui/sticky-bar";
import { TabPanel, Tabs } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/status-badge";
import { oneOf } from "@/features/business/period";
import { CaseContext } from "@/features/case-context/case-context";
import type { Order } from "@/features/orders/types";
import { DeliveryHistory } from "@/features/reports/delivery-panel";
import { NOT_SENT, deliverySummary } from "@/features/reports/delivery-types";
import type { Delivery } from "@/features/reports/delivery-types";
import type { ReportDocument } from "@/features/reports/document-model";
import { ReportActions } from "@/features/reports/report-actions";
import { ReportPreviewPane } from "@/features/reports/report-preview-pane";
import { ReportSheet } from "@/features/reports/report-sheet";
import {
  LIVE,
  PrintReport,
  ReportMenuItems,
  useReportTools,
} from "@/features/reports/report-tools";
import { SendReport } from "@/features/reports/send-report";
import {
  REPORT_LABEL,
  REPORT_TONE,
  renderFailure,
  reportCoverage,
  reportPatientName,
} from "@/features/reports/types";
import type { Report, ReportCoverage, ReportDetail } from "@/features/reports/types";
import { useVersionPdf } from "@/features/reports/use-version-pdf";
import { VersionCard } from "@/features/reports/version-card";
import { EnterResultsLink, useResultsTarget } from "@/features/results/enter-results-link";

/** On the address, and Back still leaves the report in one press. */
const tabOf = oneOf("document", "history");
type Tab = ReturnType<typeof tabOf>;

/**
 * One report — docs/PHASES.md Phase 12.2, docs/DESIGN.md §36,
 * docs/UI_IMPLEMENTATION_PLAN.md §BF.
 *
 * ## The document, and one next step
 *
 * The decision this screen exists for is about what the document **says**, so
 * the document has the page to itself. Its versions and what has been sent are
 * the History tab. The header stays in view and carries what is done next: release
 * it, or once it is released, print or send it. Everything else is in its `⋯` menu (§BN).
 *
 * ## It asks only for what it shows
 *
 * The live document is the largest answer here, letterhead images and all, and
 * a version does not need it: that is its own PDF. So it is asked for
 * only when somebody chooses it, and the PDF only once the Document tab is open.
 *
 * ## Every version is openable, and none is brought up to date
 *
 * Choosing a version shows the PDF of what it held when it was made (see
 * `ReportPreviewPane`), in the template as it is now. No control here changes one.
 *
 * ## It says which tests are not on the document
 *
 * A report carries what has been verified and is silent about the rest (§R.2
 * A-5). The count comes from `order_items.status`; the PDF is not
 * annotated (§R.3 B-12).
 */
export default function ReportPage({ params }: { params: Promise<{ reportId: string }> }) {
  const { reportId } = use(params);
  const { can } = useAuth();

  const [tab, setTab] = useUrlFilter<Tab>("tab", tabOf, { history: "replace" });
  /** A version's id, or `LIVE`. Null follows whichever version is current. */
  const [chosen, setChosen] = useState<string | null>(null);
  /** Why the last thing asked for here was refused. */
  const [actionError, setActionError] = useState<string | null>(null);
  // Kept once opened, so coming back to the document does not fetch it again.
  const [documentOpened, setDocumentOpened] = useState(tab === "document");
  if (tab === "document" && !documentOpened) setDocumentOpened(true);

  const record = useApi<ReportDetail>(`/api/v1/reports/${reportId}`);
  const report = record.data?.report;
  const versions = record.data?.versions ?? [];

  const shown =
    chosen === LIVE
      ? null
      : (versions.find((one) => one.id === chosen) ??
        versions.find((one) => one.id === report?.currentVersionId) ??
        versions[0] ??
        null);

  // The same questions the case sidebar and the History tab ask, sent once.
  const order = useApi<Order>(
    report && can("order:read") ? `/api/v1/orders/${report.orderId}` : null,
  ).data;
  const deliveries = useApi<Delivery[]>(
    report?.status === "RELEASED" ? `/api/v1/reports/${reportId}/deliveries` : null,
  ).data;
  const live = useApi<ReportDocument>(
    report && shown === null && documentOpened
      ? `/api/v1/orders/${report.orderId}/report/preview`
      : null,
  );

  const pdf = useVersionPdf(report, shown, documentOpened);
  const onPage = shown === null && tab === "document" && live.data !== undefined;
  const tools = useReportTools({
    report,
    pdf,
    waiting:
      documentOpened &&
      (shown === null ? live.loading : pdf.bytes === null && pdf.failure === null),
    onPage,
    onError: setActionError,
  });
  const results = useResultsTarget(order ?? null);

  if (record.loading) return <ReportSkeleton />;

  if (!report) {
    return (
      <Alert tone="error" title="Report not available">
        {record.error instanceof ApiError
          ? record.error.status === 404
            ? "That report does not exist in this laboratory."
            : record.error.message
          : "Could not load this report."}
      </Alert>
    );
  }

  // Nothing is left to enter, so it is one of the things seldom wanted.
  const tucked = results !== null && results.waiting === 0;
  const coverage = order ? reportCoverage(order.items) : null;
  const delivery = deliveries ? deliverySummary(deliveries, report.currentVersionId) : null;
  const document = live.data ?? null;
  const documentError =
    live.error === null || document !== null
      ? null
      : live.error instanceof ApiError
        ? live.error.message
        : "The document could not be assembled.";

  return (
    <>
      <div className="no-print flex flex-col gap-lg">
        {/* Pinned, because releasing must never need a scroll to reach. Not on
            a phone, where it would cover the page it heads.

            `ReportActions` opens its dialogs in here, and `Modal` is not a
            portal: anything further down the page that is positioned at
            `--z-page-sticky` or above would paint over them. */}
        <StickyBar
          as="header"
          className="-top-xl! -mx-xxl -mt-xl bg-canvas px-xxl pt-lg max-tablet:static"
        >
          <div className="relative flex flex-wrap items-end justify-between gap-x-lg gap-y-md">
            <div className="flex min-w-0 grow basis-48 flex-col gap-xs max-desktop:pr-14">
              <Breadcrumbs
                crumbs={[
                  { label: "Reports", href: "/report-register" },
                  { label: report.reportNumber },
                ]}
              />

              {/* Whose it is, beside the button that sends it to them. */}
              <div className="flex flex-wrap items-center gap-x-md gap-y-xs">
                <h1 className="text-page-title text-ink">
                  <span className="sr-only-label">Report {report.reportNumber} for </span>
                  {reportPatientName(report)}
                </h1>
                <Standing report={report} delivery={delivery} onOpen={() => setTab("history")} />
              </div>
            </div>

            <div className="flex flex-wrap items-start gap-sm">
              {tucked ? null : (
                <EnterResultsLink order={order ?? null} className="h-(--control-height-desktop)" />
              )}
              {report.status === "RELEASED" ? <PrintReport tools={tools} /> : null}
              <SendReport report={report} onError={setActionError} />
              <ReportActions
                report={report}
                onChanged={(updated) => {
                  record.replace(() => updated);
                  // A release or an amendment is about the current version.
                  setChosen(null);
                }}
                more={
                  <>
                    {tucked ? (
                      <MenuLink href={results.href}>
                        <ClipboardList
                          aria-hidden="true"
                          className="size-4 shrink-0 text-ink-muted"
                        />
                        View results
                      </MenuLink>
                    ) : null}
                    <ReportMenuItems
                      report={report}
                      versions={versions}
                      selected={shown}
                      unreported={coverage !== null && coverage.outstanding.length > 0}
                      tools={tools}
                      onSelect={(choice) => {
                        setChosen(choice);
                        setTab("document");
                      }}
                    />
                  </>
                }
              />
            </div>
          </div>

          <Tabs<Tab>
            label="Report sections"
            value={tab}
            onChange={setTab}
            className="mt-sm"
            tabs={[
              { value: "document", label: "Document" },
              { value: "history", label: "History" },
            ]}
          />
        </StickyBar>

        {actionError ? <Alert tone="error">{actionError}</Alert> : null}

        {report.status === "AMENDED" ? (
          <Alert tone="error">
            <strong>The patient holds a superseded report.</strong> Release version{" "}
            {report.currentVersionNumber} so they have the correction.
          </Alert>
        ) : null}

        {record.data?.outOfDate ? (
          <OutOfDate
            orderId={report.orderId}
            onMade={(updated) => {
              record.replace(() => updated);
              setChosen(null);
            }}
          />
        ) : null}

        {documentOpened ? (
          <div hidden={tab !== "document"}>
            <TabPanel>
              <div className="flex flex-col gap-lg">
                <Outstanding coverage={coverage} />
                <ReportPreviewPane
                  report={report}
                  selected={shown}
                  pdf={pdf}
                  onSelect={setChosen}
                  document={document}
                  documentError={documentError}
                />
              </div>
            </TabPanel>
          </div>
        ) : null}

        {tab === "history" ? (
          <TabPanel>
            <div className="flex flex-col gap-xl">
              <DeliveryHistory report={report} versions={versions} />

              <section aria-labelledby="versions-heading" className="flex flex-col gap-md">
                <h2 id="versions-heading" className="text-card-title text-ink">
                  Versions
                </h2>
                <ol className="flex flex-col gap-md">
                  {versions.map((version) => (
                    <VersionCard
                      key={version.id}
                      report={report}
                      version={version}
                      onOpen={() => {
                        setChosen(version.id);
                        setTab("document");
                      }}
                    />
                  ))}
                </ol>
              </section>
            </div>
          </TabPanel>
        ) : null}

        {/* One rail for this registration, identical on the bill and the result
            sheets (§AC). It is given the case and reads its own data. */}
        <CaseContext orderId={report.orderId} patientId={report.patientId} />
      </div>

      {/* The printer's copy of the live document, revealed by `@media print`.
          Rendered ahead of time, because a print handler cannot be sure its
          data has arrived; and only while the live document is the one on
          screen, so Ctrl-P cannot print something else. A version is
          printed from its own PDF, which is what the patient was given. */}
      {onPage && document !== null ? (
        <div className="report-print-only">
          <ReportSheet document={document} chrome={document.chrome} />
        </div>
      ) : null}
    </>
  );
}

/**
 * How far it has come, said once: that it was sent already says that it was released.
 *
 * Nothing about sending while it has not been sent, because the buttons beside it say
 * that. One that failed leads to where it is tried again.
 */
function Standing({
  report,
  delivery,
  onOpen,
}: {
  report: Report;
  delivery: ReturnType<typeof deliverySummary> | null;
  onOpen: () => void;
}) {
  if (delivery?.sent) {
    return (
      <StatusBadge tone="completed" size="sm">
        {delivery.text}
      </StatusBadge>
    );
  }

  return (
    <>
      <StatusBadge tone={REPORT_TONE[report.status]} size="sm">
        {REPORT_LABEL[report.status]}
      </StatusBadge>
      {delivery?.failed ? (
        <button
          type="button"
          className="inline-flex items-center gap-xs text-small font-semibold text-error hover:underline"
          onClick={onOpen}
        >
          <TriangleAlert aria-hidden="true" className="size-4" />
          {delivery.text}
        </button>
      ) : delivery && delivery.text !== NOT_SENT ? (
        <span className="text-small text-ink-secondary">{delivery.text}</span>
      ) : null}
    </>
  );
}

/**
 * The ordered tests that are not on the document — §R.2 A-5.
 *
 * Silent until the case's tests have been read: a wrong count would be worse
 * than none.
 */
function Outstanding({ coverage }: { coverage: ReportCoverage | null }) {
  if (coverage === null || coverage.outstanding.length === 0) return null;

  return (
    <Alert tone="warning">
      <strong>Not on this report yet:</strong> {coverage.outstanding.join(", ")}
    </Alert>
  );
}

/**
 * What is on screen was made before a result that is on the report now —
 * docs/UI_IMPLEMENTATION_PLAN.md §Z.9.
 *
 * Releasing puts it right by itself. This is for seeing it first.
 */
function OutOfDate({
  orderId,
  onMade,
}: {
  orderId: string;
  onMade: (detail: ReportDetail) => void;
}) {
  const { can } = useAuth();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function update() {
    setBusy(true);
    setFailure(null);
    try {
      onMade(await apiData<ReportDetail>(`/api/v1/orders/${orderId}/report`, { method: "POST" }));
    } catch (caught) {
      setFailure(renderFailure(caught, "Could not update it. Try again.").message);
      setBusy(false);
    }
  }

  return (
    <Alert
      tone="warning"
      title="Results have changed since this copy was made"
      action={
        can("report:generate") ? (
          <Button
            type="button"
            size="sm"
            loading={busy}
            loadingLabel="Updating…"
            onClick={() => void update()}
          >
            Update this copy
          </Button>
        ) : null
      }
    >
      {failure ?? "Releasing the report uses the results as they are now."}
    </Alert>
  );
}

/** The page's own shape, so nothing moves when the report arrives. */
function ReportSkeleton() {
  return (
    <SkeletonRegion label="Loading the report" className="flex flex-col gap-lg">
      <div className="flex flex-col gap-sm border-b border-border pb-md">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-7 w-60" />
        <Skeleton className="h-4 w-80 max-w-full" />
        <Skeleton className="mt-sm h-6 w-60" />
      </div>
      <Skeleton className="h-150 w-full rounded-xl" />
    </SkeletonRegion>
  );
}
