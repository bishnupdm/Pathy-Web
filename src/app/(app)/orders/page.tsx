"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ClipboardList, Eye, FilePlus, Flag, Receipt, RefreshCw, Stethoscope } from "lucide-react";

import { ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { useListSummary } from "@/lib/use-list-summary";
import { useMediaQuery } from "@/lib/use-media-query";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useToast } from "@/lib/use-toast";
import { useUrlFilters } from "@/lib/use-url-filter";
import { formatDateTime, formatShortDateTime, todayIso } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { mediaQuery } from "@/styles/breakpoints";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { FilterCard, FilterSearch, FilterSelect } from "@/components/ui/filter-card";
import { FilterDateRange, daysAgo } from "@/components/ui/filter-date-range";
import { IconButton } from "@/components/ui/icon-button";
import { IconAction, IconLink, ROW_ACTION } from "@/components/ui/icon-link";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { TableSkeleton } from "@/components/ui/skeleton";
import { SortSelect } from "@/components/ui/sort-select";
import { Tabs } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/status-badge";
import { raiseInvoice } from "@/features/billing/raise-invoice";
import { useCatalogueOptions } from "@/features/master-data/use-catalogue-options";
import { PRIORITY_EDGE, PriorityBadge } from "@/features/orders/priority";
import { ORDER_LABEL, ORDER_PRIORITIES, ORDER_TONE, PRIORITY_LABEL } from "@/features/orders/types";
import type { CaseRow, CaseSummary, OrderPriority, OrderStatus } from "@/features/orders/types";
import { PatientLink } from "@/features/patients/patient-link";
import { ageSex, patientName } from "@/features/patients/types";
import { TestsCell } from "@/features/report-register/cells";

type StatusFilter = OrderStatus | "ALL";
type BillFilter = "" | "NONE" | "DUE";
type Sort = "NEWEST" | "OLDEST" | "URGENT";

const STATUSES: readonly OrderStatus[] = ["CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED"];

/** One of these, or the first of them for anything else a URL might say. */
const oneOf =
  <T extends string>(...allowed: readonly [T, ...T[]]) =>
  (raw: string | null): T =>
    allowed.find((value) => value === raw) ?? allowed[0];

const statusFrom = oneOf<StatusFilter>("ALL", ...STATUSES);
const priorityFrom = oneOf<OrderPriority | "">("", ...ORDER_PRIORITIES);
const billFrom = oneOf<BillFilter>("", "NONE", "DUE");
const sortFrom = oneOf<Sort>("NEWEST", "OLDEST", "URGENT");

/** The bills list's window, so the two agree about what is recent. */
const DEFAULT_FROM = (): string => daysAgo(6);
const DEFAULT_TO = (): string => todayIso();

/**
 * The cases list — docs/UI_IMPLEMENTATION_PLAN.md §AV.
 *
 * Every case, cancelled ones included, with how far its tests have got and
 * whether it is billed. The reporting register is one day's work on its way
 * to a report; this is where a case is looked up.
 */
export default function CasesPage() {
  const { can } = useAuth();
  const { branchId } = useBranch();
  const doctors = useCatalogueOptions("doctors");
  const phone = useMediaQuery(mediaQuery.mobile);
  // Beside the rail, a small laptop has room for the actions or the referrer.
  const narrow = useMediaQuery("(max-width: 1279px)");
  const readsBills = can("billing:read");

  const [{ status, priority, doctorId, bill, sort, from, to }, setFilters] = useUrlFilters({
    status: statusFrom,
    priority: priorityFrom,
    doctorId: (raw: string | null) => raw ?? "",
    bill: billFrom,
    sort: sortFrom,
    from: (raw: string | null) => raw ?? DEFAULT_FROM(),
    to: (raw: string | null) => raw ?? DEFAULT_TO(),
  });

  /** What narrows the list *and* its counts. The status narrows only the list. */
  const narrowing = {
    priority: priority || undefined,
    doctorId: doctorId || undefined,
    // The server refuses this one without the grant.
    bill: readsBills ? bill || undefined : undefined,
    branchId: branchFilter(branchId),
    from: from || undefined,
    to: to || undefined,
  };

  const list = usePaginatedList<CaseRow>(
    "orders",
    { ...narrowing, status, sort },
    { urlState: true },
  );

  // The search the list has committed, not the one being typed: the counts
  // have to describe the rows beneath them.
  const search = useSearchParams().get("search") ?? undefined;
  const [changes, setChanges] = useState(0);
  const summary = useListSummary<CaseSummary>(
    "/api/v1/orders/summary",
    { ...narrowing, search },
    changes,
  );

  /** Counted, so that Clear also closes the custom dates. */
  const [clears, setClears] = useState(0);

  if (!can("order:read")) {
    return (
      <Alert tone="info" title="No access to cases">
        You do not have permission to view cases. An administrator can grant it.
      </Alert>
    );
  }

  function refresh(): void {
    list.reload();
    setChanges((count) => count + 1);
  }

  function clearFilters(): void {
    setClears((count) => count + 1);
    list.setSearch("");
    setFilters({
      from: DEFAULT_FROM(),
      to: DEFAULT_TO(),
      priority: "",
      doctorId: "",
      bill: "",
      status: "ALL",
    });
  }

  const dated = from !== DEFAULT_FROM() || to !== DEFAULT_TO();
  const narrowed = dated || priority !== "" || doctorId !== "" || bill !== "";

  const columns: readonly Column<CaseRow>[] = [
    { key: "reg", header: "Reg. no.", render: (row) => <RegCell row={row} /> },
    { key: "date", header: "Date", render: (row) => <DateCell row={row} stacked={narrow} /> },
    {
      key: "patient",
      header: "Patient",
      render: (row) =>
        row.patient ? (
          <PatientLink patient={row.patient} />
        ) : (
          <span className="text-ink-muted">—</span>
        ),
    },
    ...(narrow
      ? []
      : [
          {
            key: "doctor",
            header: "Referred by",
            render: (row: CaseRow) => (
              <span className="text-small text-ink-secondary">
                {row.visit?.doctor?.name ?? "Self"}
              </span>
            ),
          },
        ]),
    {
      key: "tests",
      header: "Tests",
      render: (row) => <TestsCell row={testsOf(row)} />,
    },
    {
      key: "bill",
      header: readsBills ? "Bill" : "Total",
      numeric: true,
      render: (row) => <BillCell row={row} />,
    },
    { key: "status", header: "Status", render: (row) => <CaseStatus status={row.status} /> },
    {
      key: "actions",
      header: "Actions",
      render: (row) => <RowActions row={row} compact={narrow} />,
    },
  ];

  const emptyState =
    narrowed || search ? (
      <EmptyState
        icon={<ClipboardList aria-hidden="true" className="size-5" />}
        title="No cases match these filters."
        action={
          <Button type="button" size="sm" onClick={clearFilters}>
            Clear filters
          </Button>
        }
      />
    ) : status !== "ALL" ? (
      <EmptyState
        icon={<ClipboardList aria-hidden="true" className="size-5" />}
        title={`No “${ORDER_LABEL[status]}” cases in the last 7 days.`}
        action={
          <Button type="button" size="sm" onClick={() => setFilters({ status: "ALL" })}>
            Show every status
          </Button>
        }
      />
    ) : (
      <EmptyState
        icon={<ClipboardList aria-hidden="true" className="size-5" />}
        title="No cases in the last 7 days."
        description="A case is made when tests are ordered for a patient."
        action={
          <Button type="button" size="sm" onClick={() => setFilters({ from: "", to: "" })}>
            Show cases from any date
          </Button>
        }
      />
    );

  return (
    <div className="flex flex-col gap-lg">
      <PageHeader
        title="Cases"
        description="Every case, how far its tests have got, and whether it is billed."
      />

      <FilterCard onClear={narrowed ? clearFilters : undefined}>
        <FilterSearch
          label="Search cases"
          placeholder="Reg. no., name or phone"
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
          onChange={setFilters}
        />

        <FilterSelect
          label="Priority"
          icon={<Flag className="size-3.5" />}
          active={priority !== ""}
          value={priority}
          onChange={(event) => setFilters({ priority: priorityFrom(event.target.value) })}
        >
          <option value="">Any</option>
          <option value="STAT">{PRIORITY_LABEL.STAT}</option>
          <option value="URGENT">{PRIORITY_LABEL.URGENT}</option>
          <option value="ROUTINE">{PRIORITY_LABEL.ROUTINE}</option>
        </FilterSelect>

        {readsBills ? (
          <FilterSelect
            label="Bill"
            icon={<Receipt className="size-3.5" />}
            active={bill !== ""}
            value={bill}
            onChange={(event) => setFilters({ bill: billFrom(event.target.value) })}
          >
            <option value="">Any</option>
            <option value="NONE">Not billed</option>
            <option value="DUE">Has due</option>
          </FilterSelect>
        ) : null}

        <FilterSelect
          label="Referred by"
          icon={<Stethoscope className="size-3.5" />}
          active={doctorId !== ""}
          value={doctorId}
          onChange={(event) => setFilters({ doctorId: event.target.value })}
        >
          <option value="">Anyone</option>
          {doctors.map((doctor) => (
            <option key={doctor.value} value={doctor.value}>
              {doctor.label}
            </option>
          ))}
        </FilterSelect>
      </FilterCard>

      <div className="flex flex-wrap items-center gap-md">
        <Tabs<StatusFilter>
          label="Case status"
          className="min-w-0 flex-1 max-tablet:basis-full"
          value={status}
          onChange={(next) => setFilters({ status: next })}
          tabs={[
            { value: "ALL", label: "All", count: summary?.total },
            ...STATUSES.map((value) => ({
              value,
              label: ORDER_LABEL[value],
              count: summary?.counts[value],
            })),
          ]}
        />
        <SortSelect
          value={sort}
          onChange={(event) => setFilters({ sort: sortFrom(event.target.value) })}
        >
          <option value="NEWEST">Newest first</option>
          <option value="OLDEST">Oldest first</option>
          <option value="URGENT">Urgent first</option>
        </SortSelect>
        <IconButton
          label="Refresh the cases"
          icon={<RefreshCw aria-hidden="true" className="size-4" />}
          onClick={refresh}
        />
      </div>

      {list.error ? (
        // In place of the list, never above it: an empty table under an error
        // reads as a week with no cases.
        <Alert
          tone="error"
          title="Could not load the cases"
          action={
            <Button type="button" size="sm" onClick={refresh}>
              Try again
            </Button>
          }
        >
          {list.error}
        </Alert>
      ) : (
        <>
          {phone ? (
            list.loading ? (
              <TableSkeleton columns={2} label="Loading cases" />
            ) : list.rows.length === 0 ? (
              <div className="rounded-xl border border-border bg-surface px-lg py-huge">
                {emptyState}
              </div>
            ) : (
              <ul aria-label="Cases" className="flex flex-col gap-md">
                {list.rows.map((row) => (
                  <CaseCard key={row.id} row={row} />
                ))}
              </ul>
            )
          ) : (
            <DataTable
              columns={columns}
              rows={list.rows}
              rowKey={(row) => row.id}
              rowHref={(row) => `/orders/${row.id}`}
              rowClassName={(row) => PRIORITY_EDGE[row.priority]}
              density="compact"
              caption="Cases at the branches you work in"
              loading={list.loading}
              loadingLabel="Loading cases"
              emptyState={emptyState}
            />
          )}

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

/** A cancelled case is waiting for no results, so it shows no progress. */
const testsOf = (row: CaseRow) => ({
  items: row.tests,
  lines: row.status === "CANCELLED" ? { total: 0, reported: 0 } : row.lines,
});

function RegCell({ row }: { row: CaseRow }) {
  return (
    <span className="flex flex-col items-start gap-xs">
      <Link
        href={`/orders/${row.id}`}
        className="font-mono text-small text-primary hover:underline"
      >
        {row.orderNumber}
      </Link>
      <PriorityBadge priority={row.priority} />
    </span>
  );
}

/** `stacked` puts the time under the day, where a row is short of width. */
function DateCell({ row, stacked = false }: { row: CaseRow; stacked?: boolean }) {
  const [day, time] = formatShortDateTime(row.createdAt).split(", ");
  return (
    <span
      className="text-small whitespace-nowrap text-ink-secondary"
      title={formatDateTime(row.createdAt)}
      data-numeric
    >
      {stacked ? (
        <>
          <span className="block">{day}</span>
          <span className="block text-caption text-ink-muted">{time}</span>
        </>
      ) : (
        formatShortDateTime(row.createdAt)
      )}
    </span>
  );
}

function CaseStatus({ status }: { status: OrderStatus }) {
  return (
    <StatusBadge tone={ORDER_TONE[status]} size="sm">
      {ORDER_LABEL[status]}
    </StatusBadge>
  );
}

/** What the case costs, and where its bill stands. */
function BillCell({ row }: { row: CaseRow }) {
  return (
    <span className="flex flex-col whitespace-nowrap">
      <span className="text-small text-ink">{formatMoney(row.netAmount)}</span>
      <BillState row={row} />
    </span>
  );
}

function BillState({ row }: { row: CaseRow }) {
  if (row.bill === undefined) return null;
  if (row.bill === null) {
    return row.status === "CANCELLED" ? null : (
      <span className="text-caption text-ink-muted">Not billed</span>
    );
  }
  return row.bill.status === "PAID" ? (
    <span className="text-caption text-success">Paid</span>
  ) : (
    <span className="text-caption font-medium text-amount-due">
      {formatMoney(row.bill.balanceAmount)} due
    </span>
  );
}

/** The case, and its bill: made here when there is none, opened when there is. */
function RowActions({ row, compact = false }: { row: CaseRow; compact?: boolean }) {
  const { can } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function createBill(): Promise<void> {
    setBusy(true);
    try {
      const raised = await raiseInvoice(row.id);
      toast.success("Bill created", raised.invoiceNumber);
      router.push(`/billing/${raised.id}`);
    } catch (caught) {
      toast.error(
        "Could not create the bill",
        caught instanceof ApiError ? caught.message : "Try again.",
      );
      setBusy(false);
    }
  }

  return (
    <span className="flex items-center gap-xs">
      <IconLink
        href={`/orders/${row.id}`}
        label="Open case"
        icon={<Eye aria-hidden="true" className="size-4" />}
      />
      {row.bill ? (
        <IconLink
          href={`/billing/${row.bill.id}`}
          label="View bill"
          icon={<Receipt aria-hidden="true" className="size-4" />}
        />
      ) : row.bill === null && row.status !== "CANCELLED" && can("billing:create") ? (
        compact ? (
          <IconAction
            tone="primary"
            label="Create bill"
            icon={<FilePlus aria-hidden="true" className="size-4" />}
            disabled={busy}
            onClick={() => void createBill()}
          />
        ) : (
          <button
            type="button"
            disabled={busy}
            aria-busy={busy}
            onClick={() => void createBill()}
            className={ROW_ACTION}
          >
            {busy ? "Creating…" : "Create bill"}
          </button>
        )
      ) : null}
    </span>
  );
}

/** One case on a phone, where a table hides its last columns. */
function CaseCard({ row }: { row: CaseRow }) {
  return (
    <li className="flex flex-col gap-md rounded-xl border border-border bg-surface p-lg">
      <div className="flex items-start justify-between gap-md">
        <RegCell row={row} />
        <CaseStatus status={row.status} />
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-md gap-y-xs">
        {row.patient ? (
          <span>
            <Link href={`/patients/${row.patient.id}`} className="font-semibold text-ink">
              {patientName(row.patient)}
            </Link>
            <span className="ml-sm text-small text-ink-muted" data-numeric>
              {ageSex(row.patient)}
            </span>
          </span>
        ) : null}
        <DateCell row={row} />
      </div>
      <TestsCell row={testsOf(row)} />
      <div className="flex flex-wrap items-center justify-between gap-md border-t border-border pt-md">
        <BillCell row={row} />
        <RowActions row={row} />
      </div>
    </li>
  );
}
