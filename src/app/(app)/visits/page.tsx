"use client";

import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useUrlFilters } from "@/lib/use-url-filter";
import { useToast } from "@/lib/use-toast";
import { formatDateTime, todayIso } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { DateRange } from "@/components/ui/date-range";
import { FilterBar, FilterChip } from "@/components/ui/filter-bar";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { StatusBadge } from "@/components/status-badge";
import { VISIT_LABEL, VISIT_TONE, patientName } from "@/features/patients/types";
import type { Visit, VisitStatus } from "@/features/patients/types";

type StatusFilter = VisitStatus | "ALL";

const VISIT_FILTERS: readonly StatusFilter[] = ["OPEN", "COMPLETED", "CANCELLED", "ALL"];

/** Open visits are the screen's question, so that is what absence means. */
const statusFrom = (raw: string | null): StatusFilter =>
  VISIT_FILTERS.includes(raw as StatusFilter) ? (raw as StatusFilter) : "OPEN";

/**
 * Today, unless the URL says otherwise.
 *
 * The default is dynamic on purpose, and unchanged: absence has always
 * meant "today", so a bare `/visits` is today's list whenever it is opened.
 * A chosen date is written out and is then stable in a shared link.
 */
const dateFrom = (raw: string | null): string => raw ?? todayIso();

/**
 * The visit list — the branch's working day.
 *
 * Opens on today's open visits, because that is what the question "what is
 * happening right now" means at a reception desk (docs/DESIGN.md §79). The
 * date and status are filters rather than fixed, so looking further back is
 * one change away.
 *
 * ## Five controls became a filter bar
 *
 * This was the densest filter row in the product — a search box, four
 * controls and a clear button wrapping across the page with no structure.
 * Status is now a segmented control, because three of its four values are
 * what anybody actually picks; the date pair is one `DateRange`; and the
 * branch comes from the shell rather than from a fifth select declared here
 * (docs/UI_IMPLEMENTATION_PLAN.md §F.5).
 *
 * The branch is a convenience, not a control: the server confines the
 * result to this membership's grant regardless of what is sent
 * (docs/MULTI_TENANCY.md §11).
 */
export default function VisitsPage() {
  const { can } = useAuth();
  const { branchId } = useBranch();
  const toast = useToast();

  const [{ status, from, to }, setFilters] = useUrlFilters({
    status: statusFrom,
    from: dateFrom,
    to: dateFrom,
  });

  /** The visit a cancellation is being confirmed for. Terminal, so it asks. */
  const [cancelling, setCancelling] = useState<Visit | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const list = usePaginatedList<Visit>(
    "visits",
    {
      status,
      branchId: branchFilter(branchId),
      from: from === "" ? undefined : from,
      to: to === "" ? undefined : to,
    },
    { urlState: true },
  );

  const canUpdate = can("visit:update");
  const canOrder = can("order:create");

  if (!can("visit:read")) {
    return (
      <Alert tone="info" title="No access to visits">
        You do not have permission to view visits. An administrator can grant it.
      </Alert>
    );
  }

  /**
   * Move a visit's status.
   *
   * Refetches either way: on failure this shows the state the server
   * actually holds rather than leaving an optimistic row on screen
   * (docs/UI_UX.md §2).
   */
  async function setVisitStatus(visit: Visit, next: VisitStatus, successMessage: string) {
    setBusy(true);
    setActionError(null);

    try {
      await apiData(`/api/v1/visits/${visit.id}/status`, {
        method: "PUT",
        body: { status: next },
      });
      toast.success(successMessage, visit.visitNumber);
      setCancelling(null);
    } catch (caught) {
      const message =
        caught instanceof ApiError ? caught.message : "Could not change the visit status.";
      if (cancelling) setActionError(message);
      else toast.error("Could not change the visit status", message);
    } finally {
      setBusy(false);
      list.reload();
    }
  }

  const columns: Column<Visit>[] = [
    {
      key: "visitNumber",
      header: "Visit",
      width: "150px",
      render: (row) => <span className="font-mono text-small text-ink">{row.visitNumber}</span>,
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
      key: "visitDate",
      header: "Date",
      width: "190px",
      render: (row) => (
        <span className="text-small text-ink-secondary" data-numeric>
          {formatDateTime(row.visitDate)}
        </span>
      ),
    },
    {
      key: "branch",
      header: "Branch",
      width: "150px",
      render: (row) => (
        <span className="text-small text-ink-secondary">{row.branch?.name ?? "—"}</span>
      ),
    },
    {
      key: "doctor",
      header: "Referred by",
      render: (row) => (
        <span className="text-small text-ink-secondary">{row.doctor?.name ?? "Walk-in"}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      width: "140px",
      render: (row) => (
        <StatusBadge tone={VISIT_TONE[row.status]} size="sm">
          {VISIT_LABEL[row.status]}
        </StatusBadge>
      ),
    },
    ...(canUpdate
      ? [
          {
            key: "actions",
            header: "Actions",
            width: "270px",
            render: (row: Visit) => (
              <div className="flex gap-xs">
                {row.status === "OPEN" ? (
                  <>
                    {canOrder ? (
                      <Link
                        href={`/visits/${row.id}/order`}
                        className="rounded-sm px-sm py-xs text-small text-primary transition-colors duration-fast hover:bg-primary-soft"
                      >
                        Order tests
                      </Link>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => void setVisitStatus(row, "COMPLETED", "Visit completed")}
                    >
                      Complete
                    </Button>
                    {/* Cancellation is terminal, so it confirms — unlike
                        Complete, which Reopen undoes (docs/UI_UX.md §7.3). */}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setActionError(null);
                        setCancelling(row);
                      }}
                    >
                      Cancel
                    </Button>
                  </>
                ) : row.status === "COMPLETED" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void setVisitStatus(row, "OPEN", "Visit reopened")}
                  >
                    Reopen
                  </Button>
                ) : (
                  // Cancellation is terminal — there is nothing to offer.
                  <span className="px-sm text-small text-ink-muted">—</span>
                )}
              </div>
            ),
          },
        ]
      : []),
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
        title="Visits"
        description="Patient attendances at the branches you work in."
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
            label="Search visits"
            placeholder="Visit number, patient name or ID…"
            value={list.search}
            onChange={(event) => list.setSearch(event.target.value)}
            onClear={() => list.setSearch("")}
          />
        }
        chips={
          <>
            {status !== "OPEN" ? (
              <FilterChip
                label="Status"
                value={status === "ALL" ? "All" : VISIT_LABEL[status]}
                onRemove={() => setFilters({ status: "OPEN" })}
              />
            ) : null}
            {/* A chip means "not the default". The default is today, so an
                unbounded range is as much a narrowing-away from it as a
                custom one — both hide the question this screen opens on. */}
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
        <SegmentedControl
          label="Status"
          value={status}
          onChange={(next) => setFilters({ status: next })}
          segments={[
            { value: "OPEN", label: "Open" },
            { value: "COMPLETED", label: "Completed" },
            { value: "CANCELLED", label: "Cancelled" },
            { value: "ALL", label: "All" },
          ]}
        />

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
        caption="Visits at the branches you work in"
        loading={list.loading}
        loadingLabel="Loading visits"
        emptyState={
          <EmptyState
            title="No visits match these filters."
            description="Visits appear here once a patient is checked in."
          />
        }
      />

      <Pagination
        page={list.meta.page ?? 1}
        pageSize={list.meta.pageSize ?? 25}
        total={list.meta.total ?? 0}
        onPageChange={list.setPage}
      />

      <ConfirmDialog
        open={cancelling !== null}
        title="Cancel this visit?"
        consequence={
          <>
            Cancelling is final — a cancelled visit cannot be reopened, and no further orders can be
            placed against it. Any orders already placed are unaffected.
          </>
        }
        confirmLabel="Cancel visit"
        cancelLabel="Keep it open"
        tone="destructive"
        busy={busy}
        busyLabel="Cancelling…"
        error={actionError}
        onClose={() => {
          setCancelling(null);
          setActionError(null);
        }}
        onConfirm={() => {
          if (cancelling) void setVisitStatus(cancelling, "CANCELLED", "Visit cancelled");
        }}
      >
        {cancelling ? (
          <p className="text-small text-ink-secondary">
            <span className="font-mono">{cancelling.visitNumber}</span>
            {cancelling.patient ? ` · ${patientName(cancelling.patient)}` : ""}
          </p>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
