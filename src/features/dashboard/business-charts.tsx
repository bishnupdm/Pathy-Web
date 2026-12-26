import Link from "next/link";

import type { ApiAnswer } from "@/lib/use-api";
import { RankedBars } from "@/components/ui/ranked-bars";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { SurfacePanel } from "@/components/ui/surface";
import { TotalsStrip } from "@/components/ui/totals-strip";
import { METHOD_LABEL } from "@/features/billing/types";
import { LoadFailed, takingsTotals } from "@/features/business/parts";
import { countOf, describeChange } from "@/features/business/period";
import { BusinessTrend } from "@/features/business/trend";
import { AGE_LABEL, BILL_AGES } from "@/features/business/types";
import type { BillAgeing, BusinessAnalysis, DailyBusiness } from "@/features/business/types";

export type Days = "7" | "30";

/** More than this is what Business analysis is for. */
const ROWS = 5;

/**
 * How business is going, in pictures — docs/DESIGN.md §25.
 *
 * The same endpoints and the same chart as the Business pages, so a figure here
 * and the figure there cannot differ. One card holds the period's totals over
 * its chart, because one switch governs both.
 */
export function BusinessCharts({
  days,
  onDays,
  analysis,
  daily,
  spends,
}: {
  days: Days;
  onDays: (days: Days) => void;
  analysis: ApiAnswer<BusinessAnalysis>;
  daily: ApiAnswer<DailyBusiness>;
  spends: boolean;
}) {
  const { data } = analysis;
  const change = data?.previous?.change;

  return (
    // Its own width decides, not the window's: the menu and the side column
    // take a different share of each.
    <div className="@container flex flex-col gap-lg">
      <SurfacePanel
        title="Business"
        action={
          <SegmentedControl
            label="Period"
            value={days}
            segments={[
              { value: "7", label: "7 days" },
              { value: "30", label: "30 days" },
            ]}
            onChange={onDays}
          />
        }
      >
        {analysis.error !== null ? (
          <div className="p-xl">
            <LoadFailed what="the business figures" onRetry={analysis.reload} />
          </div>
        ) : data === undefined ? (
          <div role="status" aria-label="Loading the business figures" className="p-xl">
            <Skeleton className="h-[380px] w-full" />
          </div>
        ) : (
          <div aria-busy={analysis.previous} className={analysis.previous ? "opacity-60" : ""}>
            <TotalsStrip
              inset
              label={`Totals for the last ${days} days`}
              // What was spent is in each day's details and in the full analysis.
              totals={takingsTotals(data.totals, {
                spends,
                notes: {
                  cases: describeChange(change?.cases),
                  billed: describeChange(change?.billed),
                  received: describeChange(change?.received),
                  net: describeChange(change?.net),
                },
              }).filter((total) => total.label !== "Spent")}
            />
            <div className="flex flex-col gap-md px-xl py-lg">
              <BusinessTrend inset analysis={data} spends={spends} />
              <p className="flex flex-wrap justify-between gap-x-lg gap-y-xs text-caption text-ink-muted">
                Totals are compared with the {days} days before.
                <Link
                  href="/business/analysis"
                  className="text-small font-medium text-primary hover:underline"
                >
                  Full analysis
                </Link>
              </p>
            </div>
          </div>
        )}
      </SurfacePanel>

      {data === undefined || analysis.error !== null ? null : (
        <div className="grid gap-lg @min-[600px]:grid-cols-2">
          <SurfacePanel title="Top tests" bodyClassName="px-xl py-lg">
            <RankedBars
              empty="No tests ordered."
              rows={data.tests.slice(0, ROWS).map((row) => ({
                key: row.name,
                name: row.name,
                note: `${String(row.count)} ordered`,
                amount: row.value,
              }))}
            />
          </SurfacePanel>
          <SurfacePanel title="How patients paid" bodyClassName="px-xl py-lg">
            {daily.error !== null ? (
              <LoadFailed what="the payment methods" onRetry={daily.reload} />
            ) : daily.data === undefined ? (
              <Skeleton className="h-24 w-full" />
            ) : (
              <RankedBars
                empty="No payments in this period."
                rows={daily.data.methods.map((row) => ({
                  key: row.method,
                  name: METHOD_LABEL[row.method],
                  note: countOf(row.count, "payment"),
                  amount: row.amount,
                }))}
              />
            )}
          </SurfacePanel>
        </div>
      )}
    </div>
  );
}

/** What is owed, by how long it has been owed. In order of age, not of size. */
export function DuesByAge({ ageing }: { ageing: ApiAnswer<BillAgeing> }) {
  const { data } = ageing;

  if (ageing.error !== null) return <LoadFailed what="the dues" onRetry={ageing.reload} />;
  if (data === undefined) return <Skeleton className="h-24 w-full" />;
  return (
    <RankedBars
      empty="Nothing is owed."
      rows={BILL_AGES.filter((age) => data[age].count > 0).map((age) => ({
        key: age,
        name: (
          <Link href={`/business/dues?age=${age}`} className="hover:underline">
            {AGE_LABEL[age]}
          </Link>
        ),
        note: countOf(data[age].count, "bill"),
        amount: data[age].due,
      }))}
    />
  );
}
