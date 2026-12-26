"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BarChart3,
  Eye,
  FileText,
  Flag,
  MoreHorizontal,
  Phone,
  RefreshCw,
  Send,
  Stethoscope,
} from "lucide-react";

import { apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useToast } from "@/lib/use-toast";
import { useUrlFilters } from "@/lib/use-url-filter";
import { useMediaQuery } from "@/lib/use-media-query";
import { ageInYears, elapsedSince, formatDate, formatShortDateTime, todayIso } from "@/lib/format";
import { mediaQuery } from "@/styles/breakpoints";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { FilterCard, FilterSearch, FilterSelect } from "@/components/ui/filter-card";
import { IconLink, ROW_ACTION } from "@/components/ui/icon-link";
import { IconButton } from "@/components/ui/icon-button";
import { Menu, MenuLabel, MenuLink, MenuSeparator } from "@/components/ui/menu";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { TableSkeleton } from "@/components/ui/skeleton";
import { Tabs } from "@/components/ui/tabs";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/status-badge";
import { useCatalogueOptions } from "@/features/master-data/use-catalogue-options";
import { PRIORITY_LABEL } from "@/features/orders/types";
import { PatientHoverLink } from "@/features/patients/patient-link";
import { renderFailure } from "@/features/reports/types";
import type { ReportDetail } from "@/features/reports/types";
import { resultHref } from "@/features/results/types";
import { DateNavigator } from "./date-navigator";
import { StatsPanel } from "./stats-panel";
import { useLatestRegistration } from "./use-latest-registration";
import { useRegisterSummary } from "./use-register-summary";
import {
  ageSex,
  deliveryFrom,
  nextAction,
  priorityFrom,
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
 * - **The patient is a name**, with their age, code and number in the card
 *   it shows on hover, as on the bills list. A row was four lines tall.
 *   The row's menu still calls them, for a keyboard or a touch screen.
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
  const { branchId, canChoose, selected } = useBranch();
  const doctors = useCatalogueOptions("doctors");
  const phone = useMediaQuery(mediaQuery.mobile);
  // Beside the rail, a small laptop has room for the actions or the referrer.
  const narrow = useMediaQuery("(max-width: 1279px)");

  const today = todayIso();
  const [{ from, to, stage, sort, priority, doctorId, delivery }, setFilters] = useUrlFilters({
    from: (raw: string | null) => raw ?? today,
    to: (raw: string | null) => raw ?? today,
    stage: stageFrom,
    sort: sortFrom,
    priority: priorityFrom,
    doctorId: (raw: string | null) => raw ?? "",
    delivery: deliveryFrom,
  });

  const [showStats, setShowStats] = useState(false);
  /** Bumped with the list, so the tab counts follow a generated report. */
  const [changes, setChanges] = useState(0);

  /** What narrows the list *and* its counts. The stage narrows only the list. */
  const narrowing = {
    from,
    to,
    branchId: branchFilter(branchId),
    priority: priority || undefined,
    doctorId: doctorId || undefined,
    delivery: delivery || undefined,
  };

  const list = usePaginatedList<RegisterRow>(
    "report-register",
    { ...narrowing, stage, sort },
    { urlState: true },
  );

  // The search the list has committed, not the one being typed: the counts
  // have to describe the rows beneath them.
  const search = useSearchParams().get("search") ?? "";
  const summary = useRegisterSummary({ ...narrowing, search, token: changes });

  function refresh(): void {
    list.reload();
    setChanges((count) => count + 1);
  }

  const narrowed = priority !== "" || doctorId !== "" || delivery !== "";

  /**
   * Where the work is, when this day has none.
   *
   * Asked only once the list has come back empty on `ALL`, so an ordinary
   * day costs nothing. See `useLatestRegistration` for why the register
   * keeps opening on today rather than widening to match the bills screen.
   */
  const latest = useLatestRegistration({
    enabled: !list.loading && !list.error && !narrowed && list.rows.length === 0 && stage === "ALL",
    to,
    branchId: branchFilter(branchId),
    search,
  });

  if (!can("report:read")) {
    return (
      <Alert tone="info" title="No access to the register">
        You do not have permission to read reports. An administrator can grant it.
      </Alert>
    );
  }

  /** The day stays: it is what is being read, not a way of narrowing it. */
  function clearFilters(): void {
    list.setSearch("");
    setFilters({ priority: "", doctorId: "", delivery: "" });
  }

  const single = from === to;
  /** Whose branch a row is matters only while several are on one list. */
  const showBranch = canChoose && selected === null;
  const heading = single
    ? from === today
      ? "Reports for today"
      : `Reports for ${formatDate(from)}`
    : "Reports";

  const columns: readonly Column<RegisterRow>[] = [
    {
      key: "reg",
      header: "Reg. no.",
      render: (row) => <RegCell row={row} showBranch={showBranch} />,
    },
    {
      key: "registered",
      header: "Registered",
      render: (row) => <RegisteredCell row={row} single={single} />,
    },
    {
      key: "patient",
      header: "Patient",
      render: (row) =>
        row.patient === null ? (
          <span className="text-ink-muted">—</span>
        ) : (
          <PatientHoverLink patient={row.patient} />
        ),
    },
    ...(narrow
      ? []
      : [
          {
            key: "doctor",
            header: "Referred by",
            // "Self" rather than an em dash: a walk-in with no referrer is a fact
            // about the visit, not a missing value.
            render: (row: RegisterRow) => (
              <span className="text-small text-ink-secondary">{row.doctor?.name ?? "Self"}</span>
            ),
          },
        ]),
    {
      key: "tests",
      header: "Tests",
      render: (row) => <TestsCell row={row} />,
    },
    {
      key: "stage",
      header: "Status",
      render: (row) => <StageCell row={row} />,
    },
    {
      key: "actions",
      header: "Actions",
      render: (row) => <RowActions row={row} onGenerated={refresh} />,
    },
  ];

  const emptyState =
    narrowed || (search !== "" && stage === "ALL" && latest.day === null) ? (
      <EmptyState
        icon={<FileText aria-hidden="true" className="size-5" />}
        title="No registrations match these filters."
        action={
          <Button type="button" size="sm" onClick={clearFilters}>
            Clear filters
          </Button>
        }
      />
    ) : (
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
    );

  return (
    <div className="flex flex-col gap-lg">
      <PageHeader
        title={heading}
        description="Every registration, and what each is waiting on."
        action={
          <>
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
              onClick={refresh}
            />
          </>
        }
      />

      <FilterCard onClear={narrowed ? clearFilters : undefined}>
        <FilterSearch
          label="Search reports"
          placeholder="Reg. no., name or phone"
          value={list.search}
          onChange={(event) => list.setSearch(event.target.value)}
          onClear={() => list.setSearch("")}
        />

        <DateNavigator from={from} to={to} onChange={setFilters} />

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
        </FilterSelect>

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

        <FilterSelect
          label="Delivery"
          icon={<Send className="size-3.5" />}
          active={delivery !== ""}
          value={delivery}
          onChange={(event) =>
            // Only a released report can be unsent, so a tab holding none of
            // them would answer with an empty list.
            setFilters({ delivery: deliveryFrom(event.target.value), stage: "ALL" })
          }
        >
          <option value="">Any</option>
          <option value="UNSENT">Not sent yet</option>
        </FilterSelect>
      </FilterCard>

      {/* Zeroes are shown here, unlike the rail's badges. The difference is
          what a `0` means: the rail omits a figure it *cannot see*, while
          this one has been counted and really is none. A stage silently
          missing from the row would make two days impossible to compare. */}
      <div className="flex flex-wrap items-center gap-md">
        <Tabs<StageFilter>
          label="Reporting stage"
          className="min-w-0 flex-1 max-tablet:basis-full"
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
        <label className="flex items-center gap-xs text-small text-ink-muted">
          Sort
          <Select
            aria-label="Sort order"
            value={sort}
            onChange={(event) => setFilters({ sort: event.target.value as RegisterSort })}
            className="h-[32px] rounded-md border border-border bg-surface px-sm text-small text-ink hover:border-border-strong"
          >
            <option value="URGENT">Urgent first</option>
            <option value="OLDEST">Oldest first</option>
            <option value="NEWEST">Newest first</option>
          </Select>
        </label>
      </div>

      {showStats && summary ? (
        <StatsPanel summary={summary} onPick={(next) => setFilters({ stage: next })} />
      ) : null}

      {list.error ? (
        // In place of the list, never above it: an empty table under an error
        // reads as a day with no work.
        <Alert
          tone="error"
          title="Could not load the reports"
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
              <TableSkeleton columns={2} label="Loading the register" />
            ) : list.rows.length === 0 ? (
              <div className="rounded-xl border border-border bg-surface px-lg py-huge">
                {emptyState}
              </div>
            ) : (
              <ul aria-label="Reporting register" className="flex flex-col gap-md">
                {list.rows.map((row) => (
                  <RegisterCard
                    key={row.orderId}
                    row={row}
                    single={single}
                    showBranch={showBranch}
                    onGenerated={refresh}
                  />
                ))}
              </ul>
            )
          ) : (
            <DataTable
              columns={columns}
              rows={list.rows}
              rowKey={(row) => row.orderId}
              // Empty for a registration with nowhere to go — `DataTable`
              // treats a falsy href as "this row does not navigate".
              rowHref={(row) => entryTarget(row) ?? ""}
              density="compact"
              // A second reading of what the row already says in words
              // (docs/DESIGN.md §6). A shadow, because a border on the row
              // pushes the header out of line with it.
              rowClassName={(row) =>
                row.stage === "AMENDED"
                  ? "[&>td:first-child]:shadow-[inset_3px_0_0_var(--color-error)]"
                  : row.priority === "STAT"
                    ? "[&>td:first-child]:shadow-[inset_3px_0_0_var(--color-warning)]"
                    : row.priority === "URGENT"
                      ? "[&>td:first-child]:shadow-[inset_3px_0_0_var(--color-warning-fill)]"
                      : ""
              }
              caption="Reporting register"
              loading={list.loading}
              loadingLabel="Loading the register"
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

/** The number, and only the exceptions marked beneath it. */
function RegCell({ row, showBranch }: { row: RegisterRow; showBranch: boolean }) {
  const target = entryTarget(row);

  return (
    <span className="flex flex-col items-start gap-xs">
      {/* The row's own destination, which is the document or the first test's
          sheet — never the order screen (§V). It is also the real link
          `rowHref` requires the row to contain, so a keyboard reaches by Tab
          what a mouse reaches by clicking anywhere. */}
      {target === null ? (
        <span className="font-mono text-small text-ink">{row.orderNumber}</span>
      ) : (
        <Link href={target} className="font-mono text-small text-primary hover:underline">
          {row.orderNumber}
        </Link>
      )}
      {(showBranch && row.branch.code) || row.priority !== "ROUTINE" ? (
        <span className="flex items-center gap-xs">
          {showBranch && row.branch.code ? (
            <span
              className="font-mono text-caption text-ink-muted"
              title={row.branch.name ?? undefined}
            >
              {row.branch.code}
            </span>
          ) : null}
          {/* A badge on every row would make the urgent ones invisible. Said in
          words, never by tint alone (docs/DESIGN.md §6). */}
          {row.priority === "ROUTINE" ? null : (
            <StatusBadge tone="verification" size="sm">
              {PRIORITY_LABEL[row.priority]}
            </StatusBadge>
          )}
        </span>
      ) : null}
    </span>
  );
}

/** When, and how long ago. A window of several days has to say which day. */
function RegisteredCell({ row, single }: { row: RegisterRow; single: boolean }) {
  return (
    <span className="flex flex-col whitespace-nowrap">
      <span className="text-small text-ink-secondary" data-numeric>
        {single
          ? TIME_FORMAT.format(new Date(row.registeredAt))
          : formatShortDateTime(row.registeredAt)}
      </span>
      <span className="text-caption text-ink-muted" data-numeric>
        {elapsedSince(row.registeredAt)} ago
      </span>
    </span>
  );
}

/**
 * What was ordered on one line, and how much of it is reported.
 *
 * The full list is on the title. The bar repeats the figure beside it and is
 * hidden from assistive technology.
 */
function TestsCell({ row }: { row: RegisterRow }) {
  const names = row.items.map((item) => item.name).join(", ");
  const { reported, total } = row.lines;

  if (names === "") {
    // An order of packages only, or one whose every line was withdrawn.
    return <span className="text-small text-ink-muted">No test lines</span>;
  }

  return (
    <span className="flex w-32 max-tablet:w-full flex-col min-[1280px]:w-auto min-[1280px]:max-w-56 gap-xs">
      <span className="truncate text-small text-ink" title={names}>
        {names}
      </span>
      <span className="flex items-center gap-sm text-caption whitespace-nowrap text-ink-muted">
        <span
          aria-hidden="true"
          className="h-1 w-10 overflow-hidden min-[1280px]:w-16 rounded-pill bg-border"
        >
          <span
            className="block h-full rounded-pill bg-status-completed-fg"
            style={{ width: `${String(total === 0 ? 0 : (reported / total) * 100)}%` }}
          />
        </span>
        <span data-numeric>
          {reported}/{total} reported
        </span>
      </span>
    </span>
  );
}

function StageCell({ row }: { row: RegisterRow }) {
  return (
    <span className="flex flex-col items-start gap-xs">
      <StatusBadge tone={STAGE_TONE[row.stage]} size="sm">
        {STAGE_LABEL[row.stage]}
      </StatusBadge>
      <StageSignal row={row} />
    </span>
  );
}

/** One registration on a phone, where the table hides its last columns. */
function RegisterCard({
  row,
  single,
  showBranch,
  onGenerated,
}: {
  row: RegisterRow;
  single: boolean;
  showBranch: boolean;
  onGenerated: () => void;
}) {
  return (
    <li className="flex flex-col gap-md rounded-xl border border-border bg-surface p-lg">
      <div className="flex items-start justify-between gap-md">
        <RegCell row={row} showBranch={showBranch} />
        <RegisteredCell row={row} single={single} />
      </div>
      {row.patient === null ? null : (
        <div className="flex flex-wrap items-baseline justify-between gap-x-md gap-y-xs">
          <Link href={`/patients/${row.patient.id}`} className="font-semibold text-ink">
            {row.patient.name}
          </Link>
          <span className="text-small text-ink-muted" data-numeric>
            {ageSex(row.patient, ageInYears(row.patient.dateOfBirth))}
          </span>
        </div>
      )}
      <TestsCell row={row} />
      <div className="flex flex-wrap items-center justify-between gap-md border-t border-border pt-md">
        <StageCell row={row} />
        <RowActions row={row} onGenerated={onGenerated} />
      </div>
    </li>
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
      <span className="text-caption font-semibold text-error">Patient has the old report</span>
    );
  }

  if (row.stage === "SIGNED_OFF" && row.report !== null && !row.report.delivered) {
    return <span className="text-caption text-ink-muted">Not sent yet</span>;
  }

  if (row.stage === "FINAL" && row.report === null) {
    return <span className="text-caption text-ink-muted">Not generated yet</span>;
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
 * The next step, an eye where there is something else to see, and the rest
 * behind a menu.
 *
 * The first is whatever this row is actually waiting for, and it is omitted —
 * never disabled — when this caller may not do it. The eye is left out when
 * the step already opens the same screen, which is most rows: two controls
 * going to one place is what made this column hard to read.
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
    <span className="flex items-center gap-xs">
      {action === null ? null : action.kind === "generate" ? (
        <button
          type="button"
          disabled={busy}
          aria-busy={busy}
          onClick={() => void generate()}
          className={ROW_ACTION}
        >
          {busy ? "Generating…" : action.label}
        </button>
      ) : (
        <Link href={action.href ?? ""} className={ROW_ACTION}>
          {action.label}
        </Link>
      )}

      {target === null || action?.href === target ? null : (
        <IconLink
          href={target}
          label={row.report === null ? "View results" : "View report"}
          icon={<Eye aria-hidden="true" className="size-4" />}
        />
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
          <>
            {row.patient.phone ? (
              <MenuLink href={`tel:${row.patient.phone}`}>
                <Phone aria-hidden="true" className="size-4 text-ink-muted" />
                Call {row.patient.phone}
              </MenuLink>
            ) : null}
            <MenuLink href={`/patients/${row.patient.id}`}>Open the patient</MenuLink>
          </>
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
