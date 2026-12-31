"use client";

import { useState } from "react";
import Link from "next/link";
import { Printer, TestTubes } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";

import { useAuth } from "@/lib/auth-context";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useUrlFilters } from "@/lib/use-url-filter";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/data-table";
import { DateRange } from "@/components/ui/date-range";
import { FILTER_CONTROL, FilterBar, FilterChip, FilterField } from "@/components/ui/filter-bar";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SelectionToolbar } from "@/components/ui/selection-toolbar";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Select } from "@/components/ui/select";
import { tabHref } from "@/features/operations/tabs";
import { CollectionGroup, groupSamples } from "@/features/samples/collection-group";
import { labelsOffered } from "@/features/samples/labels-offered";
import { RejectSampleForm } from "@/features/samples/reject-form";
import { ScanNotice } from "@/features/samples/scan-notice";
import { useScan } from "@/features/samples/use-scan";
import { SAMPLE_STATUSES } from "@/features/samples/types";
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
const dateFrom = (raw: string | null): string => raw ?? "";

function statusFrom(requested: string | null): StatusFilter {
  if (requested === "ALL" || requested === "OUTSTANDING") return requested;
  if (SAMPLE_STATUSES.includes(requested as SampleStatus)) return requested as SampleStatus;
  return "OUTSTANDING";
}

/**
 * Collection — docs/PHASES.md §16, docs/UI_IMPLEMENTATION_PLAN.md §S.6.2.
 *
 * The `collection` tab of `/operations` since the four queues were merged
 * (§S.4.5). Lifted out of `app/(app)/samples/page.tsx` **unchanged** but for
 * its export and the queue strip, which the merged screen now renders once
 * for whichever tab is open. Every filter, request and row action is exactly
 * as it was, and `/samples` redirects here.
 *
 * Opens on what is outstanding, because "what still needs drawing" is the
 * question a collection room asks all day. Received and rejected specimens
 * are a deliberate second click: they are history, and history on the
 * default screen is what makes the live work hard to see.
 *
 * **Outstanding, not outstanding today.** The status filter is what keeps
 * history off this screen; a date default did it a second time and got it
 * wrong, because the only date the API can bound is the day the specimen
 * was planned — see the range's own note below.
 *
 * ## Phase UI-17 changed two things, and both were costing a working day
 *
 * **The work is done here, not on twenty detail pages.** Collect and Reject
 * were reachable only from `/samples/[sampleId]`, so a phlebotomist drawing
 * a tray of twenty navigated twenty times and back (§S.3 S-1). The list is
 * now grouped by patient and order — which is how a specimen is actually
 * drawn — with Collect on the row and Collect-all on the group.
 *
 * **The scan works.** It used to match the typed code against the rows
 * already rendered while the search box debounced by 250 ms, so a handheld
 * scanner's Enter arrived before the list had refetched and the scan did
 * nothing, silently (§S.3 S-2). `useScan` resolves a code with a request of
 * its own, accepts only an exact unique barcode, and states all three
 * outcomes.
 *
 * ## Selection still exists to print labels
 *
 * So it goes when they do (HIDDEN_PAGES.md).
 *
 * A collection room labels a tray at a time, not a tube at a time
 * (docs/PHASES.md Phase 10.1), and selection deliberately **survives paging
 * and filtering** because a tray is assembled from more than one screenful.
 * The cost is that a selected tube can be out of sight, which is why the
 * count is always visible while anything is selected and carries its own
 * Clear.
 */
export function CollectionScreen() {
  const router = useRouter();
  const { can } = useAuth();
  const { branchId } = useBranch();
  const toast = useToast();

  /** Sample ids to print labels for. Ids, not rows: a row is a page away. */
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  // The filter is the URL's, so "To draw" and "Awaiting reception" are
  // places this screen can be linked into and come back to (UI-15).
  const [{ status, from, to }, setFilters] = useUrlFilters({
    status: statusFrom,
    from: dateFrom,
    to: dateFrom,
  });

  /**
   * One order's specimens, when a link asked for them.
   *
   * `GET /samples` already takes `orderId` (`SampleQueryDto`); this is the
   * screen reading what the API has always accepted, so the registration
   * workspace can send a receptionist from a finished registration straight
   * to the tubes it planned rather than to the whole queue.
   *
   * Read rather than offered: there is no control that sets it, because
   * nobody picks an order out of a list of orders here. It is cleared by the
   * notice below, which is also what stops a narrowed list from being
   * mistaken for the day's work — a filter nobody can see is how a count
   * becomes a lie.
   */
  const orderId = useSearchParams().get("orderId");
  /**
   * The date range starts **empty**, and the date it filters is the day the
   * specimen was *planned*.
   *
   * `GET /samples` bounds `from`/`to` on `samples.created_at`, which is
   * stamped when `OrdersService` plans the specimen inside the transaction
   * that writes the order — so it is the order's date, not a collection
   * date. Nothing in the schema carries a date a specimen is *due*: a
   * sample has `collected_at`, `received_at` and `rejected_at`, all of
   * which are stamped by the event, and none of which exists while the tube
   * is still waiting.
   *
   * This screen used to open on today anyway, which hid a tube ordered
   * yesterday evening and drawn this morning — the single most normal
   * outstanding specimen there is. Outstanding work is not a calendar
   * question, and "what still needs drawing" has to mean all of it.
   *
   * Empty is also what makes the list agree with the dashboard tile that
   * links here: `DashboardService.samplesSection` counts every `PENDING`
   * and `COLLECTED` specimen on a live order with no date bound at all, so
   * a tile reading 6 landing on a list of 2 would be read as a bug in the
   * figure rather than a filter on the screen. The same reasoning used to
   * be written here as an exception for links carrying `?status=`; it
   * applies to the default too, which is what this fixes.
   *
   * The opposite default — today — is still right for visits and orders,
   * which ask "what is happening now" about a record that is complete when
   * it is written. This is the billing ledger's reasoning, on specimens
   * (docs/DESIGN.md §39, §79).
   */

  /** The specimen a rejection is being written for, if any. */
  const [rejecting, setRejecting] = useState<Sample | null>(null);

  // `OUTSTANDING` is a filter the API understands, exactly as the billing
  // ledger's is. Narrowing a page client-side instead would leave the row
  // count describing a different set from the rows.
  const list = usePaginatedList<Sample>(
    "samples",
    {
      status,
      orderId: orderId ?? undefined,
      branchId: branchFilter(branchId),
      from: from === "" ? undefined : from,
      to: to === "" ? undefined : to,
    },
    { urlState: true },
  );

  /**
   * A scan, resolved server-side.
   *
   * Deliberately not `list.search`: the search box narrows the list, and a
   * scan answers "what is this tube" whatever the list is showing. They are
   * two different questions and they used to share one control.
   */
  const scanner = useScan();
  const [scanning, setScanning] = useState("");

  if (!can("sample:read")) {
    return (
      <Alert tone="info" title="No access to specimens">
        You do not have permission to view specimens. An administrator can grant it.
      </Alert>
    );
  }

  const canCollect = can("sample:collect");
  const canReject = can("sample:reject");

  /**
   * A scan, or an Enter in the scan box.
   *
   * Resolves and navigates on an exact unique barcode. Anything else is
   * stated by `ScanNotice` and the code stays in the box to be re-read
   * (§S.10 criteria 1–2).
   */
  async function onScan(event: React.FormEvent) {
    event.preventDefault();
    const outcome = await scanner.resolve(scanning);
    if (outcome.kind === "resolved") {
      setScanning("");
      router.push(`/samples/${outcome.sample.id}`);
    }
  }

  const groups = groupSamples(list.rows);
  const pageIds = list.rows.map((row) => row.id);
  const selectedHere = pageIds.filter((id) => selected.has(id)).length;

  function select(id: string, on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  const dated = from !== "" || to !== "";

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        // Headed as the rail names it (UI-18): arriving at "Samples" from
        // an entry marked "Collection" reads as the wrong screen.
        title="Collection"
        description="Specimens to draw and hand to the laboratory, grouped by the patient they belong to."
        action={
          can("sample:receive") ? (
            <Link href="/reception">
              <Button
                type="button"
                variant="secondary"
                icon={<TestTubes aria-hidden="true" className="size-4" />}
              >
                Specimen reception
              </Button>
            </Link>
          ) : undefined
        }
      />

      <FilterBar
        search={
          /* Two boxes, because they answer two questions. This form is the
             scanner: a handheld scanner is a keyboard that types a code and
             presses Enter, and that Enter submits here and resolves against
             the server rather than against whatever the list is showing.
             `SearchInput` is deliberately not a form of its own, so this is
             the only one — nesting would break the scan. */
          <form onSubmit={(event) => void onScan(event)}>
            <SearchInput
              label="Scan a tube"
              placeholder="Scan or type a barcode…"
              value={scanning}
              onChange={(event) => setScanning(event.target.value)}
              onClear={() => {
                setScanning("");
                scanner.reset();
              }}
            />
          </form>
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
            {/* As on the billing ledger, the default is **no** date bound,
                so a chip appears only once one has been added — and removing
                it goes back to unbounded rather than to today. */}
            {dated ? (
              <FilterChip
                label="Planned"
                value={`${from || "…"} – ${to || "…"}`}
                onRemove={() => setFilters({ from: "", to: "" })}
              />
            ) : null}
          </>
        }
      >
        <SearchInput
          label="Filter the list"
          placeholder="Barcode, reg. no. or patient…"
          value={list.search}
          onChange={(event) => list.setSearch(event.target.value)}
          onClear={() => list.setSearch("")}
        />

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
          onChange={(next) => setFilters({ status: next })}
          segments={[
            { value: "OUTSTANDING", label: "Outstanding" },
            { value: "PENDING", label: "To draw" },
            { value: "COLLECTED", label: "Drawn" },
          ]}
        />

        <FilterField label="Status">
          <Select
            aria-label="Status"
            value={status}
            onChange={(event) => setFilters({ status: event.target.value as StatusFilter })}
            className={FILTER_CONTROL}
          >
            <option value="OUTSTANDING">Outstanding</option>
            <option value="PENDING">Awaiting collection</option>
            <option value="COLLECTED">Collected</option>
            <option value="RECEIVED">Received</option>
            <option value="REJECTED">Rejected</option>
            <option value="ALL">All</option>
          </Select>
        </FilterField>

        {/* Priority is rendered on every group and is deliberately **not** a
            filter: `SampleQueryDto` has no `priority`, and a control that
            narrowed one page client-side would make the count a lie
            (B-15, §S.10 criterion 9). */}

        {/* "Planned", because that is the column the API bounds — the day
            the order was placed and the specimen became required. Labelling
            it "Required since" implied a due date the domain model does not
            have. */}
        <DateRange
          label="Planned"
          from={from}
          to={to}
          onChange={(range) => {
            setFilters({ from: range.from, to: range.to });
          }}
        />
      </FilterBar>

      <ScanNotice
        outcome={scanner.outcome}
        onOpen={(candidate) => router.push(`/samples/${candidate.id}`)}
      />

      {/* A narrowed list says so, and offers the way out of it. A filter
          nobody can see is how a row count becomes a lie — the same
          reasoning that keeps priority off this screen as a filter (B-15). */}
      {orderId === null ? null : (
        <Alert tone="info" title="Showing one case's specimens">
          <p>
            These are the specimens of a single case, whatever their state. The rest of the
            collection queue is not listed.
          </p>
          <Link
            href={tabHref("collection")}
            className="mt-xs inline-block text-small text-primary hover:underline"
          >
            Show the whole queue
          </Link>
        </Alert>
      )}

      {/* Nothing can be ticked while labels are not offered, so this stays shut. */}
      <SelectionToolbar
        count={selected.size}
        visibleCount={selectedHere}
        noun="specimen"
        pluralNoun="specimens"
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

      {list.loading ? (
        <TableSkeleton columns={5} label="Loading specimens" />
      ) : groups.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface px-xxl py-huge">
          <EmptyState
            icon={<TestTubes aria-hidden="true" className="size-5" />}
            title={
              status === "OUTSTANDING"
                ? "Nothing is waiting to be drawn or received."
                : "No specimens match these filters."
            }
            description="Specimens are planned when a case is created — they are never created by hand."
          />
        </div>
      ) : (
        <ul className="flex flex-col gap-md">
          {groups.map((group) => (
            <CollectionGroup
              key={group.orderId}
              group={group}
              selected={selected}
              onSelect={labelsOffered() ? select : undefined}
              onReject={setRejecting}
              onChanged={list.reload}
              canCollect={canCollect}
              canReject={canReject}
            />
          ))}
        </ul>
      )}

      <Pagination
        page={list.meta.page ?? 1}
        pageSize={list.meta.pageSize ?? 25}
        total={list.meta.total ?? 0}
        onPageChange={list.setPage}
      />

      {/* Unchanged from the detail screen: a reason is required and a
          CHECK constraint refuses a blank one beneath it, and `recollect`
          creates the replacement in the same transaction. */}
      {rejecting ? (
        <RejectSampleForm
          open
          sample={rejecting}
          onClose={() => setRejecting(null)}
          onRejected={(rejected) => {
            setRejecting(null);
            // Only what the response actually says. Whether a replacement
            // was drawn is the server's decision and shows up in the
            // reloaded list; claiming it here would sometimes be wrong.
            toast.success("Specimen rejected", rejected.barcode);
            list.reload();
          }}
        />
      ) : null}
    </div>
  );
}
