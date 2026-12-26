"use client";

import Link from "next/link";
import { Search } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useUrlFilters } from "@/lib/use-url-filter";
import { formatDateTime, todayIso } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { DateRange } from "@/components/ui/date-range";
import { FILTER_CONTROL, FilterBar, FilterChip, FilterField } from "@/components/ui/filter-bar";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/status-badge";
import { patientName } from "@/features/patients/types";
import { ORDER_LABEL, ORDER_PRIORITIES, ORDER_TONE, PRIORITY_LABEL } from "@/features/orders/types";
import type { OrderPriority, OrderStatus, OrderSummary } from "@/features/orders/types";

/**
 * The order worklist.
 *
 * Opens on today, because "what has been ordered today" is the question a
 * branch asks constantly (docs/DESIGN.md §79). Priority is a column rather
 * than a filter default: an urgent order that scrolled off the first page is
 * exactly the one nobody should have to go looking for.
 *
 * Priority also carries a leading rail on the row, so a STAT order is
 * findable by scanning down the left edge rather than across to the fourth
 * column (docs/UI_IMPLEMENTATION_PLAN.md §F.8).
 */
const ORDER_FILTERS: readonly (OrderStatus | "ALL")[] = [
  "CONFIRMED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
  "ALL",
];

/** Every order, unless narrowed. */
const statusFrom = (raw: string | null): OrderStatus | "ALL" =>
  ORDER_FILTERS.includes(raw as OrderStatus | "ALL") ? (raw as OrderStatus | "ALL") : "ALL";

const priorityFrom = (raw: string | null): OrderPriority | "" =>
  ORDER_PRIORITIES.includes(raw as OrderPriority) ? (raw as OrderPriority) : "";

/** Today, unless the URL says otherwise — the default is unchanged. */
const dateFrom = (raw: string | null): string => raw ?? todayIso();

export default function OrdersPage() {
  const { can } = useAuth();
  const { branchId } = useBranch();

  const [{ status, priority, from, to }, setFilters] = useUrlFilters({
    status: statusFrom,
    priority: priorityFrom,
    from: dateFrom,
    to: dateFrom,
  });

  const list = usePaginatedList<OrderSummary>(
    "orders",
    {
      status,
      priority: priority === "" ? undefined : priority,
      branchId: branchFilter(branchId),
      from: from === "" ? undefined : from,
      to: to === "" ? undefined : to,
    },
    { urlState: true },
  );

  if (!can("order:read")) {
    return (
      <Alert tone="info" title="No access to orders">
        You do not have permission to view orders. An administrator can grant it.
      </Alert>
    );
  }

  const columns: Column<OrderSummary>[] = [
    {
      key: "orderNumber",
      header: "Order",
      width: "190px",
      render: (row) => (
        <span className="flex items-center gap-sm">
          {/* The priority rail. Decorative — the Priority column carries
              the word, and §6 forbids colour as the only signal. Routine is
              unmarked so the exceptions stay visible. */}
          <span
            aria-hidden="true"
            className={
              "h-5 w-0.75 shrink-0 rounded-pill " +
              (row.priority === "STAT"
                ? "bg-error"
                : row.priority === "URGENT"
                  ? "bg-warning-fill"
                  : "bg-transparent")
            }
          />
          <Link
            href={`/orders/${row.id}`}
            className="font-mono text-small text-primary hover:underline"
          >
            {row.orderNumber}
          </Link>
        </span>
      ),
    },
    {
      key: "patient",
      header: "Patient",
      render: (row) =>
        row.patient ? (
          <Link href={`/patients/${row.patient.id}`} className="text-ink hover:underline">
            {patientName(row.patient)}
            <span className="ml-sm font-mono text-caption text-ink-muted">
              {row.patient.patientCode}
            </span>
          </Link>
        ) : (
          <span className="text-ink-muted">—</span>
        ),
    },
    {
      key: "createdAt",
      header: "Placed",
      width: "185px",
      render: (row) => (
        <span className="text-small text-ink-secondary" data-numeric>
          {formatDateTime(row.createdAt)}
        </span>
      ),
    },
    {
      key: "priority",
      header: "Priority",
      width: "110px",
      render: (row) =>
        row.priority === "ROUTINE" ? (
          <span className="text-small text-ink-muted">Routine</span>
        ) : (
          // Only the exceptions are marked. A badge on every row would make
          // the urgent ones invisible.
          <StatusBadge tone="verification" size="sm">
            {PRIORITY_LABEL[row.priority]}
          </StatusBadge>
        ),
    },
    {
      key: "netAmount",
      header: "Total",
      numeric: true,
      width: "130px",
      // A decimal string the server derived in NUMERIC, handed to `Intl`
      // untouched. Never parsed to a number (AGENTS.md, Money).
      render: (row) => <span className="text-ink">{formatMoney(row.netAmount)}</span>,
    },
    {
      key: "status",
      header: "Status",
      width: "150px",
      render: (row) => (
        <StatusBadge tone={ORDER_TONE[row.status]} size="sm">
          {ORDER_LABEL[row.status]}
        </StatusBadge>
      ),
    },
  ];

  const todayValue = todayIso();
  const defaultRange = from === todayValue && to === todayValue;

  function resetRange() {
    const value = todayIso();
    setFilters({ from: value, to: value });
  }

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Orders"
        description="Tests and packages ordered at the branches you work in."
        action={
          can("patient:read") ? (
            <Link href="/patients">
              <Button
                type="button"
                variant="primary"
                icon={<Search aria-hidden="true" className="size-4" />}
              >
                Find a patient
              </Button>
            </Link>
          ) : undefined
        }
      />

      <FilterBar
        search={
          <SearchInput
            label="Search orders"
            placeholder="Order number, patient name or ID…"
            value={list.search}
            onChange={(event) => list.setSearch(event.target.value)}
            onClear={() => list.setSearch("")}
          />
        }
        chips={
          <>
            {status === "ALL" ? null : (
              <FilterChip
                label="Status"
                value={ORDER_LABEL[status]}
                onRemove={() => setFilters({ status: "ALL" })}
              />
            )}
            {priority === "" ? null : (
              <FilterChip
                label="Priority"
                value={PRIORITY_LABEL[priority]}
                onRemove={() => setFilters({ priority: "" })}
              />
            )}
            {defaultRange ? null : (
              <FilterChip
                label="Date"
                value={from === "" && to === "" ? "Any date" : `${from || "…"} – ${to || "…"}`}
                onRemove={resetRange}
              />
            )}
          </>
        }
      >
        <FilterField label="Status">
          <Select
            aria-label="Status"
            value={status}
            onChange={(event) => setFilters({ status: event.target.value as OrderStatus | "ALL" })}
            className={FILTER_CONTROL}
          >
            <option value="ALL">All</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="IN_PROGRESS">In progress</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
          </Select>
        </FilterField>

        <FilterField label="Priority">
          <Select
            aria-label="Priority"
            value={priority}
            onChange={(event) => setFilters({ priority: event.target.value as OrderPriority | "" })}
            className={FILTER_CONTROL}
          >
            <option value="">Any</option>
            {ORDER_PRIORITIES.map((value) => (
              <option key={value} value={value}>
                {PRIORITY_LABEL[value]}
              </option>
            ))}
          </Select>
        </FilterField>

        <DateRange
          from={from}
          to={to}
          onChange={(range) => {
            setFilters({ from: range.from, to: range.to });
          }}
        />
      </FilterBar>

      {list.error ? <Alert tone="error">{list.error}</Alert> : null}

      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(row) => row.id}
        rowHref={(row) => `/orders/${row.id}`}
        caption="Orders at the branches you work in"
        loading={list.loading}
        loadingLabel="Loading orders"
        emptyState={
          <EmptyState
            title="No orders match these filters."
            description="An order is placed against an open visit."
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
  );
}
