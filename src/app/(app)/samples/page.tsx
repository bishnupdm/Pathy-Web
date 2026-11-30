"use client";

import { useState } from "react";
import Link from "next/link";
import { Printer } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";

import { useAuth } from "@/lib/auth-context";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { formatDateTime, todayIso } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { DateRange } from "@/components/ui/date-range";
import { FILTER_CONTROL, FilterBar, FilterChip, FilterField } from "@/components/ui/filter-bar";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SelectionToolbar } from "@/components/ui/selection-toolbar";
import { StatusBadge } from "@/components/status-badge";
import { patientName } from "@/features/patients/types";
import { SAMPLE_LABEL, SAMPLE_STATUSES, SAMPLE_TONE } from "@/features/samples/types";
import type { Sample, SampleStatus } from "@/features/samples/types";

type StatusFilter = SampleStatus | "OUTSTANDING" | "ALL";

const STATUS_FILTER_LABEL: Record<StatusFilter, string> = {
  OUTSTANDING: "Outstanding",
  PENDING: "Awaiting collection",
  COLLECTED: "Collected",
  RECEIVED: "Received",
  REJECTED: "Rejected",
  ALL: "All",
};

/**
 * The status a link asked for, when it asked for a valid one.
 *
 * The dashboard's "awaiting results" tile sends a technician here already
 * filtered to received specimens; landing them on the collection worklist
 * instead would show a different set from the figure they clicked.
 *
 * Unrecognised values fall back rather than being passed to the API: a
 * query string is user input like any other.
 */
function statusFrom(requested: string | null): StatusFilter {
  if (requested === "ALL" || requested === "OUTSTANDING") return requested;
  if (SAMPLE_STATUSES.includes(requested as SampleStatus)) return requested as SampleStatus;
  return "OUTSTANDING";
}

/**
 * The collection worklist — docs/PHASES.md §16, docs/DESIGN.md §14.
 *
 * Opens on what is outstanding today, because "what still needs drawing" is
 * the question a collection room asks all day. Received and rejected samples
 * are a deliberate second click: they are history, and history on the
 * default screen is what makes the live work hard to see.
 *
 * ## The search box is also the scanner
 *
 * A handheld barcode scanner is a keyboard: it types the code and presses
 * Enter. So submitting the search jumps straight to a sample when exactly
 * one matches, which turns "scan the tube, see the tube" into one gesture
 * with no hardware integration at all.
 *
 * ## Selection exists to print labels
 *
 * The other half of that loop is putting the code on the tube in the first
 * place (docs/PHASES.md Phase 10.1). A collection room labels a tray at a
 * time, not a tube at a time, so the rows are selectable and the selection
 * prints as one sheet.
 *
 * Selection deliberately **survives paging and filtering**: a tray is
 * assembled from more than one screenful, and a selection cleared by the
 * next page turn could not assemble one. The cost is that a selected row
 * can be out of sight, which is why the count is always visible while
 * anything is selected and carries its own Clear.
 */
export default function SamplesPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { can } = useAuth();
  const { branchId } = useBranch();

  /** Sample ids to print labels for. Ids, not rows: a row is a page away. */
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  const [status, setStatus] = useState<StatusFilter>(() => statusFrom(searchParams.get("status")));
  /**
   * The date range opens on today, except when a link asked for a status.
   *
   * The dashboard's counts are not date-bounded, so a tile reading "6
   * awaiting results" that landed on a list showing two — because four of
   * those specimens were drawn yesterday — would be read as a bug in the
   * figure rather than a filter on the screen.
   */
  const dated = searchParams.get("status") === null;
  const [from, setFrom] = useState(dated ? todayIso() : "");
  const [to, setTo] = useState(dated ? todayIso() : "");

  // `OUTSTANDING` is a filter the API understands, exactly as the billing
  // ledger's is. Narrowing a page client-side instead would leave the row
  // count describing a different set from the rows.
  const list = usePaginatedList<Sample>("samples", {
    status,
    branchId: branchFilter(branchId),
    from: from === "" ? undefined : from,
    to: to === "" ? undefined : to,
  });

  if (!can("sample:read")) {
    return (
      <p className="text-body text-ink-secondary">You do not have permission to view samples.</p>
    );
  }

  /**
   * A scan, or an Enter in the search box.
   *
   * Only navigates on an unambiguous match. A partial search that happens to
   * return one row is not a scan, so the barcode is compared exactly.
   */
  function onSearchSubmit(event: React.FormEvent) {
    event.preventDefault();
    const typed = list.search.trim().toUpperCase();
    const scanned = list.rows.find((row) => row.barcode.toUpperCase() === typed);
    if (scanned) router.push(`/samples/${scanned.id}`);
  }

  const pageIds = list.rows.map((row) => row.id);
  const selectedHere = pageIds.filter((id) => selected.has(id)).length;
  const allHereSelected = pageIds.length > 0 && selectedHere === pageIds.length;

  function select(id: string, on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  /** Select-all means all *here* — never rows the operator cannot see. */
  function selectPage(on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      for (const id of pageIds) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  const columns: Column<Sample>[] = [
    {
      key: "select",
      width: "44px",
      header: (
        <input
          type="checkbox"
          checked={allHereSelected}
          // Partly-selected is a third state, and only the DOM property
          // expresses it — there is no `indeterminate` attribute.
          ref={(element) => {
            if (element) element.indeterminate = selectedHere > 0 && !allHereSelected;
          }}
          onChange={(event) => selectPage(event.target.checked)}
          aria-label="Select every sample on this page"
        />
      ),
      render: (row) => (
        <input
          type="checkbox"
          checked={selected.has(row.id)}
          onChange={(event) => select(row.id, event.target.checked)}
          // The barcode, not the row number: it is what the operator is
          // holding, and it is unique.
          aria-label={`Select ${row.barcode}`}
        />
      ),
    },
    {
      key: "barcode",
      header: "Barcode",
      width: "170px",
      render: (row) => (
        <Link
          href={`/samples/${row.id}`}
          className="font-mono text-small text-primary hover:underline"
        >
          {row.barcode}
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
      key: "sampleType",
      header: "Specimen",
      width: "200px",
      render: (row) => (
        <span className="text-small text-ink">
          {row.sampleType?.name ?? "—"}
          {row.container ? (
            <span className="block text-caption text-ink-muted">{row.container.name}</span>
          ) : null}
        </span>
      ),
    },
    {
      key: "order",
      header: "Order",
      width: "150px",
      render: (row) =>
        row.order ? (
          <Link
            href={`/orders/${row.order.id}`}
            className="font-mono text-caption text-primary hover:underline"
          >
            {row.order.orderNumber}
          </Link>
        ) : (
          <span className="text-ink-muted">—</span>
        ),
    },
    {
      key: "createdAt",
      header: "Required since",
      width: "185px",
      render: (row) => (
        <span className="text-small text-ink-secondary" data-numeric>
          {formatDateTime(row.createdAt)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      width: "180px",
      render: (row) => (
        <span className="flex flex-col gap-xs">
          <StatusBadge tone={SAMPLE_TONE[row.status]}>{SAMPLE_LABEL[row.status]}</StatusBadge>
          {row.replacesSampleId ? (
            <span className="text-caption text-ink-muted">Recollection</span>
          ) : null}
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Samples"
        description="Specimens to draw, receive and process at the branches you work in."
      />

      <FilterBar
        search={
          /* The form is the scanner integration. A handheld scanner is a
             keyboard: it types the code and presses Enter, and that Enter
             submits this form. `SearchInput` is deliberately not a form of
             its own, so this one is the only one — nesting would break the
             scan (see `components/ui/search-input.tsx`). */
          <form onSubmit={onSearchSubmit}>
            <SearchInput
              label="Scan or search"
              placeholder="Barcode, order number or patient…"
              value={list.search}
              onChange={(event) => list.setSearch(event.target.value)}
              onClear={() => list.setSearch("")}
            />
          </form>
        }
        chips={
          <>
            {status === "OUTSTANDING" ? null : (
              <FilterChip
                label="Status"
                value={STATUS_FILTER_LABEL[status]}
                onRemove={() => setStatus("OUTSTANDING")}
              />
            )}
            {from === "" && to === "" ? null : (
              <FilterChip
                label="Required since"
                value={`${from || "…"} – ${to || "…"}`}
                onRemove={() => {
                  setFrom("");
                  setTo("");
                }}
              />
            )}
          </>
        }
      >
        {/* Shortcuts to the three stages a collection room works through all
            day, which a `<select>` would hide behind a click.
            
            The real `status` is passed through rather than coerced into one
            of these three, so when the filter is something else — Received,
            Rejected, All — **no segment is highlighted**. Showing
            "Outstanding" as selected while the list was filtered to
            Received would be two controls disagreeing about one value, and
            the select below is the authoritative one. */}
        <SegmentedControl<StatusFilter>
          label="Stage"
          value={status}
          onChange={setStatus}
          segments={[
            { value: "OUTSTANDING", label: "Outstanding" },
            { value: "PENDING", label: "To draw" },
            { value: "COLLECTED", label: "Drawn" },
          ]}
        />

        <FilterField label="Status">
          <select
            aria-label="Status"
            value={status}
            onChange={(event) => setStatus(event.target.value as StatusFilter)}
            className={FILTER_CONTROL}
          >
            <option value="OUTSTANDING">Outstanding</option>
            <option value="PENDING">Awaiting collection</option>
            <option value="COLLECTED">Collected</option>
            <option value="RECEIVED">Received</option>
            <option value="REJECTED">Rejected</option>
            <option value="ALL">All</option>
          </select>
        </FilterField>

        <DateRange
          label="Required since"
          from={from}
          to={to}
          onChange={(range) => {
            setFrom(range.from);
            setTo(range.to);
          }}
        />
      </FilterBar>

      <SelectionToolbar
        count={selected.size}
        visibleCount={selectedHere}
        noun="sample"
        onClear={() => setSelected(new Set())}
      >
        <Link href={`/samples/labels?ids=${[...selected].join(",")}`}>
          {/* The count is in the name, not only in the text beside it: a
              selection reaching across pages is the one thing a screen
              reader cannot see, and this is the control that acts on all
              of it. */}
          <Button
            type="button"
            variant="primary"
            icon={<Printer aria-hidden="true" className="size-4" />}
            aria-label={`Print ${String(selected.size)} label${selected.size === 1 ? "" : "s"}`}
          >
            Print labels
          </Button>
        </Link>
      </SelectionToolbar>

      {list.error ? <Alert tone="error">{list.error}</Alert> : null}

      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(row) => row.id}
        caption="Samples at the branches you work in"
        loading={list.loading}
        loadingLabel="Loading samples"
        density="compact"
        emptyState={
          <EmptyState
            title={
              status === "OUTSTANDING"
                ? "Nothing is waiting to be drawn or received."
                : "No samples match these filters."
            }
            description="Specimens are planned when an order is placed — they are never created by hand."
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
