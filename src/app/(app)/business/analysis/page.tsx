"use client";

import { useState } from "react";

import { useAuth } from "@/lib/auth-context";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { usePart } from "@/lib/use-part";
import { useUrlFilters } from "@/lib/use-url-filter";
import { FilterCard } from "@/components/ui/filter-card";
import { FilterDateRange } from "@/components/ui/filter-date-range";
import { PageHeader } from "@/components/ui/page-header";
import { RankedBars } from "@/components/ui/ranked-bars";
import { RecordTable } from "@/components/ui/record-table";
import { Skeleton } from "@/components/ui/skeleton";
import { SurfacePanel } from "@/components/ui/surface";
import { TotalsStrip } from "@/components/ui/totals-strip";
import { LoadFailed, NoAccess, takingsTotals } from "@/features/business/parts";
import { describeChange, describePeriod, periodOf, withQuery } from "@/features/business/period";
import { BusinessTrend, moneyColumns } from "@/features/business/trend";
import type { BusinessAnalysis } from "@/features/business/types";

const PERIOD = periodOf(30);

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
      <BusinessTrend analysis={analysis} spends={spends} />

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
