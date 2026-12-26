"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Eye, History, ListChecks } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { readAll } from "@/lib/csv";
import type { CsvColumn } from "@/lib/csv";
import { formatDateTime } from "@/lib/format";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useUrlFilters } from "@/lib/use-url-filter";
import { Button } from "@/components/ui/button";
import { CsvButton } from "@/components/ui/csv-button";
import { EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { FilterCard, FilterSearch, FilterSelect } from "@/components/ui/filter-card";
import { FilterDateRange } from "@/components/ui/filter-date-range";
import { IconAction } from "@/components/ui/icon-link";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { RecordTable } from "@/components/ui/record-table";
import { EntryDrawer } from "@/features/activity/entry-drawer";
import {
  AREAS,
  describeAction,
  detailsOf,
  deviceOf,
  isWarning,
  startOfDay,
} from "@/features/activity/describe";
import type { ActivityEntry } from "@/features/activity/describe";
import { LoadFailed, NoAccess } from "@/features/business/parts";
import { fileName, periodOf } from "@/features/business/period";

const PERIOD = periodOf(7);
const FILTERS = {
  ...PERIOD,
  area: (raw: string | null) => AREAS.find((area) => area.value === raw)?.value ?? "",
};

const FILE: CsvColumn<ActivityEntry>[] = [
  { header: "When", value: (row) => formatDateTime(row.createdAt) },
  { header: "Who", value: (row) => row.actorName },
  { header: "What", value: describeAction },
  { header: "Record", value: (row) => (row.entity === "account" ? "" : row.entityLabel) },
  {
    header: "Details",
    value: (row) =>
      detailsOf(row)
        .map(({ label, from, to }) => `${label}: ${from === null ? to : `${from} → ${to}`}`)
        .join("; "),
  },
  { header: "Device", value: (row) => deviceOf(row.userAgent) },
  { header: "IP address", value: (row) => row.ipAddress },
];

/** Who did what, and when — docs/UI_IMPLEMENTATION_PLAN.md §BA. */
export default function ActivityPage() {
  const { can } = useAuth();
  const [{ from, to, area }, setFilters] = useUrlFilters(FILTERS);
  const filters = {
    entity: AREAS.find((option) => option.value === area)?.entities,
    from: startOfDay(from),
    before: startOfDay(to, 1),
  };
  const list = usePaginatedList<ActivityEntry>("audit-logs", filters, { urlState: true });
  const search = useSearchParams().get("search") ?? undefined;
  const [clears, setClears] = useState(0);
  const [viewing, setViewing] = useState<ActivityEntry | null>(null);

  if (!can("audit:read")) return <NoAccess to="the activity log" />;

  const dated = from !== PERIOD.from(null) || to !== PERIOD.to(null);
  const narrowed = dated || area !== "";

  function clear(): void {
    setClears((count) => count + 1);
    list.setSearch("");
    setFilters({ from: PERIOD.from(null), to: PERIOD.to(null), area: "" });
  }

  const columns: Column<ActivityEntry>[] = [
    {
      key: "what",
      header: "What happened",
      render: (row) => (
        <span className={`text-small ${isWarning(row) ? "text-error" : "text-ink"}`}>
          {describeAction(row)}
        </span>
      ),
    },
    {
      key: "record",
      header: "Record",
      render: (row) => (
        <span className="text-small break-words text-ink-secondary">
          {/* An account's record is the person already named beside it. */}
          {row.entity === "account" ? "—" : (row.entityLabel ?? "—")}
        </span>
      ),
    },
    {
      key: "who",
      header: "Who",
      render: (row) => <span className="text-small text-ink-secondary">{row.actorName}</span>,
    },
    {
      key: "when",
      header: "When",
      render: (row) => (
        <span className="text-small whitespace-nowrap text-ink-secondary" data-numeric>
          {formatDateTime(row.createdAt)}
        </span>
      ),
    },
    {
      key: "details",
      header: "Details",
      render: (row) => (
        <IconAction
          label="View details"
          icon={<Eye aria-hidden="true" className="size-4" />}
          onClick={() => setViewing(row)}
        />
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-lg">
      <PageHeader
        title="Activity log"
        description="Who changed what, and when. Nobody can edit or delete it."
        action={
          <CsvButton
            name={fileName("activity", from, to)}
            columns={FILE}
            rows={() => readAll<ActivityEntry>("/api/v1/audit-logs", { ...filters, search })}
            disabled={list.rows.length === 0}
          />
        }
      />

      <FilterCard onClear={narrowed ? clear : undefined}>
        <FilterSearch
          label="Search the log"
          placeholder="Person, patient or number"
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
        <FilterSelect
          label="Show"
          icon={<ListChecks className="size-3.5" />}
          active={area !== ""}
          value={area}
          onChange={(event) => setFilters({ area: FILTERS.area(event.target.value) })}
        >
          <option value="">Everything</option>
          {AREAS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </FilterSelect>
      </FilterCard>

      {list.error ? (
        <LoadFailed what="the activity log" reason={list.error} onRetry={list.reload} />
      ) : (
        <div className="flex flex-col gap-md">
          <RecordTable
            columns={columns}
            rows={list.rows}
            rowKey={(row) => row.id}
            caption="Activity"
            loading={list.loading}
            emptyState={
              <EmptyState
                icon={<History aria-hidden="true" className="size-5" />}
                title={
                  narrowed || search
                    ? "Nothing matches these filters."
                    : "Nothing in the last 7 days."
                }
                description="Changes are recorded from the day this log was added."
                action={
                  narrowed || search ? (
                    <Button type="button" size="sm" onClick={clear}>
                      Clear filters
                    </Button>
                  ) : undefined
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
        </div>
      )}

      {viewing ? <EntryDrawer entry={viewing} onClose={() => setViewing(null)} /> : null}
    </div>
  );
}
