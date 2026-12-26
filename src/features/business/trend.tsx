"use client";

import { useState } from "react";
import { ChartColumn } from "lucide-react";

import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { BarChart } from "@/components/ui/bar-chart";
import { EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { RecordTable } from "@/components/ui/record-table";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SurfacePanel } from "@/components/ui/surface";
import { Amount } from "./parts";
import type { BusinessAnalysis, Takings } from "./types";

type Bucket = BusinessAnalysis["trend"][number];

const bucketTitle = (by: BusinessAnalysis["by"], start: string): string =>
  by === "week" ? `Week of ${formatDate(start)}` : bucketLabel(by, start, true);

function bucketLabel(by: BusinessAnalysis["by"], start: string, full = false): string {
  const date = formatDate(start);
  if (by === "month") return date.slice(3);
  return full ? date : date.slice(0, 6);
}

export function moneyColumns<T extends Takings>(spends: boolean): Column<T>[] {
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

/**
 * The same figures as bars or as a table, whichever reads better.
 *
 * `inset` leaves out the card, for a screen that puts it inside one.
 */
export function BusinessTrend({
  analysis,
  spends,
  inset = false,
}: {
  analysis: BusinessAnalysis;
  spends: boolean;
  inset?: boolean;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const { by, trend } = analysis;
  const every = by === "day" ? "day" : by === "week" ? "week" : "month";

  const title = `Billed and received by ${every}`;
  const toggle = (
    <SegmentedControl
      label="Show as"
      value={view}
      segments={[
        { value: "chart", label: "Chart" },
        { value: "table", label: "Table" },
      ]}
      onChange={setView}
    />
  );
  const figures =
    analysis.totals.cases === 0 &&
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
    );

  if (inset) {
    return (
      <div className="flex flex-col gap-md">
        <div className="flex flex-wrap items-center justify-between gap-md">
          <h3 className="text-label text-ink">{title}</h3>
          {toggle}
        </div>
        {figures}
      </div>
    );
  }

  return (
    <SurfacePanel title={title} action={toggle} bodyClassName="px-xl py-lg">
      {figures}
    </SurfacePanel>
  );
}
