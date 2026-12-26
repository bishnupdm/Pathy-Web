"use client";

import Link from "next/link";
import { Search } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useUrlFilters } from "@/lib/use-url-filter";
import { formatDateTime } from "@/lib/format";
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
import { INVOICE_LABEL, INVOICE_TONE } from "@/features/billing/types";
import type { Invoice, InvoiceStatus } from "@/features/billing/types";

type StatusFilter = InvoiceStatus | "ALL" | "OUTSTANDING";

const STATUS_FILTERS: readonly StatusFilter[] = [
  "OUTSTANDING",
  "ISSUED",
  "PARTIALLY_PAID",
  "PAID",
  "CANCELLED",
  "ALL",
];

/** Owing is the screen's opinion, so it is what absence means. */
const statusFrom = (raw: string | null): StatusFilter =>
  STATUS_FILTERS.includes(raw as StatusFilter) ? (raw as StatusFilter) : "OUTSTANDING";

const dateFrom = (raw: string | null): string => raw ?? "";

const STATUS_FILTER_LABEL: Record<StatusFilter, string> = {
  OUTSTANDING: "Owing",
  ISSUED: "Unpaid",
  PARTIALLY_PAID: "Part paid",
  PAID: "Paid",
  CANCELLED: "Cancelled",
  ALL: "All",
};

/**
 * The billing ledger.
 *
 * Opens on what is still owed rather than on everything, because "who has
 * not paid" is the question this screen exists to answer — a settled invoice
 * is a record, not work. The date filters start empty for the same reason:
 * an unpaid invoice from last month is exactly the one that must not be
 * hidden by a default of today (docs/DESIGN.md §39, §79).
 *
 * **That empty default is deliberate and is the opposite of the one visits
 * and orders use.** Those screens ask "what is happening now"; this one asks
 * "what has not been settled", and age is the whole point of the question.
 *
 * ## Money is only ever displayed here
 *
 * Every figure is a decimal string the server derived in NUMERIC — `total`
 * and `balance_amount` are generated columns, `paid_amount` is a SQL sum —
 * and `formatMoney` hands the string straight to `Intl`. Nothing on this
 * screen adds, subtracts, parses or rounds one (docs/DATABASE.md §2,
 * docs/DESIGN.md §68).
 *
 * There is no aggregate strip of totals at the head. Summing a page of
 * balances in the browser would produce a figure describing one page rather
 * than the ledger, and the API has no endpoint for the real one
 * (docs/UI_IMPLEMENTATION_PLAN.md §F.9).
 */
export default function BillingPage() {
  const { can } = useAuth();
  const { branchId } = useBranch();

  // Page, search and every filter live on the URL, so the ledger is a place
  // you can link to and come back to (PRA-015). `?status=PAID` was silently
  // ignored before this.
  const [{ status, from, to }, setFilters] = useUrlFilters({
    status: statusFrom,
    from: dateFrom,
    to: dateFrom,
  });

  const list = usePaginatedList<Invoice>(
    "invoices",
    {
      status,
      branchId: branchFilter(branchId),
      from: from === "" ? undefined : from,
      to: to === "" ? undefined : to,
    },
    { urlState: true },
  );

  if (!can("billing:read")) {
    return (
      <Alert tone="info" title="No access to billing">
        You do not have permission to view billing. An administrator can grant it.
      </Alert>
    );
  }

  const columns: Column<Invoice>[] = [
    {
      key: "invoiceNumber",
      header: "Invoice",
      width: "170px",
      render: (row) => (
        <Link
          href={`/billing/${row.id}`}
          className="font-mono text-small text-primary hover:underline"
        >
          {row.invoiceNumber}
        </Link>
      ),
    },
    {
      key: "patient",
      header: "Patient",
      render: (row) =>
        row.order?.patient ? (
          <Link href={`/patients/${row.order.patient.id}`} className="text-ink hover:underline">
            {patientName(row.order.patient)}
            <span className="ml-sm font-mono text-caption text-ink-muted">
              {row.order.patient.patientCode}
            </span>
          </Link>
        ) : (
          <span className="text-ink-muted">—</span>
        ),
    },
    {
      key: "order",
      header: "Order",
      width: "160px",
      render: (row) =>
        row.order ? (
          <Link
            href={`/orders/${row.order.id}`}
            className="font-mono text-caption text-ink-secondary hover:text-ink hover:underline"
          >
            {row.order.orderNumber}
          </Link>
        ) : (
          <span className="text-ink-muted">—</span>
        ),
    },
    {
      key: "createdAt",
      header: "Raised",
      width: "185px",
      render: (row) => (
        <span className="text-small text-ink-secondary" data-numeric>
          {formatDateTime(row.createdAt)}
        </span>
      ),
    },
    {
      key: "total",
      header: "Total",
      numeric: true,
      width: "130px",
      render: (row) => <span className="text-ink-secondary">{formatMoney(row.total)}</span>,
    },
    {
      key: "balanceAmount",
      header: "Balance",
      numeric: true,
      width: "130px",
      /**
       * The column the screen is for: emphasised, and muted once it is
       * zero so a page of settled invoices does not shout at the reader.
       *
       * Compared as a **string** against the server's own representation.
       * Parsing it to a number to test `> 0` would be the one thing this
       * screen must never do, and it is not needed: the server renders a
       * settled balance as exactly "0.00".
       */
      render: (row) => (
        <span
          className={row.balanceAmount === "0.00" ? "text-ink-muted" : "font-semibold text-ink"}
        >
          {formatMoney(row.balanceAmount)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      width: "140px",
      render: (row) => (
        <StatusBadge tone={INVOICE_TONE[row.status]} size="sm">
          {INVOICE_LABEL[row.status]}
        </StatusBadge>
      ),
    },
  ];

  const dated = from !== "" || to !== "";

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Billing"
        description="Invoices and outstanding balances at the branches you work in."
        action={
          can("order:read") ? (
            <Link href="/orders">
              <Button
                type="button"
                variant="primary"
                icon={<Search aria-hidden="true" className="size-4" />}
              >
                Find an order to bill
              </Button>
            </Link>
          ) : undefined
        }
      />

      <FilterBar
        search={
          <SearchInput
            label="Search invoices"
            placeholder="Invoice or order number, patient name or ID…"
            value={list.search}
            onChange={(event) => list.setSearch(event.target.value)}
            onClear={() => list.setSearch("")}
          />
        }
        chips={
          <>
            {status === "OUTSTANDING" ? null : (
              <FilterChip
                label="Status"
                value={STATUS_FILTER_LABEL[status]}
                onRemove={() => setFilters({ status: "OUTSTANDING" })}
              />
            )}
            {/* Unlike visits and orders, the default here is **no** date
                bound, so a chip appears only when one has been added. */}
            {dated ? (
              <FilterChip
                label="Raised"
                value={`${from || "…"} – ${to || "…"}`}
                onRemove={() => setFilters({ from: "", to: "" })}
              />
            ) : null}
          </>
        }
      >
        <FilterField label="Status">
          <Select
            aria-label="Status"
            value={status}
            onChange={(event) => setFilters({ status: event.target.value as StatusFilter })}
            className={FILTER_CONTROL}
          >
            <option value="OUTSTANDING">Owing</option>
            <option value="ISSUED">Unpaid</option>
            <option value="PARTIALLY_PAID">Part paid</option>
            <option value="PAID">Paid</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="ALL">All</option>
          </Select>
        </FilterField>

        <DateRange
          label="Raised"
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
        rowHref={(row) => `/billing/${row.id}`}
        caption="Invoices at the branches you work in"
        loading={list.loading}
        loadingLabel="Loading invoices"
        emptyState={
          <EmptyState
            title={
              status === "OUTSTANDING"
                ? "Nothing is outstanding."
                : "No invoices match these filters."
            }
            description={
              status === "OUTSTANDING"
                ? "Every invoice at these branches is settled."
                : "An invoice is raised from an order."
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
  );
}
