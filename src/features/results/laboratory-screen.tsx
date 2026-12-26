"use client";

import { useCallback, useMemo } from "react";
import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import { useRouter } from "next/navigation";

import { useAuth } from "@/lib/auth-context";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useRowCursor } from "@/lib/use-row-cursor";
import { useUrlFilters } from "@/lib/use-url-filter";
import { useCatalogueOptions } from "@/features/master-data/use-catalogue-options";
import { Alert } from "@/components/ui/alert";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { FILTER_CONTROL, FilterBar, FilterChip, FilterField } from "@/components/ui/filter-bar";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/status-badge";
import { PRIORITY_LABEL } from "@/features/orders/types";
import { BreachMarker } from "@/features/results/breach-marker";
import { sheetHrefWithContext } from "@/features/results/next-in-worklist";
import {
  RESULT_TYPE_LABEL,
  STAGE_LABEL,
  STAGE_TONE,
  WORKLIST_STAGES,
} from "@/features/results/types";
import type { WorklistRow, WorklistStage } from "@/features/results/types";

type StageFilter = WorklistStage | "";

const TURNAROUND_LABEL: Record<string, string> = {
  true: "Past target",
  false: "Within target",
};

/** The stage a link asked for, when it asked for one this screen knows. */
const idFrom = (raw: string | null): string => raw ?? "";

/** Only the two values the control offers; anything else is "all". */
const breachedFrom = (raw: string | null): string => (raw === "true" || raw === "false" ? raw : "");

function stageFrom(requested: string | null): StageFilter {
  return WORKLIST_STAGES.includes(requested as WorklistStage) ? (requested as WorklistStage) : "";
}

/** Stable across renders, so the cursor's key listener is not resubscribed. */
const rowKeyOf = (row: WorklistRow) => row.orderItemId;

/**
 * The left rail — priority and breach, as a second reading of what the row
 * already says in words (docs/UI_IMPLEMENTATION_PLAN.md §F.13).
 *
 * A breach outranks a priority: a STAT that is still inside its target is
 * urgent work going to plan, while anything past its target is the thing a
 * supervisor is looking for. Both are stated in the row too — the priority
 * beside the order number, the missed target beside the elapsed time — so
 * the rail carries no meaning of its own (docs/DESIGN.md §6).
 *
 * The rail is transparent rather than absent on an ordinary row, so text
 * does not shift four pixels between rows.
 */
function rail(row: WorklistRow): string {
  if (row.breached) return "border-l-4 border-l-error";
  if (row.priority === "STAT") return "border-l-4 border-l-warning";
  if (row.priority === "URGENT") return "border-l-4 border-l-warning-fill";
  return "border-l-4 border-l-transparent";
}

/**
 * The department worklist — docs/PHASES.md Phase 11.5, docs/DESIGN.md §64.
 *
 * The `laboratory` tab of `/operations` since the four queues were merged
 * (§S.4.5). Lifted out of `app/(app)/worklist/page.tsx` unchanged but for its
 * export and the queue strip, which the merged screen renders once. The
 * keyboard cursor, the server's ordering and every filter are untouched, and
 * `/worklist` redirects here.
 *
 * The screen Phase 11.2 deliberately left unbuilt. Until now result entry
 * was reached from a sample or an order, because a thinner list would have
 * been a second answer to the question this slice settles: **what work is
 * waiting, and in what order should it be done.**
 *
 * ## What it opens on
 *
 * Everything outstanding, grouped by department and ordered by priority
 * then age — the STAT that has been waiting longest at the head of its
 * group. That ordering is the server's; **nothing is sorted here**, because
 * a page sorted in the browser would only ever be sorting one page of many.
 * There is deliberately no column header to click.
 *
 * ## Breaches are shown, never filtered away
 *
 * A line past its test's turnaround time carries a rail and a marker in the
 * row, not a separate screen a supervisor has to remember to open. The
 * filter exists to *open on* the breaches; there is deliberately no way to
 * hide them from the default view.
 *
 * ## Every discipline, each to its own screen
 *
 * A row links through `sheetHrefWithContext`, which routes on
 * `tests.result_type` —
 * a parameter grid, a susceptibility grid or four sections of prose. The
 * worklist itself does not care which: it lists work the laboratory owes,
 * and a list that omitted a discipline would under-report the queue.
 *
 * ## A hand on the keyboard
 *
 * `j` and `k` move the row cursor, `Enter` opens it (docs/UI_UX.md §12).
 * The cells still carry the real links and the tab order is untouched —
 * this is a shortcut for the technician working down the list all morning,
 * not a replacement for tabbing.
 */
export function LaboratoryScreen() {
  const router = useRouter();
  const { can } = useAuth();
  const { branchId } = useBranch();

  // The stage lives in the URL: three of the queue strip's entries are
  // stages of this list, and each has to be a place to come back to (UI-15).
  const [{ stage, departmentId, breached }, setFilters] = useUrlFilters({
    stage: stageFrom,
    departmentId: idFrom,
    breached: breachedFrom,
  });
  // The same picker every configuration screen uses for a master-data
  // reference, rather than a second fetch written here.
  const departments = useCatalogueOptions("departments");

  const list = usePaginatedList<WorklistRow>(
    "worklist",
    {
      stage: stage === "" ? undefined : stage,
      departmentId: departmentId === "" ? undefined : departmentId,
      branchId: branchFilter(branchId),
      breached: breached === "" ? undefined : breached,
    },
    { urlState: true },
  );

  /**
   * Where a row goes — one of three screens, chosen by the test's own
   * discipline, with this list's filters carried along.
   *
   * The filters travel so the sheet can offer **the next job in the queue
   * being worked**, rather than the head of an unfiltered worklist
   * (docs/UI_UX.md §4.4, docs/UI_IMPLEMENTATION_PLAN.md §S.3 S-8). They are
   * only ever read back as filters on the same endpoint this list calls;
   * the branch is not among them, because that is shell context.
   */
  const context = useMemo(
    () => ({
      stage: stage === "" ? undefined : stage,
      departmentId: departmentId === "" ? undefined : departmentId,
      breached: breached === "" ? undefined : breached,
      search: list.search === "" ? undefined : list.search,
    }),
    [stage, departmentId, breached, list.search],
  );

  const hrefFor = useCallback(
    (row: WorklistRow) =>
      row.test ? sheetHrefWithContext(row.orderItemId, row.test.resultType, context) : "",
    [context],
  );

  const open = useCallback(
    (row: WorklistRow) => {
      const href = hrefFor(row);
      if (href !== "") router.push(href);
    },
    [hrefFor, router],
  );

  const cursor = useRowCursor<WorklistRow>({
    rows: list.rows,
    rowKey: rowKeyOf,
    onOpen: open,
  });

  if (!can("result:read")) {
    return (
      <p className="text-body text-ink-secondary">You do not have permission to view results.</p>
    );
  }

  const columns: readonly Column<WorklistRow>[] = [
    {
      key: "patient",
      header: "Patient",
      render: (row) => (
        <span className="flex flex-col">
          {row.patient ? (
            <Link href={`/patients/${row.patient.id}`} className="text-ink hover:underline">
              {row.patient.name}
            </Link>
          ) : (
            <span className="text-ink-muted">—</span>
          )}
          <span className="font-mono text-caption text-ink-muted">{row.patient?.code ?? ""}</span>
        </span>
      ),
    },
    {
      key: "test",
      header: "Test",
      render: (row) => (
        <span className="flex flex-col">
          {row.test ? (
            // The row's real link, which is what a keyboard tabs to and
            // what the row-wide click duplicates for the mouse.
            <Link
              href={sheetHrefWithContext(row.orderItemId, row.test.resultType, context)}
              className="font-medium text-primary hover:underline"
            >
              {row.test.name}
            </Link>
          ) : (
            <span className="text-ink">—</span>
          )}
          <span className="text-caption text-ink-muted">
            {row.department?.name ?? "No department"}
            {row.test ? ` · ${RESULT_TYPE_LABEL[row.test.resultType]}` : ""}
          </span>
        </span>
      ),
    },
    {
      key: "specimen",
      header: "Specimen",
      width: "170px",
      render: (row) =>
        row.sample ? (
          <Link
            href={`/samples/${row.sample.id}`}
            className="font-mono text-small text-primary hover:underline"
          >
            {row.sample.barcode}
          </Link>
        ) : (
          <span className="text-small text-ink-muted">None required</span>
        ),
    },
    {
      key: "order",
      header: "Reg. no.",
      width: "150px",
      render: (row) => (
        <span className="flex flex-col">
          <Link
            href={`/orders/${row.orderId}`}
            className="font-mono text-caption text-primary hover:underline"
          >
            {row.orderNumber}
          </Link>
          {/* The word, not only the rail: priority is never colour alone. */}
          {row.priority === "ROUTINE" ? null : (
            <span className="text-caption font-semibold text-warning">
              {PRIORITY_LABEL[row.priority]}
            </span>
          )}
        </span>
      ),
    },
    {
      key: "stage",
      header: "Stage",
      width: "180px",
      render: (row) => (
        <StatusBadge tone={STAGE_TONE[row.stage]} size="sm">
          {STAGE_LABEL[row.stage]}
        </StatusBadge>
      ),
    },
    {
      key: "elapsed",
      header: "Waiting",
      numeric: true,
      width: "150px",
      render: (row) => (
        <BreachMarker
          elapsedMinutes={row.elapsedMinutes}
          turnaroundTarget={row.turnaroundTarget}
          breached={row.breached}
        />
      ),
    },
  ];

  const departmentName = departments.find((option) => option.value === departmentId)?.label;

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        // The rail says "Laboratory"; the page says what the laboratory is
        // looking at (UI-18).
        title="Laboratory worklist"
        description="Specimens the laboratory holds, with reporting still outstanding."
      />

      <FilterBar
        search={
          <SearchInput
            label="Search the worklist"
            placeholder="Patient, reg. no., barcode or test…"
            value={list.search}
            onChange={(event) => list.setSearch(event.target.value)}
            onClear={() => list.setSearch("")}
          />
        }
        chips={
          <>
            {/* A narrowed list always says why it is narrowed — this matters
                most when a dashboard tile set the filter on the way in
                (docs/UI_UX.md §5.3). */}
            {stage === "" ? null : (
              <FilterChip
                label="Stage"
                value={STAGE_LABEL[stage]}
                onRemove={() => setFilters({ stage: "" })}
              />
            )}
            {departmentId === "" ? null : (
              <FilterChip
                label="Department"
                value={departmentName ?? "Selected"}
                onRemove={() => setFilters({ departmentId: "" })}
              />
            )}
            {breached === "" ? null : (
              <FilterChip
                label="Turnaround"
                value={TURNAROUND_LABEL[breached] ?? breached}
                onRemove={() => setFilters({ breached: "" })}
              />
            )}
          </>
        }
      >
        {/* Every stage is a segment, so this is the whole control rather
            than a shortcut into a select beside it. Four fixed values is
            what a segmented control is for; the department list is data and
            stays a select (`components/ui/segmented-control.tsx`). */}
        <SegmentedControl<StageFilter>
          label="Stage"
          value={stage}
          onChange={(next) => setFilters({ stage: next })}
          segments={[
            { value: "", label: "All" },
            ...WORKLIST_STAGES.map((value) => ({ value, label: STAGE_LABEL[value] })),
          ]}
        />

        {departments.length > 0 ? (
          <FilterField label="Department">
            <Select
              aria-label="Department"
              value={departmentId}
              onChange={(event) => setFilters({ departmentId: event.target.value })}
              className={FILTER_CONTROL}
            >
              <option value="">All departments</option>
              {departments.map((department) => (
                <option key={department.value} value={department.value}>
                  {department.label}
                </option>
              ))}
            </Select>
          </FilterField>
        ) : null}

        {/* Past target can be filtered **to**, never away: there is no
            option here that hides a breach from the default view. */}
        <FilterField label="Turnaround">
          <Select
            aria-label="Turnaround"
            value={breached}
            onChange={(event) => setFilters({ breached: event.target.value })}
            className={FILTER_CONTROL}
          >
            <option value="">All</option>
            <option value="true">Past target</option>
            <option value="false">Within target</option>
          </Select>
        </FilterField>
      </FilterBar>

      {list.error ? <Alert tone="error">{list.error}</Alert> : null}

      {list.rows.length > 0 ? (
        <p className="-mb-md text-caption text-ink-muted">
          Ordered by department, then priority, then how long the specimen has waited. Press{" "}
          <kbd className="font-mono">j</kbd> and <kbd className="font-mono">k</kbd> to move through
          the rows, <kbd className="font-mono">Enter</kbd> to open one.
        </p>
      ) : null}

      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={rowKeyOf}
        caption="Tests waiting to be reported or verified"
        loading={list.loading}
        loadingLabel="Loading the worklist"
        density="compact"
        rowHref={hrefFor}
        rowClassName={(row) => `${rail(row)} ${cursor.isCursor(row) ? "bg-primary-soft" : ""}`}
        // The header has to survive a long scroll on the one screen that is
        // read all day, and `stickyHeader` only bites inside a scrolling
        // container. The floor keeps the table usable on a short window.
        maxHeight="max(360px, calc(100dvh - 24rem))"
        emptyState={
          <EmptyState
            icon={<ClipboardCheck aria-hidden="true" className="size-5" />}
            title={
              stage === "" && breached === "" && departmentId === ""
                ? "Nothing is waiting."
                : "No work matches these filters."
            }
            description={
              stage === "" && breached === "" && departmentId === ""
                ? "Work appears here once a specimen has been received."
                : "Clear a filter to see the rest of the queue."
            }
          />
        }
      />

      <Pagination
        page={list.page}
        pageSize={list.meta.pageSize ?? 25}
        total={list.meta.total ?? 0}
        onPageChange={list.setPage}
      />
    </div>
  );
}
