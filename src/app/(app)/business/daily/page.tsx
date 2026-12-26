"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarDays } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { branchFilter, useBranch } from "@/lib/branch-context";
import type { CsvColumn } from "@/lib/csv";
import { formatDate } from "@/lib/format";
import { usePart } from "@/lib/use-part";
import { useUrlFilters } from "@/lib/use-url-filter";
import { CsvButton } from "@/components/ui/csv-button";
import { EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { FilterCard } from "@/components/ui/filter-card";
import { FilterDateRange } from "@/components/ui/filter-date-range";
import { PageHeader } from "@/components/ui/page-header";
import { RankedBars } from "@/components/ui/ranked-bars";
import { RecordTable } from "@/components/ui/record-table";
import { SurfacePanel } from "@/components/ui/surface";
import { TotalsStrip } from "@/components/ui/totals-strip";
import { METHOD_LABEL } from "@/features/billing/types";
import { Amount, LoadFailed, NoAccess, takingsTotals } from "@/features/business/parts";
import { countOf, fileName, periodOf, withQuery } from "@/features/business/period";
import type { DailyBusiness } from "@/features/business/types";
import { CATEGORY_LABEL } from "@/features/expenses/types";

type Day = DailyBusiness["days"][number];

const PERIOD = periodOf(7);

/** What came in and went out, day by day — docs/UI_IMPLEMENTATION_PLAN.md §AZ. */
export default function DailyBusinessPage() {
  const { can } = useAuth();
  const { branchId } = useBranch();
  const allowed = can("business:read");
  const spends = can("expense:read");

  const [{ from, to }, setFilters] = useUrlFilters(PERIOD);
  /** Counted, so that Clear also closes the custom dates. */
  const [clears, setClears] = useState(0);
  const dated = from !== PERIOD.from(null) || to !== PERIOD.to(null);

  const [part, reload] = usePart<DailyBusiness>(
    allowed
      ? withQuery("/api/v1/business/daily", { branchId: branchFilter(branchId), from, to })
      : null,
  );
  if (!allowed) return <NoAccess to="daily business" />;

  const daily = part.data ?? undefined;
  const loading = part.state === "loading";

  function clear(): void {
    setClears((count) => count + 1);
    setFilters({ from: PERIOD.from(null), to: PERIOD.to(null) });
  }

  const columns: Column<Day>[] = [
    {
      key: "day",
      header: "Day",
      render: (row) => (
        <Link
          href={withQuery("/business/daily", { from: row.day, to: row.day })}
          className="text-small whitespace-nowrap text-primary hover:underline"
          title="Show only this day"
        >
          {formatDate(row.day)}
        </Link>
      ),
    },
    { key: "cases", header: "Cases", numeric: true, render: (row) => row.cases || "—" },
    {
      key: "billed",
      header: "Billed",
      numeric: true,
      render: (row) => <Amount value={row.billed} />,
    },
    {
      key: "received",
      header: "Received",
      numeric: true,
      render: (row) => <Amount value={row.received} tone="received" />,
    },
    ...(spends
      ? ([
          {
            key: "spent",
            header: "Spent",
            numeric: true,
            render: (row) => <Amount value={row.spent ?? "0.00"} />,
          },
          {
            key: "net",
            header: "Left over",
            numeric: true,
            render: (row) => <Amount value={row.net ?? "0.00"} tone="left" />,
          },
        ] satisfies Column<Day>[])
      : []),
  ];

  const file: CsvColumn<Day>[] = [
    { header: "Day", value: (row) => row.day },
    { header: "Cases", value: (row) => row.cases },
    { header: "Billed", value: (row) => row.billed },
    { header: "Received", value: (row) => row.received },
    ...(spends
      ? [
          { header: "Spent", value: (row: Day) => row.spent },
          { header: "Left over", value: (row: Day) => row.net },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-lg">
      <PageHeader
        title="Daily business"
        description="What was billed, received and spent each day."
        action={
          <CsvButton
            name={fileName("daily-business", from, to)}
            columns={file}
            rows={() => Promise.resolve(daily?.days ?? [])}
            disabled={!daily?.days.length}
          />
        }
      />

      <FilterCard onClear={dated ? clear : undefined}>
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

      {part.state === "failed" ? (
        <LoadFailed what="daily business" onRetry={reload} />
      ) : (
        <>
          <TotalsStrip
            label="Totals for these days"
            totals={takingsTotals(daily?.totals, { spends })}
          />

          <div className="grid items-start gap-lg min-[1280px]:grid-cols-[minmax(0,1fr)_320px]">
            <RecordTable
              columns={columns}
              rows={daily?.days ?? []}
              rowKey={(row) => row.day}
              caption="Business by day"
              loading={loading}
              emptyState={
                <EmptyState
                  icon={<CalendarDays aria-hidden="true" className="size-5" />}
                  title="Nothing happened on these days."
                  description="Try more days."
                />
              }
            />

            {daily ? (
              <div className="grid items-start gap-lg tablet:grid-cols-2 min-[1280px]:grid-cols-1">
                <SurfacePanel title="How it was paid" bodyClassName="px-xl py-lg">
                  <RankedBars
                    empty="No payments on these days."
                    rows={daily.methods.map((row) => ({
                      key: row.method,
                      name: METHOD_LABEL[row.method],
                      note: countOf(row.count, "payment"),
                      amount: row.amount,
                    }))}
                  />
                </SurfacePanel>
                <SurfacePanel title="Who took the money" bodyClassName="px-xl py-lg">
                  <RankedBars
                    empty="No payments on these days."
                    rows={daily.collectors.map((row, index) => ({
                      key: String(index),
                      name: row.name ?? "Not recorded",
                      note: countOf(row.count, "payment"),
                      amount: row.amount,
                    }))}
                  />
                </SurfacePanel>
                {daily.categories ? (
                  <SurfacePanel title="Where it was spent" bodyClassName="px-xl py-lg">
                    <RankedBars
                      empty="No expenses on these days."
                      rows={daily.categories.map((row) => ({
                        key: row.category,
                        name: CATEGORY_LABEL[row.category],
                        note: countOf(row.count, "expense"),
                        amount: row.amount,
                      }))}
                    />
                  </SurfacePanel>
                ) : null}
              </div>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
