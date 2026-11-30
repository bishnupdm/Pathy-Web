"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { useAuth } from "@/lib/auth-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { formatDateTime } from "@/lib/format";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { StatusBadge } from "@/components/status-badge";
import {
  REPORT_LABEL,
  REPORT_STATUSES,
  REPORT_TONE,
  reportPatientName,
} from "@/features/reports/types";
import type { Report, ReportStatus } from "@/features/reports/types";

type StatusFilter = ReportStatus | "AWAITING_RELEASE" | "ALL";

/** The status a link asked for, when it asked for one this screen knows. */
function statusFrom(requested: string | null): StatusFilter {
  if (requested === "ALL" || requested === "AWAITING_RELEASE") return requested;
  if (REPORT_STATUSES.includes(requested as ReportStatus)) return requested as ReportStatus;
  return "AWAITING_RELEASE";
}

/**
 * Reports — docs/PHASES.md Phase 12.2, docs/DESIGN.md §36.
 *
 * ## Opens on what is waiting to go out
 *
 * `AWAITING_RELEASE` covers two states that are both work: a document
 * nobody has sent, and one whose released version has been **superseded**
 * by an amendment. The second is the more urgent of the two — the patient
 * holds a report the laboratory no longer stands behind — and a screen that
 * defaulted to everything would bury it among the released.
 *
 * The filter is the API's, not this page's. Narrowing a page client-side
 * would leave the row count describing a different set from the rows.
 */
export default function ReportsPage() {
  const { user, can } = useAuth();
  const searchParams = useSearchParams();
  const branches = user?.activeTenant?.branches ?? [];

  const [status, setStatus] = useState<StatusFilter>(() => statusFrom(searchParams.get("status")));
  const [branchId, setBranchId] = useState("");

  const list = usePaginatedList<Report>("reports", {
    status,
    branchId: branchId === "" ? undefined : branchId,
  });

  if (!can("report:read")) {
    return (
      <p className="text-body text-ink-secondary">You do not have permission to view reports.</p>
    );
  }

  const columns: readonly Column<Report>[] = [
    {
      key: "number",
      header: "Report",
      render: (row) => (
        <Link href={`/reports/${row.id}`} className="text-primary hover:underline">
          <span className="font-mono">{row.reportNumber}</span>
        </Link>
      ),
    },
    {
      key: "patient",
      header: "Patient",
      render: (row) => (
        <span className="flex flex-col">
          {row.patient ? (
            <Link href={`/patients/${row.patient.id}`} className="text-primary hover:underline">
              {reportPatientName(row)}
            </Link>
          ) : (
            "—"
          )}
          <span className="font-mono text-caption text-ink-muted">
            {row.patient?.patientCode ?? ""}
          </span>
        </span>
      ),
    },
    {
      key: "order",
      header: "Order",
      render: (row) => (
        <Link href={`/orders/${row.orderId}`} className="text-primary hover:underline">
          <span className="font-mono">{row.order?.orderNumber ?? "—"}</span>
        </Link>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => (
        <span className="flex flex-col items-start gap-xs">
          <StatusBadge tone={REPORT_TONE[row.status]}>{REPORT_LABEL[row.status]}</StatusBadge>
          {row.currentVersionNumber === null ? null : (
            <span className="text-caption text-ink-muted">Version {row.currentVersionNumber}</span>
          )}
        </span>
      ),
    },
    {
      key: "released",
      header: "Released",
      render: (row) =>
        row.releasedAt === null ? (
          <span className="text-ink-muted">Not yet</span>
        ) : (
          formatDateTime(row.releasedAt)
        ),
    },
  ];

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader title="Reports" description="Documents generated from verified results." />

      <div className="flex flex-wrap items-end gap-md">
        <div className="min-w-[240px] flex-1">
          <SearchInput
            label="Search reports"
            placeholder="Report number or patient…"
            value={list.search}
            onChange={(event) => list.setSearch(event.target.value)}
          />
        </div>

        <Filter label="Status">
          <select
            aria-label="Status"
            value={status}
            onChange={(event) => setStatus(event.target.value as StatusFilter)}
            className={CONTROL}
          >
            <option value="AWAITING_RELEASE">Awaiting release</option>
            {REPORT_STATUSES.map((value) => (
              <option key={value} value={value}>
                {REPORT_LABEL[value]}
              </option>
            ))}
            <option value="ALL">All</option>
          </select>
        </Filter>

        {branches.length > 1 ? (
          <Filter label="Branch">
            <select
              aria-label="Branch"
              value={branchId}
              onChange={(event) => setBranchId(event.target.value)}
              className={CONTROL}
            >
              <option value="">All branches</option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </Filter>
        ) : null}
      </div>

      {list.error ? (
        <p role="alert" className="rounded-sm bg-error-soft px-md py-sm text-small text-error">
          {list.error}
        </p>
      ) : null}

      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(row) => row.id}
        caption="Laboratory reports"
        loading={list.loading}
        emptyState={
          <EmptyState
            title={
              status === "AWAITING_RELEASE"
                ? "Nothing is waiting to go out. A report appears here once it has been generated from verified results."
                : "No reports match these filters."
            }
          />
        }
      />

      <Pagination
        page={list.page}
        pageSize={list.meta.pageSize ?? 25}
        total={list.meta.total ?? 0}
        onPageChange={list.setPage}
      />
    </div>
  );
}

const CONTROL =
  "h-[40px] rounded-sm border border-border-strong bg-surface px-md text-body text-ink";

/** A labelled filter control — the label is always present (docs/DESIGN.md §20). */
function Filter({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-xs">
      <span className="text-label text-ink-muted">{label}</span>
      {children}
    </div>
  );
}
