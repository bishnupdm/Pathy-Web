"use client";

import Link from "next/link";
import { FileCheck } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useUrlFilter } from "@/lib/use-url-filter";
import { formatDateTime } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { FILTER_CONTROL, FilterBar, FilterChip, FilterField } from "@/components/ui/filter-bar";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/status-badge";
import { AwaitingGeneration } from "@/features/worklists/awaiting-generation";
import {
  REPORT_LABEL,
  REPORT_STATUSES,
  REPORT_TONE,
  reportPatientName,
} from "@/features/reports/types";
import type { Report, ReportStatus } from "@/features/reports/types";

type StatusFilter = ReportStatus | "AWAITING_RELEASE" | "ALL";

const STATUS_FILTER_LABEL: Record<StatusFilter, string> = {
  AWAITING_RELEASE: "Awaiting release",
  GENERATED: "Awaiting release",
  RELEASED: "Released",
  AMENDED: "Amended, not released",
  ALL: "All",
};

/** The status a link asked for, when it asked for one this screen knows. */
function statusFrom(requested: string | null): StatusFilter {
  if (requested === "ALL" || requested === "AWAITING_RELEASE") return requested;
  if (REPORT_STATUSES.includes(requested as ReportStatus)) return requested as ReportStatus;
  return "AWAITING_RELEASE";
}

/**
 * Which list this screen is showing.
 *
 * Two lists, not one filter: the reports list reads `GET /reports`, and
 * `awaiting-generation` reads `GET /orders?status=COMPLETED` because nothing
 * answers "completed orders with no report" (§S.9 D-2). A mode rather than a
 * status value, so neither list can be mistaken for a filter position on the
 * other.
 */
type ViewMode = "reports" | "awaiting-generation";

function viewFrom(requested: string | null): ViewMode {
  return requested === "awaiting-generation" ? requested : "reports";
}

/**
 * Reports — docs/PHASES.md Phase 12.2, docs/DESIGN.md §36.
 *
 * The `reports` tab of `/operations` since the four queues were merged
 * (§S.4.5). Lifted out of `app/(app)/reports/page.tsx` unchanged but for its
 * export and the queue strip. Both of its lists, the `view` mode that keeps
 * them apart and every filter are untouched, and `/reports` redirects here.
 *
 * ## Opens on what is waiting to go out
 *
 * `AWAITING_RELEASE` covers two states that are both work: a document
 * nobody has sent, and one whose released version has been **superseded**
 * by an amendment. The second is the more urgent of the two — the patient
 * holds a report the laboratory no longer stands behind — and a screen that
 * defaulted to everything would bury it among the released.
 *
 * That is also why `AMENDED` is the strongest thing on this list: it takes
 * the rejected tone, an error rail down the row, and a line of its own
 * saying what is wrong (docs/UI_UX.md §11.7). The rail says nothing the row
 * does not also say in words (docs/DESIGN.md §6).
 *
 * The filter is the API's, not this page's. Narrowing a page client-side
 * would leave the row count describing a different set from the rows.
 */
export function ReportsScreen() {
  const { can } = useAuth();
  const { branchId } = useBranch();

  // Both live in the URL, so every queue the strip names is a place to come
  // back to and a link to hand somebody (UI-15 acceptance 1). Choosing a
  // status stands the generation view down — it is a different list.
  const [view, setView] = useUrlFilter<ViewMode>("view", viewFrom);
  const [status, setStatus] = useUrlFilter<StatusFilter>("status", statusFrom, {
    clears: ["view"],
  });

  const list = usePaginatedList<Report>(
    "reports",
    { status, branchId: branchFilter(branchId) },
    { urlState: true },
  );

  const generating = view === "awaiting-generation";

  if (!can("report:read")) {
    return (
      <Alert tone="info" title="No access to reports">
        You do not have permission to view reports. An administrator can grant it.
      </Alert>
    );
  }

  const columns: readonly Column<Report>[] = [
    {
      key: "number",
      header: "Report",
      width: "170px",
      render: (row) => (
        <Link
          href={`/reports/${row.id}`}
          className="font-mono text-small text-primary hover:underline"
        >
          {row.reportNumber}
        </Link>
      ),
    },
    {
      key: "patient",
      header: "Patient",
      render: (row) => (
        <span className="flex flex-col">
          {row.patient ? (
            <Link href={`/patients/${row.patient.id}`} className="text-ink hover:underline">
              {reportPatientName(row)}
            </Link>
          ) : (
            <span className="text-ink-muted">—</span>
          )}
          <span className="font-mono text-caption text-ink-muted">
            {row.patient?.patientCode ?? ""}
          </span>
        </span>
      ),
    },
    {
      key: "order",
      header: "Reg. no.",
      width: "160px",
      render: (row) => (
        <Link
          href={`/orders/${row.orderId}`}
          className="font-mono text-caption text-primary hover:underline"
        >
          {row.order?.orderNumber ?? "—"}
        </Link>
      ),
    },
    {
      key: "status",
      header: "Status",
      width: "220px",
      render: (row) => (
        <span className="flex flex-col items-start gap-xs">
          <StatusBadge tone={REPORT_TONE[row.status]} size="sm">
            {REPORT_LABEL[row.status]}
          </StatusBadge>
          {row.currentVersionNumber === null ? null : (
            <span className="text-caption text-ink-muted">Version {row.currentVersionNumber}</span>
          )}
          {/* The strongest state on the list, said rather than tinted: the
              patient is holding a document that has been superseded. */}
          {row.status === "AMENDED" ? (
            <span className="text-caption font-semibold text-error">
              The patient holds a superseded report
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: "released",
      header: "Released",
      width: "185px",
      render: (row) =>
        row.releasedAt === null ? (
          <span className="text-small text-ink-muted">Not yet</span>
        ) : (
          <span className="text-small text-ink-secondary" data-numeric>
            {formatDateTime(row.releasedAt)}
          </span>
        ),
    },
  ];

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader title="Reports" description="Documents generated from verified results." />

      {generating ? (
        <AwaitingGeneration
          chips={
            <FilterChip
              label="View"
              value="Awaiting generation"
              onRemove={() => setView("reports")}
            />
          }
        />
      ) : (
        <>
          <FilterBar
            search={
              <SearchInput
                label="Search reports"
                placeholder="Report number or patient…"
                value={list.search}
                onChange={(event) => list.setSearch(event.target.value)}
                onClear={() => list.setSearch("")}
              />
            }
            chips={
              <>
                {/* A narrowed list says why — which matters most when the
                dashboard's release tile set the filter on the way in
                (docs/UI_UX.md §5.3). */}
                {status === "AWAITING_RELEASE" ? null : (
                  <FilterChip
                    label="Status"
                    value={STATUS_FILTER_LABEL[status]}
                    onRemove={() => setStatus("AWAITING_RELEASE")}
                  />
                )}
              </>
            }
          >
            {/* The two questions this screen is opened to answer, one gesture
            each. `AWAITING_RELEASE` is a server-side filter spanning
            `GENERATED` and `AMENDED`, so it is not the same as either. */}
            <SegmentedControl<StatusFilter>
              label="Status"
              value={status}
              onChange={setStatus}
              segments={[
                { value: "AWAITING_RELEASE", label: "Awaiting release" },
                { value: "AMENDED", label: "Amended" },
                { value: "RELEASED", label: "Released" },
              ]}
            />

            <FilterField label="Status">
              <Select
                aria-label="Status"
                value={status}
                onChange={(event) => setStatus(event.target.value as StatusFilter)}
                className={FILTER_CONTROL}
              >
                <option value="AWAITING_RELEASE">Awaiting release</option>
                {REPORT_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {REPORT_LABEL[value]}
                  </option>
                ))}
                <option value="ALL">All</option>
              </Select>
            </FilterField>
          </FilterBar>

          {list.error ? <Alert tone="error">{list.error}</Alert> : null}

          <DataTable
            columns={columns}
            rows={list.rows}
            rowKey={(row) => row.id}
            rowHref={(row) => `/reports/${row.id}`}
            rowClassName={(row) =>
              row.status === "AMENDED"
                ? "border-l-4 border-l-error"
                : "border-l-4 border-l-transparent"
            }
            caption="Laboratory reports"
            loading={list.loading}
            loadingLabel="Loading reports"
            emptyState={
              <EmptyState
                icon={<FileCheck aria-hidden="true" className="size-5" />}
                title={
                  status === "AWAITING_RELEASE"
                    ? "Nothing is waiting to go out."
                    : "No reports match these filters."
                }
                description={
                  status === "AWAITING_RELEASE"
                    ? "A report appears here once it has been generated from verified results."
                    : "A report is generated from a case whose results are verified."
                }
              />
            }
          />

          <Pagination
            page={list.meta.page ?? 1}
            pageSize={list.meta.pageSize ?? 25}
            total={list.meta.total ?? 0}
            onPageChange={list.setPage}
          />
        </>
      )}
    </div>
  );
}
