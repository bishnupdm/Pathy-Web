"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BarChart3, FileText, MoreHorizontal, Phone, RefreshCw } from "lucide-react";

import { apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useToast } from "@/lib/use-toast";
import { useUrlFilters } from "@/lib/use-url-filter";
import { ageInYears, elapsedSince, formatDate, todayIso } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { FILTER_CONTROL } from "@/components/ui/filter-bar";
import { IconButton } from "@/components/ui/icon-button";
import { Menu, MenuLabel, MenuLink, MenuSeparator } from "@/components/ui/menu";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { Tabs } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/status-badge";
import { PRIORITY_LABEL } from "@/features/orders/types";
import { renderFailure } from "@/features/reports/types";
import type { ReportDetail } from "@/features/reports/types";
import { resultHref } from "@/features/results/types";
import { DateNavigator } from "./date-navigator";
import { StatsPanel } from "./stats-panel";
import { useLatestRegistration } from "./use-latest-registration";
import { useRegisterSummary } from "./use-register-summary";
import {
  ageSex,
  nextAction,
  REGISTER_STAGES,
  sortFrom,
  stageFrom,
  STAGE_LABEL,
  STAGE_MEANING,
  STAGE_TONE,
  viewHref,
} from "./types";
import type { RegisterItem, RegisterRow, RegisterSort, StageFilter } from "./types";

/**
 * The reporting register — one day's registrations and where each has got
 * to on the way to a report the patient can hold.
 *
 * ## Why this screen exists beside `/operations`
 *
 * The four operational queues answer "what is waiting *at my station*" —
 * specimens to collect, sheets to enter, documents to release, deliveries
 * to retry. Each is a vertical slice of one stage. A reception desk and a
 * laboratory manager ask the horizontal question instead: *of everything
 * registered today, what is still outstanding and what is it waiting on?*
 *
 * No existing list can answer that. `GET /reports` only knows about orders
 * somebody has already generated a document for — two thirds of a working
 * day has no row there at all. So the unit here is the **order**, the stage
 * is derived in SQL by `ReportRegisterService`, and nothing is merged: a
 * specimen is still not a result and a result is still not a report
 * (`docs/UI_UX.md` §3). What this adds is one list that spans them.
 *
 * ## What it keeps from the reference design, and what it does not
 *
 * Kept: the day as the primary axis with arrows either side of it, a tab
 * per stage carrying its count, search, sort, and a statistics panel.
 * Those are right — a register *is* a day, and a tab row with counts is the
 * fastest read of one there is.
 *
 * Changed, and why:
 *
 * - **The action column is one contextual verb**, not a fixed `Enter
 *   results` on every row. Four rows out of five are not waiting for a
 *   result, and a button that opens on a refusal is PRA-034 twice over.
 *   `nextAction` decides, and checks the permission first.
 * - **`Tests` says how far through them the order is** — `2/5 reported`.
 *   The reference design lists the test names and stops, which is the one
 *   fact a register cannot do without.
 * - **Priority is on the row.** A STAT registration that reads exactly like
 *   a routine one is how a STAT gets missed.
 * - **Delivery replaces the printed tally.** Nothing here records a print;
 *   `report_deliveries` records a send. See `StatsPanel`.
 * - **Nothing is said about where the specimen is** — deferred as register
 *   item **B-24** (§U.5), not declined. The collection queue owns that
 *   question and answers it with the specimen's own state.
 * - **The phone number is written out**, not hidden behind an icon-only
 *   menu. A desk that is about to telephone somebody should not have to
 *   open a popup to find out whether there is a number to call.
 *
 * ## Every piece of state is in the URL
 *
 * The window, the stage, the sort, the page and the search — so a view is a
 * link somebody can be sent, Back restores it, and a reload lands on the
 * same rows (PRA-015). `useUrlFilters` writes a default by **absence**, so
 * today is `/report-register` rather than `?from=2026-12-20`.
 */
export function RegisterScreen() {
  const { can } = useAuth();
  const { branchId } = useBranch();

  const today = todayIso();
  const [{ from, to, stage, sort }, setFilters] = useUrlFilters({
    from: (raw: string | null) => raw ?? today,
    to: (raw: string | null) => raw ?? today,
    stage: stageFrom,
    sort: sortFrom,
  });

  const [showStats, setShowStats] = useState(false);

  const list = usePaginatedList<RegisterRow>(
    "report-register",
    useMemo(
      () => ({ from, to, stage, sort, branchId: branchFilter(branchId) }),
      [from, to, stage, sort, branchId],
    ),
    { urlState: true },
  );

  // The same window, branch and search the list is narrowed by — never the
  // stage, which is what is being counted (`useRegisterSummary`).
  const summary = useRegisterSummary({
    from,
    to,
    branchId: branchFilter(branchId),
    search: list.search,
  });

  /**
   * Where the work is, when this day has none.
   *
   * Asked only once the list has come back empty on `ALL`, so an ordinary
   * day costs nothing. See `useLatestRegistration` for why the register
   * keeps opening on today rather than widening to match the bills screen.
   */
  const latest = useLatestRegistration({
    enabled: !list.loading && list.rows.length === 0 && stage === "ALL",
    to,
    branchId: branchFilter(branchId),
    search: list.search,
  });

  if (!can("report:read")) {
    return (
      <Alert tone="info" title="No access to the register">
        You do not have permission to read reports. An administrator can grant it.
      </Alert>
    );
  }

  const single = from === to;
  const heading = single
    ? from === today
      ? "Reports for today"
      : `Reports for ${formatDate(from)}`
    : "Reports";

  const columns: readonly Column<RegisterRow>[] = [
    {
      key: "reg",
      header: "Reg. no.",
      width: "140px",
      render: (row) => (
        <span className="flex flex-col gap-0.5">
          {/* The row's own destination, which is the document or the first
              test's sheet — never the order screen (§V). It is also the
              real link `rowHref` requires the row to contain, so a keyboard
              reaches by Tab what a mouse reaches by clicking anywhere. */}
          {entryTarget(row) === null ? (
            <span className="font-mono text-small text-ink">{row.orderNumber}</span>
          ) : (
            <Link
              href={entryTarget(row) ?? ""}
              className="font-mono text-small text-primary hover:underline"
            >
              {row.orderNumber}
            </Link>
          )}
          <span className="flex items-center gap-xs">
            {row.branch.code ? (
              <span className="font-mono text-caption text-ink-muted">{row.branch.code}</span>
            ) : null}
            {/* Only the exceptions are marked, as the orders list does it:
                a badge on every row would make the urgent ones invisible.
                Said in words, never by tint alone (docs/DESIGN.md §6). */}
            {row.priority === "ROUTINE" ? null : (
              <StatusBadge tone="verification" size="sm">
                {PRIORITY_LABEL[row.priority]}
              </StatusBadge>
            )}
          </span>
        </span>
      ),
    },
    {
      key: "registered",
      header: "Registered",
      width: "120px",
      render: (row) => (
        <span className="flex flex-col gap-0.5">
          <span className="text-small text-ink-secondary" data-numeric>
            {TIME_FORMAT.format(new Date(row.registeredAt))}
          </span>
          {/* How long it has been in the building. The whole reason a
              register is sorted oldest-first. */}
          <span className="text-caption text-ink-muted" data-numeric>
            {elapsedSince(row.registeredAt)} ago
          </span>
        </span>
      ),
    },
    {
      key: "patient",
      header: "Patient",
      render: (row) =>
        row.patient === null ? (
          <span className="text-ink-muted">—</span>
        ) : (
          <span className="flex flex-col gap-0.5">
            <Link href={`/patients/${row.patient.id}`} className="text-ink hover:underline">
              {row.patient.name}
            </Link>
            <span className="flex flex-wrap items-center gap-x-sm text-caption text-ink-muted">
              <span data-numeric>{ageSex(row.patient, ageInYears(row.patient.dateOfBirth))}</span>
              {/* A derived birth date is marked: a reference range was
                  selected against it (AGENTS.md). */}
              {row.patient.dobIsEstimated ? (
                <span title="Age was stated, not a birth date">est.</span>
              ) : null}
              <span className="font-mono">{row.patient.code}</span>
              {row.patient.phone ? (
                <a
                  href={`tel:${row.patient.phone}`}
                  className="inline-flex items-center gap-xs text-ink-secondary hover:underline"
                >
                  <Phone aria-hidden="true" className="size-3" />
                  <span data-numeric>{row.patient.phone}</span>
                </a>
              ) : null}
            </span>
          </span>
        ),
    },
    {
      key: "doctor",
      header: "Referred by",
      width: "160px",
      render: (row) =>
        row.doctor === null ? (
          // "Self" rather than an em dash: a walk-in with no referrer is a
          // fact about the visit, not a missing value.
          <span className="text-small text-ink-secondary">Self</span>
        ) : (
          <span className="text-small text-ink-secondary">{row.doctor.name}</span>
        ),
    },
    {
      key: "tests",
      header: "Tests",
      render: (row) => <TestsCell row={row} />,
    },
    {
      key: "stage",
      header: "Status",
      width: "200px",
      render: (row) => (
        <span className="flex flex-col items-start gap-xs">
          <StatusBadge tone={STAGE_TONE[row.stage]} size="sm">
            {STAGE_LABEL[row.stage]}
          </StatusBadge>
          <StageSignal row={row} />
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      width: "190px",
      render: (row) => <RowActions row={row} onGenerated={list.reload} />,
    },
  ];

  return (
    <div className="flex flex-col gap-lg">
      <PageHeader
        title={heading}
        description="Every registration in this window, and what each is waiting on."
        meta={
          summary === undefined ? null : (
            <span data-numeric>
              {summary.total} {summary.total === 1 ? "registration" : "registrations"}
            </span>
          )
        }
      />

      {/* One toolbar: what is being looked at (window), how it is narrowed
          (search), and how it is ordered. The tab row below narrows by
          stage and is deliberately separate — it carries counts, and a
          control that carries a figure does not belong in a row of
          controls that do not. */}
      <div className="flex flex-wrap items-center gap-md">
        <SearchInput
          label="Search the register"
          placeholder="Reg. no., patient, phone or report…"
          value={list.search}
          onChange={(event) => list.setSearch(event.target.value)}
          onClear={() => list.setSearch("")}
          className="max-w-72"
        />

        <DateNavigator
          from={from}
          to={to}
          onChange={(window) => setFilters({ from: window.from, to: window.to })}
        />

        <div className="ml-auto flex items-center gap-sm">
          <label className="flex items-center gap-sm text-small text-ink-secondary">
            Sort
            <select
              aria-label="Sort order"
              value={sort}
              onChange={(event) => setFilters({ sort: event.target.value as RegisterSort })}
              className={FILTER_CONTROL}
            >
              <option value="OLDEST">Oldest first</option>
              <option value="NEWEST">Newest first</option>
            </select>
          </label>

          <Button
            type="button"
            size="sm"
            variant={showStats ? "primary" : "secondary"}
            aria-pressed={showStats}
            icon={<BarChart3 aria-hidden="true" className="size-4" />}
            onClick={() => setShowStats((open) => !open)}
          >
            Stats
          </Button>

          <IconButton
            label="Refresh the register"
            icon={<RefreshCw aria-hidden="true" className="size-4" />}
            onClick={() => list.reload()}
          />
        </div>
      </div>

      {/* Zeroes are shown here, unlike the rail's badges. The difference is
          what a `0` means: the rail omits a figure it *cannot see*, while
          this one has been counted and really is none. A stage silently
          missing from the row would make two days impossible to compare. */}
      <Tabs<StageFilter>
        label="Reporting stage"
        value={stage}
        onChange={(next) => setFilters({ stage: next })}
        tabs={[
          { value: "ALL", label: "All", count: summary?.total },
          ...REGISTER_STAGES.map((value) => ({
            value,
            label: STAGE_LABEL[value],
            count: summary?.counts[value],
          })),
        ]}
      />

      {showStats && summary ? (
        <StatsPanel summary={summary} onPick={(next) => setFilters({ stage: next })} />
      ) : null}

      {list.error ? <Alert tone="error">{list.error}</Alert> : null}

      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(row) => row.orderId}
        // Empty for a registration with nowhere to go — `DataTable` treats
        // a falsy href as "this row does not navigate".
        rowHref={(row) => entryTarget(row) ?? ""}
        density="compact"
        rowClassName={(row) =>
          // Decorative, and a second reading of what the status cell already
          // says in words (docs/DESIGN.md §6).
          row.stage === "AMENDED"
            ? "border-l-4 border-l-error"
            : row.priority === "STAT"
              ? "border-l-4 border-l-warning"
              : row.priority === "URGENT"
                ? "border-l-4 border-l-warning-fill"
                : "border-l-4 border-l-transparent"
        }
        caption="Reporting register"
        loading={list.loading}
        loadingLabel="Loading the register"
        emptyState={
          <EmptyState
            icon={<FileText aria-hidden="true" className="size-5" />}
            title={
              stage === "ALL"
                ? single
                  ? "Nothing was registered on this day."
                  : "Nothing was registered in this window."
                : `Nothing is at “${STAGE_LABEL[stage]}”.`
            }
            /* An empty day used to end here, which is a dead end: the
               reader cannot tell a quiet laboratory from a wrong filter,
               and the bills screen — which opens on the last seven days —
               is meanwhile showing the very registrations this one is
               hiding. Naming the last day that was not empty answers that
               without widening this screen's window. */
            description={
              stage === "ALL"
                ? latest.day === null
                  ? undefined
                  : `The last registration was ${formatDate(latest.day)}.`
                : STAGE_MEANING[stage]
            }
            action={
              stage === "ALL" ? (
                latest.day === null ? null : (
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      // A single day, whatever width the empty window had:
                      // the suggestion is a day, and the arrows either side
                      // of the picker have to keep meaning what they say.
                      setFilters({ from: latest.day ?? "", to: latest.day ?? "" });
                    }}
                  >
                    Show {formatDate(latest.day)}
                  </Button>
                )
              ) : (
                <Button type="button" size="sm" onClick={() => setFilters({ stage: "ALL" })}>
                  Show every stage
                </Button>
              )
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

/**
 * The sheet a `RegisterItem` opens, through the one helper that maps a
 * discipline to a screen.
 */
const entryOf = (item: RegisterItem) => resultHref(item.orderItemId, item.resultType);

/** Where a row goes when it is clicked, or `null` when it goes nowhere. */
const entryTarget = (row: RegisterRow) => viewHref(row, entryOf);

/** `17:30` — `en-GB`, 24-hour, named rather than left to the browser. */
const TIME_FORMAT = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/**
 * What was ordered, and how much of it is reported.
 *
 * Two names at most. The rest is a count, with the full list on the title
 * so it is one hover away — a cell that wrapped to six lines would make a
 * dense table unreadable for the one order in fifty that has six tests.
 */
function TestsCell({ row }: { row: RegisterRow }) {
  const names = row.items.map((item) => item.name);
  const shown = names.slice(0, 2);
  const rest = names.length - shown.length;

  if (names.length === 0) {
    // An order of packages only, or one whose every line was withdrawn.
    return <span className="text-small text-ink-muted">No test lines</span>;
  }

  return (
    <span className="flex flex-col gap-0.5">
      <span className="text-small text-ink" title={names.join(", ")}>
        {shown.join(", ")}
        {rest > 0 ? <span className="text-ink-muted"> +{rest} more</span> : null}
      </span>
      <span className="text-caption text-ink-muted" data-numeric>
        {row.lines.reported}/{row.lines.total} reported
      </span>
    </span>
  );
}

/**
 * The one sentence a stage leaves unsaid.
 *
 * Each is a fact the badge cannot carry and somebody acting on the row
 * needs: a released report nobody sent is not with the patient, and a
 * `FINAL` order with no document is waiting on a different person from one
 * that has one.
 *
 * It says nothing about the specimen. That was built and removed by
 * explicit instruction — register item **B-24**, §U.5 — because "awaiting
 * specimen" as one bit is a weaker answer than the collection queue already
 * gives, on a screen that would then disagree with it.
 */
function StageSignal({ row }: { row: RegisterRow }) {
  if (row.stage === "AMENDED") {
    return (
      <span className="text-caption font-semibold text-error">
        The patient holds a superseded report
      </span>
    );
  }

  if (row.stage === "SIGNED_OFF" && row.report !== null && !row.report.delivered) {
    return <span className="text-caption text-ink-muted">Released, not sent</span>;
  }

  if (row.stage === "FINAL" && row.report === null) {
    return <span className="text-caption text-ink-muted">No report generated yet</span>;
  }

  if (row.report?.versionNumber != null && row.report.versionNumber > 1) {
    return (
      <span className="text-caption text-ink-muted" data-numeric>
        Version {row.report.versionNumber}
      </span>
    );
  }

  return null;
}

/**
 * One contextual verb, a view, and the rest behind a menu.
 *
 * The reference design offers `Enter results` and `View` on every row. On a
 * released report the first is wrong and on a brand-new registration the
 * second opens a document that does not exist. So the primary button is
 * whatever this row is actually waiting for, and it is omitted — never
 * disabled — when this caller may not do it: a disabled control invites
 * somebody to find out why, and the answer is always "ask an
 * administrator".
 */
function RowActions({ row, onGenerated }: { row: RegisterRow; onGenerated: () => void }) {
  const { can } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const action = nextAction(row, can, entryOf);
  const target = entryTarget(row);

  /**
   * Generate the report, here, rather than on a screen that no longer
   * exists in the rail.
   *
   * On success it opens the document — which is what somebody pressing
   * `Generate` wants next, and where releasing is done. The list is
   * refreshed too, so the row behind them is not left claiming the report
   * is still missing if they come back.
   *
   * A 503 is the renderer being absent rather than the request being wrong,
   * and `renderFailure` is what already draws that line.
   */
  async function generate(): Promise<void> {
    setBusy(true);
    try {
      const detail = await apiData<ReportDetail>(`/api/v1/orders/${row.orderId}/report`, {
        method: "POST",
      });
      // "Generated" is not "released": the document has not gone anywhere
      // yet, and the toast says so (docs/DESIGN.md §46).
      toast.success("Report generated — it still has to be released", detail.report.reportNumber);
      onGenerated();
      router.push(`/reports/${detail.report.id}`);
    } catch (caught) {
      const failure = renderFailure(caught, "Could not generate a report for this registration.");
      toast.error(failure.title, failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="flex items-center justify-end gap-xs">
      {action === null ? null : action.kind === "generate" ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          loading={busy}
          loadingLabel="Generating…"
          onClick={() => void generate()}
          className="text-primary"
        >
          {action.label}
        </Button>
      ) : (
        <Link
          href={action.href ?? ""}
          className="rounded-md px-sm py-xs text-small font-medium text-primary hover:bg-primary-soft/50"
        >
          {action.label}
        </Link>
      )}

      {target === null ? null : (
        <Link
          href={target}
          className="rounded-md px-sm py-xs text-small text-ink-secondary hover:bg-surface-subtle hover:text-ink"
        >
          View
        </Link>
      )}

      <Menu
        label={`More actions for ${row.orderNumber}`}
        trigger={<MoreHorizontal aria-hidden="true" className="size-4" />}
      >
        <MenuLabel>{row.orderNumber}</MenuLabel>
        {/* No "Open the order": those screens are out of the operational
            path (§V), and everything this menu used to reach through one is
            reachable directly. */}
        {row.patient === null ? null : (
          <MenuLink href={`/patients/${row.patient.id}`}>Open the patient</MenuLink>
        )}

        {row.report === null ? null : (
          <>
            <MenuSeparator />
            <MenuLabel>{row.report.reportNumber}</MenuLabel>
            <MenuLink href={`/reports/${row.report.id}`}>Open the report</MenuLink>
          </>
        )}
      </Menu>
    </span>
  );
}
