"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Handshake } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { readAll } from "@/lib/csv";
import type { CsvColumn } from "@/lib/csv";
import { formatDate, formatPhone } from "@/lib/format";
import { useListSummary } from "@/lib/use-list-summary";
import { NARROW, useMediaQuery } from "@/lib/use-media-query";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useUrlFilters } from "@/lib/use-url-filter";
import { Button } from "@/components/ui/button";
import { CsvButton } from "@/components/ui/csv-button";
import { EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { FilterCard, FilterSearch } from "@/components/ui/filter-card";
import { FilterDateRange } from "@/components/ui/filter-date-range";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { RecordTable } from "@/components/ui/record-table";
import { SortSelect } from "@/components/ui/sort-select";
import { TotalsStrip, moneyOf } from "@/components/ui/totals-strip";
import { Amount, LoadFailed, NoAccess } from "@/features/business/parts";
import { countOf, fileName, oneOf, periodOf, withQuery } from "@/features/business/period";
import type { ReferralRow, ReferralSummary } from "@/features/business/types";

const PERIOD = periodOf(30);
const FILTERS = { ...PERIOD, sort: oneOf("BILLED", "CASES", "DUE", "NAME") };

const nameOf = (row: ReferralRow): string => row.doctor?.name ?? "Self (no doctor)";

const FILE: CsvColumn<ReferralRow>[] = [
  { header: "Referred by", value: nameOf },
  { header: "Phone", value: (row) => row.doctor?.phone },
  { header: "Cases", value: (row) => row.cases },
  { header: "Patients", value: (row) => row.patients },
  { header: "Billed", value: (row) => row.billed },
  { header: "Received", value: (row) => row.received },
  { header: "Due", value: (row) => row.due },
  { header: "Share %", value: (row) => row.share },
  { header: "Last case", value: (row) => row.lastCaseAt.slice(0, 10) },
];

/** What each doctor's cases are worth — docs/UI_IMPLEMENTATION_PLAN.md §AZ. */
export default function ReferralBusinessPage() {
  const { can } = useAuth();
  const { branchId } = useBranch();
  const narrow = useMediaQuery(NARROW);
  // The case-wise report needs these two as well as this page's own.
  const opensCases = can("order:read") && can("billing:read");

  const [{ from, to, sort }, setFilters] = useUrlFilters(FILTERS);
  const narrowing = {
    branchId: branchFilter(branchId),
    from: from || undefined,
    to: to || undefined,
  };
  const list = usePaginatedList<ReferralRow>(
    "business/referrals",
    { ...narrowing, sort },
    { urlState: true },
  );
  // The search the list has committed, not the one being typed.
  const search = useSearchParams().get("search") ?? undefined;
  const [changes, setChanges] = useState(0);
  const summary = useListSummary<ReferralSummary>(
    "/api/v1/business/referrals/summary",
    { ...narrowing, search },
    changes,
  );
  const [clears, setClears] = useState(0);

  if (!can("business:read")) return <NoAccess to="referral business" />;

  function refresh(): void {
    list.reload();
    setChanges((count) => count + 1);
  }

  function clear(): void {
    setClears((count) => count + 1);
    list.setSearch("");
    setFilters({ from: PERIOD.from(null), to: PERIOD.to(null) });
  }

  const dated = from !== PERIOD.from(null) || to !== PERIOD.to(null);

  const columns: Column<ReferralRow>[] = [
    {
      key: "doctor",
      header: "Referred by",
      render: (row) => (
        <span className="flex flex-col items-start gap-[2px]">
          {row.doctor && opensCases ? (
            <Link
              href={withQuery("/business/cases", { doctorId: row.doctor.id, from, to })}
              title="Show these cases"
              className="text-small font-medium text-primary hover:underline"
            >
              {row.doctor.name}
            </Link>
          ) : (
            <span className="text-small font-medium text-ink">{nameOf(row)}</span>
          )}
          {row.doctor?.phone ? (
            <span className="text-caption font-normal text-ink-muted" data-numeric>
              {formatPhone(row.doctor.phone)}
            </span>
          ) : null}
        </span>
      ),
    },
    { key: "cases", header: "Cases", numeric: true, render: (row) => row.cases },
    { key: "patients", header: "Patients", numeric: true, render: (row) => row.patients },
    {
      key: "billed",
      header: "Billed",
      numeric: true,
      render: (row) => <Amount value={row.billed} />,
    },
    {
      key: "share",
      header: "Share",
      render: (row) => (
        <span className="flex items-center gap-sm whitespace-nowrap">
          <span
            aria-hidden="true"
            className="h-1.5 w-16 overflow-hidden rounded-pill bg-surface-subtle"
          >
            <span
              className="block h-full rounded-pill bg-chart-1"
              style={{ width: `${row.share}%` }}
            />
          </span>
          <span className="text-small text-ink-secondary" data-numeric>
            {row.share}%
          </span>
        </span>
      ),
    },
    {
      key: "received",
      header: "Received",
      numeric: true,
      render: (row) => <Amount value={row.received} tone="received" />,
    },
    {
      key: "due",
      header: "Due",
      numeric: true,
      render: (row) => <Amount value={row.due} tone="due" />,
    },
    ...(narrow
      ? []
      : ([
          {
            key: "last",
            header: "Last case",
            render: (row) => (
              <span className="text-small whitespace-nowrap text-ink-secondary" data-numeric>
                {formatDate(row.lastCaseAt)}
              </span>
            ),
          },
        ] satisfies Column<ReferralRow>[])),
  ];

  return (
    <div className="flex flex-col gap-lg">
      <PageHeader
        title="Referral business"
        description="What each referring doctor's cases are worth."
        action={
          <CsvButton
            name={fileName("referral-business", from, to)}
            columns={FILE}
            rows={() =>
              readAll<ReferralRow>("/api/v1/business/referrals", { ...narrowing, sort, search })
            }
            disabled={list.rows.length === 0}
          />
        }
      />

      <FilterCard onClear={dated ? clear : undefined}>
        <FilterSearch
          label="Search doctors"
          placeholder="Doctor's name"
          value={list.search}
          onChange={(event) => list.setSearch(event.target.value)}
          onClear={() => list.setSearch("")}
        />
        <FilterDateRange
          key={clears}
          label="Date range"
          from={from}
          to={to}
          active={dated}
          months
          onChange={setFilters}
        />
      </FilterCard>

      {list.error ? (
        <LoadFailed what="referral business" reason={list.error} onRetry={refresh} />
      ) : (
        <>
          <TotalsStrip
            label="Totals for these referrals"
            totals={[
              {
                label: "Doctors who referred",
                value: summary && String(summary.doctors),
              },
              {
                label: "Referred cases",
                value: summary && String(summary.referredCases),
                note: summary && `of ${countOf(summary.cases, "case")}`,
              },
              {
                label: "Billed from referrals",
                value: moneyOf(summary?.referredBilled),
                note: summary && `of ${moneyOf(summary.billed) ?? ""}`,
              },
              { label: "Due", value: moneyOf(summary?.due), note: "on all cases", tone: "due" },
            ]}
          />

          <div className="flex justify-end">
            <SortSelect
              value={sort}
              onChange={(event) => setFilters({ sort: FILTERS.sort(event.target.value) })}
            >
              <option value="BILLED">Most billed first</option>
              <option value="CASES">Most cases first</option>
              <option value="DUE">Most due first</option>
              <option value="NAME">Name</option>
            </SortSelect>
          </div>

          <RecordTable
            columns={columns}
            rows={list.rows}
            rowKey={(row) => row.doctor?.id ?? "self"}
            caption="Business by referring doctor"
            loading={list.loading}
            emptyState={
              dated || search ? (
                <EmptyState
                  title="No referrals match these filters."
                  action={
                    <Button type="button" size="sm" onClick={clear}>
                      Clear filters
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={<Handshake aria-hidden="true" className="size-5" />}
                  title="No cases in the last 30 days."
                  description="The doctor chosen on a visit is who the case counts for."
                />
              )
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
