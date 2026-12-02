"use client";

import Link from "next/link";
import { FileClock } from "lucide-react";
import type { ReactNode } from "react";

import { branchFilter, useBranch } from "@/lib/branch-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { formatDateTime } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { FilterBar } from "@/components/ui/filter-bar";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { patientName } from "@/features/patients/types";
import { PRIORITY_LABEL } from "@/features/orders/types";
import type { OrderSummary } from "@/features/orders/types";
import { OrderReportButton } from "@/features/reports/order-report-button";

/**
 * Awaiting generation — docs/UI_IMPLEMENTATION_PLAN.md §S.3 S-7, §S.9 D-2,
 * Phase UI-15.
 *
 * A verifier who has just signed the last result on an order had nowhere
 * that said a report was now due: `/reports` lists reports that already
 * exist, and generation was reachable only from the order screen. This is
 * the list that was missing.
 *
 * ## It is named for what it queries, because it cannot be named for what
 * it means
 *
 * No endpoint answers "completed orders without a report". `ReportQueryDto`
 * has no "none yet" status and `OrderQueryDto` has no `hasReport`, so this
 * asks `GET /orders?status=COMPLETED` — **every** finished order, including
 * ones already reported. A real queue is a server change (D-2, registered
 * as B-19) and is not built here.
 *
 * Three things follow, and R-7 asks for all three:
 *
 * - The view is called *Awaiting generation*, not "ready to report".
 * - Every row states whether a report exists, from its own
 *   `GET /orders/:id/report` — which is also the control that generates one,
 *   so this screen closes S-7 rather than only reporting it.
 * - The copy says what the list is, above the table, every time.
 *
 * ## One request per row, on purpose
 *
 * `GET /orders` cannot say whether an order has a report, so a page of 25
 * is 25 small follow-up requests — the cost R-7 accepted. `OrderReportButton`
 * is reused rather than reimplemented, so the three states it already knows
 * (none, generated, released) read the same here as on the order screen, and
 * a cell is briefly empty while its own request is in flight for exactly the
 * same reason it is there.
 */
export function AwaitingGeneration({ chips }: { chips?: ReactNode }) {
  const { branchId } = useBranch();

  const list = usePaginatedList<OrderSummary>("orders", {
    status: "COMPLETED",
    branchId: branchFilter(branchId),
  });

  const columns: readonly Column<OrderSummary>[] = [
    {
      key: "order",
      header: "Order",
      width: "180px",
      render: (row) => (
        <span className="flex flex-col">
          <Link
            href={`/orders/${row.id}`}
            className="font-mono text-small text-primary hover:underline"
          >
            {row.orderNumber}
          </Link>
          {row.priority === "ROUTINE" ? null : (
            <span className="text-caption font-semibold text-warning">
              {PRIORITY_LABEL[row.priority]}
            </span>
          )}
        </span>
      ),
    },
    {
      key: "patient",
      header: "Patient",
      render: (row) => (
        <span className="flex flex-col">
          {row.patient ? (
            <Link href={`/patients/${row.patient.id}`} className="text-ink hover:underline">
              {patientName(row.patient)}
            </Link>
          ) : (
            <span className="text-ink-muted">—</span>
          )}
          <span className="font-mono text-caption text-ink-muted">
            {row.patient?.patientCode ?? ""}
          </span>
        </span>
      ),
    },
    {
      key: "placed",
      header: "Order placed",
      width: "185px",
      render: (row) => (
        <span className="text-small text-ink-secondary" data-numeric>
          {formatDateTime(row.createdAt)}
        </span>
      ),
    },
    {
      key: "report",
      header: "Report",
      width: "260px",
      render: (row) => (
        <span className="flex justify-end">
          <OrderReportButton orderId={row.id} />
        </span>
      ),
    },
  ];

  return (
    <>
      {/* Said above the table rather than in a tooltip: a verifier working
          down this list has to know it is not a queue of outstanding
          reports. */}
      <Alert tone="info" title="Every completed order, not only the unreported ones">
        No endpoint can list completed orders that have no report yet, so this is all of them. Each
        row says whether its report exists.
      </Alert>

      {/* One filter bar, so the chip saying which view is open sits where
          every other active filter on this screen does. */}
      <FilterBar
        chips={chips}
        search={
          <SearchInput
            label="Search completed orders"
            placeholder="Order number or patient…"
            value={list.search}
            onChange={(event) => list.setSearch(event.target.value)}
            onClear={() => list.setSearch("")}
          />
        }
      />

      {list.error ? <Alert tone="error">{list.error}</Alert> : null}

      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(row) => row.id}
        caption="Completed orders, with the state of each one's report"
        loading={list.loading}
        loadingLabel="Loading completed orders"
        emptyState={
          <EmptyState
            icon={<FileClock aria-hidden="true" className="size-5" />}
            title="No completed orders."
            description="An order completes when the last of its tests has been verified."
          />
        }
      />

      <Pagination
        page={list.meta.page ?? 1}
        pageSize={list.meta.pageSize ?? 25}
        total={list.meta.total ?? 0}
        onPageChange={list.setPage}
      />
    </>
  );
}
