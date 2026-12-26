"use client";

import { useState } from "react";
import { ChartColumn } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { usePart } from "@/lib/use-part";
import { useUrlFilters } from "@/lib/use-url-filter";
import { BarChart } from "@/components/ui/bar-chart";
import { EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { FilterCard } from "@/components/ui/filter-card";
import { FilterDateRange } from "@/components/ui/filter-date-range";
import { PageHeader } from "@/components/ui/page-header";
import { RankedBars } from "@/components/ui/ranked-bars";
import { RecordTable } from "@/components/ui/record-table";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { SurfacePanel } from "@/components/ui/surface";
import { TotalsStrip } from "@/components/ui/totals-strip";
import { Amount, LoadFailed, NoAccess, takingsTotals } from "@/features/business/parts";
import { describeChange, describePeriod, periodOf, withQuery } from "@/features/business/period";
import type { BusinessAnalysis, Takings } from "@/features/business/types";

type Bucket = BusinessAnalysis["trend"][number];

const PERIOD = periodOf(30);

const bucketTitle = (by: BusinessAnalysis["by"], start: string): string =>
  by === "week" ? `Week of ${formatDate(start)}` : bucketLabel(by, start, true);

function bucketLabel(by: BusinessAnalysis["by"], start: string, full = false): string {
  const date = formatDate(start);
  if (by === "month") return date.slice(3);
  return full ? date : date.slice(0, 6);
}

/** The trend, against the period before — docs/UI_IMPLEMENTATION_PLAN.md §AZ. */
export default function BusinessAnalysisPage() {
  const { can } = useAuth();
  const { branchId } = useBranch();
  const allowed = can("business:read");
  const spends = can("expense:read");

  const [{ from, to }, setFilters] = useUrlFilters(PERIOD);
  const [clears, setClears] = useState(0);
  const dated = from !== PERIOD.from(null) || to !== PERIOD.to(null);

  const [part, reload] = usePart<BusinessAnalysis>(
    allowed
      ? withQuery("/api/v1/business/analysis", { branchId: branchFilter(branchId), from, to })
      : null,
  );
  if (!allowed) return <NoAccess to="business analysis" />;

  const analysis = part.data ?? undefined;
  const change = analysis?.previous?.change;
  const notes = {
    cases: describeChange(change?.cases),
    billed: describeChange(change?.billed),
    received: describeChange(change?.received),
    spent: describeChange(change?.spent),
    net: describeChange(change?.net),
  };

  return (
    <div className="flex flex-col gap-lg">
      <PageHeader
        title="Business analysis"
        description="How business is going, and what it is made of."
      />

      <FilterCard
        onClear={
          dated
            ? () => {
                setClears((count) => count + 1);
                setFilters({ from: PERIOD.from(null), to: PERIOD.to(null) });
              }
            : undefined
        }
      >
        <FilterDateRange
          key={clears}
          label="Date range"
          from={from}
          to={to}
          active={dated}
          months
          onChange={setFilters}
        />
        {analysis?.previous ? (
          <p className="text-small text-ink-muted">
            Compared with {describePeriod(analysis.previous.from, analysis.previous.to)}
          </p>
        ) : null}
      </FilterCard>

      {part.state === "failed" ? (
        <LoadFailed what="business analysis" onRetry={reload} />
      ) : (
        <>
          <TotalsStrip
            label="Totals for this period"
            totals={[
              ...takingsTotals(analysis?.totals, { spends, notes }),
              ...(analysis?.patients
                ? [
                    {
                      label: "Patients",
                      value: String(analysis.patients.total),
                      note: `${String(analysis.patients.new)} new`,
                    },
                  ]
                : []),
            ]}
          />
          {analysis ? <Breakdown analysis={analysis} spends={spends} /> : <Loading />}
        </>
      )}
    </div>
  );
}

function Loading() {
  return (
    <div role="status" aria-label="Loading business analysis" className="flex flex-col gap-lg">
      <Skeleton className="h-[330px] w-full rounded-xl" />
      <div className="grid gap-lg desktop:grid-cols-2">
        <Skeleton className="h-64 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    </div>
  );
}

function Breakdown({ analysis, spends }: { analysis: BusinessAnalysis; spends: boolean }) {
  const ranked = (rows: BusinessAnalysis["tests"]) =>
    rows.map((row) => ({
      key: row.name,
      name: row.name,
      note: `${String(row.count)} ordered`,
      amount: row.value,
    }));

  return (
    <>
      <Trend analysis={analysis} spends={spends} />

      <div className="grid items-start gap-lg desktop:grid-cols-2">
        <SurfacePanel title="Top tests" bodyClassName="px-xl py-lg">
          <RankedBars empty="No tests ordered." rows={ranked(analysis.tests)} />
        </SurfacePanel>
        <div className="flex flex-col gap-lg">
          <SurfacePanel title="Departments" bodyClassName="px-xl py-lg">
            <RankedBars empty="No tests ordered." rows={ranked(analysis.departments)} />
          </SurfacePanel>
          <SurfacePanel title="Packages" bodyClassName="px-xl py-lg">
            <RankedBars empty="No packages ordered." rows={ranked(analysis.packages)} />
          </SurfacePanel>
        </div>
      </div>

      {analysis.branches.length > 1 ? (
        <section className="flex flex-col gap-md">
          <h2 className="text-card-title text-ink">Branches</h2>
          <RecordTable
            columns={[
              {
                key: "name",
                header: "Branch",
                render: (row) => <span className="text-small text-ink">{row.name}</span>,
              },
              ...moneyColumns(spends),
            ]}
            rows={analysis.branches}
            rowKey={(row) => row.id}
            caption="Business by branch"
            emptyState={null}
          />
        </section>
      ) : null}
    </>
  );
}

function moneyColumns<T extends Takings>(spends: boolean): Column<T>[] {
  const columns: Column<T>[] = [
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
  ];
  if (spends) {
    columns.push(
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
    );
  }
  return columns;
}

/** The same figures as bars or as a table, whichever reads better. */
function Trend({ analysis, spends }: { analysis: BusinessAnalysis; spends: boolean }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const { by, trend } = analysis;
  const every = by === "day" ? "day" : by === "week" ? "week" : "month";

  return (
    <SurfacePanel
      title={`Billed and received by ${every}`}
      action={
        <SegmentedControl
          label="Show as"
          value={view}
          segments={[
            { value: "chart", label: "Chart" },
            { value: "table", label: "Table" },
          ]}
          onChange={setView}
        />
      }
      bodyClassName="px-xl py-lg"
    >
      {analysis.totals.cases === 0 &&
      Number(analysis.totals.billed) === 0 &&
      Number(analysis.totals.received) === 0 &&
      Number(analysis.totals.spent ?? 0) === 0 ? (
        <EmptyState
          icon={<ChartColumn aria-hidden="true" className="size-5" />}
          title="Nothing happened in this period."
        />
      ) : view === "chart" ? (
        <BarChart
          label={`Billed and received by ${every}`}
          series={["Billed", "Received"]}
          points={trend.map((bucket) => ({
            key: bucket.start,
            label: bucketLabel(by, bucket.start),
            title: bucketTitle(by, bucket.start),
            bars: [bucket.billed, bucket.received],
            also: [
              { label: "Cases", value: String(bucket.cases) },
              ...(spends
                ? [
                    { label: "Spent", value: formatMoney(bucket.spent) },
                    { label: "Left over", value: formatMoney(bucket.net) },
                  ]
                : []),
            ],
          }))}
        />
      ) : (
        <div className="max-h-[420px] overflow-auto">
          <RecordTable<Bucket>
            columns={[
              {
                key: "start",
                header: every.charAt(0).toUpperCase() + every.slice(1),
                render: (row) => (
                  <span className="text-small whitespace-nowrap text-ink">
                    {bucketTitle(by, row.start)}
                  </span>
                ),
              },
              ...moneyColumns<Bucket>(spends),
            ]}
            rows={trend}
            rowKey={(row) => row.start}
            caption={`Business by ${every}`}
            emptyState={null}
          />
        </div>
      )}
    </SurfacePanel>
  );
}
