"use client";

import { Fragment, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronRight, Eye, FileSpreadsheet, MoreHorizontal, Printer, Search } from "lucide-react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useUrlFilters } from "@/lib/use-url-filter";
import { useToast } from "@/lib/use-toast";
import { formatDate, formatDateTime, formatShortDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/data-table";
import { DateRange } from "@/components/ui/date-range";
import { FILTER_CONTROL, FilterBar, FilterChip } from "@/components/ui/filter-bar";
import { IconAction, IconLink } from "@/components/ui/icon-link";
import { Menu, MenuItem } from "@/components/ui/menu";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { TableSkeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/status-badge";
import { useCatalogueOptions } from "@/features/master-data/use-catalogue-options";
import { PatientLink } from "@/features/patients/patient-link";
import { PaymentForm } from "@/features/billing/payment-form";
import { useBillSummary } from "@/features/billing/use-bill-summary";
import type { BillSummary } from "@/features/billing/use-bill-summary";
import { usePrintBill } from "@/features/billing/use-print-bill";
import { isOutstanding } from "@/features/billing/types";
import type { Invoice } from "@/features/billing/types";
import type { Order } from "@/features/orders/types";

/** `YYYY-MM-DD`, as the API's date filters want it. */
function isoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${String(date.getFullYear())}-${month}-${day}`;
}

function today(): string {
  return isoDate(new Date());
}

function daysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return isoDate(date);
}

/** The window this screen opens on — unlike Billing, which opens unbounded
 * (an unpaid invoice from last month must not be hidden), this is a ledger
 * of what came in, and "the last week" is the question it defaults to. */
const DEFAULT_FROM = (): string => daysAgo(6);
const DEFAULT_TO = (): string => today();

type DurationPreset = "today" | "7d" | "30d" | "custom";

function presetRange(preset: Exclude<DurationPreset, "custom">): { from: string; to: string } {
  const to = today();
  if (preset === "today") return { from: to, to };
  return { from: daysAgo(preset === "7d" ? 6 : 29), to };
}

/** Which preset, if any, the current bounds happen to match. */
function presetFor(from: string, to: string): DurationPreset {
  if (to !== today()) return "custom";
  if (from === today()) return "today";
  if (from === daysAgo(6)) return "7d";
  if (from === daysAgo(29)) return "30d";
  return "custom";
}

const DURATION_SEGMENTS: readonly { value: DurationPreset; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "custom", label: "Custom" },
];

/** A window as the chip says it, including one left open at either end. */
function windowLabel(from: string, to: string): string {
  if (from === "" && to === "") return "Any date";
  if (from === "") return `Up to ${formatDate(to)}`;
  if (to === "") return `From ${formatDate(from)}`;
  return from === to ? formatDate(from) : `${formatDate(from)} – ${formatDate(to)}`;
}

const textParam = (raw: string | null): string => raw ?? "";
const flagParam = (raw: string | null): "1" | "" => (raw === "1" ? "1" : "");

type BillStatus = "ALL" | "OUTSTANDING" | "CANCELLED";

const STATUS_SEGMENTS: readonly { value: BillStatus; label: string }[] = [
  { value: "ALL", label: "All" },
  { value: "OUTSTANDING", label: "Has due" },
  { value: "CANCELLED", label: "Cancelled" },
];

/** The URL keeps its two original flags, so existing links still resolve;
 * they are two readings of the one `status` axis the server exposes. */
function statusFor(hasDue: string, cancelled: string): BillStatus {
  if (cancelled === "1") return "CANCELLED";
  if (hasDue === "1") return "OUTSTANDING";
  return "ALL";
}

/** The API's zero. Compared as text: no money is parsed here. */
const ZERO = "0.00";

const HEAD_CELL =
  "border-b border-border bg-surface-subtle px-md py-md text-caption font-semibold " +
  "whitespace-nowrap text-ink-secondary";
const CELL = "px-md py-md align-middle";

/**
 * All bills — a ledger view of invoices, alongside the existing Billing
 * screen (hidden from the rail for now, see HIDDEN_PAGES.md at the repo
 * root). Same data, same `billing:read` gate; this one opens on the last
 * week rather than on what is owed, and reads wider: reg. no., referrer,
 * received and due. There is no status column, because "due" already says
 * whether a bill is settled, and no total: it is the other two added up, and
 * is stated with any discount when the row is expanded.
 *
 * "Reg. no." is the order number, as it is on the reporting register: one
 * per registration. The patient's own code is the same on every visit, so it
 * is in the card their name shows on hover instead.
 * "Referred by" is the visit's doctor, newly joined in here
 * (`BillingService.invoiceQuery`) because an invoice has none of its own.
 *
 * The branch is the header's selector and is not repeated here
 * (`docs/DESIGN.md` §15), and there is no control for a collection agent
 * because nothing in this system records one.
 */
export default function BillsPage() {
  const { can } = useAuth();
  const toast = useToast();
  const { branchId } = useBranch();
  const doctors = useCatalogueOptions("doctors");

  const [{ from, to, doctorId, hasDue, cancelled }, setFilters] = useUrlFilters({
    from: (raw) => raw ?? DEFAULT_FROM(),
    to: (raw) => raw ?? DEFAULT_TO(),
    doctorId: textParam,
    hasDue: flagParam,
    cancelled: flagParam,
  });

  const status = statusFor(hasDue, cancelled);

  const filters = {
    status,
    branchId: branchFilter(branchId),
    from,
    to,
    doctorId: doctorId || undefined,
  };
  const list = usePaginatedList<Invoice>("invoices", filters, { urlState: true });

  /** Bumped with the list, so the totals follow a payment or a cancellation. */
  const [changes, setChanges] = useState(0);
  // The search the list has committed, not the one being typed: the figures
  // have to describe the rows beneath them.
  const search = useSearchParams().get("search") ?? undefined;
  const summary = useBillSummary({ ...filters, search }, changes);

  function refresh(): void {
    list.reload();
    setChanges((count) => count + 1);
  }

  const [collecting, setCollecting] = useState<Invoice | null>(null);
  const printing = usePrintBill();

  /** "Custom" was chosen while the window still matches a preset — there is
   * nothing to put on the URL until a date moves. */
  const [customOpen, setCustomOpen] = useState(false);
  const duration = customOpen ? "custom" : presetFor(from, to);

  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [orderCache, setOrderCache] = useState<Record<string, Order | "loading" | "error">>({});

  function toggleExpand(row: Invoice): void {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(row.id)) next.delete(row.id);
      else next.add(row.id);
      return next;
    });

    const orderId = row.order?.id;
    if (!orderId || orderCache[orderId] !== undefined) return;

    setOrderCache((previous) => ({ ...previous, [orderId]: "loading" }));
    apiData<Order>(`/api/v1/orders/${orderId}`)
      .then((order) => setOrderCache((previous) => ({ ...previous, [orderId]: order })))
      .catch(() => setOrderCache((previous) => ({ ...previous, [orderId]: "error" })));
  }

  const [cancelling, setCancelling] = useState<Invoice | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  async function confirmCancel(): Promise<void> {
    const invoice = cancelling;
    if (!invoice) return;

    setCancelBusy(true);
    setCancelError(null);
    try {
      await apiData(`/api/v1/invoices/${invoice.id}/cancel`, { method: "POST" });
      toast.success("Invoice cancelled", invoice.invoiceNumber);
      setCancelling(null);
      refresh();
    } catch (caught) {
      setCancelError(caught instanceof ApiError ? caught.message : "That did not work. Try again.");
    } finally {
      setCancelBusy(false);
    }
  }

  if (!can("billing:read")) {
    return (
      <Alert tone="info" title="No access to bills">
        You do not have permission to view bills. An administrator can grant it.
      </Alert>
    );
  }

  function clearFilters(): void {
    setCustomOpen(false);
    list.setSearch("");
    setFilters({ from: DEFAULT_FROM(), to: DEFAULT_TO(), doctorId: "", hasDue: "", cancelled: "" });
  }

  const dated = from !== DEFAULT_FROM() || to !== DEFAULT_TO();
  const narrowed = dated || doctorId !== "" || status !== "ALL";

  return (
    <>
      {printing.copy}
      <div className="no-print flex flex-col gap-xl">
        <PageHeader
          title="All bills"
          description="Every invoice raised at the branches you work in."
          action={
            <div className="flex flex-wrap items-center gap-sm">
              <ExportPlaceholder />
              {can("order:read") ? (
                <Link href="/orders">
                  <Button
                    type="button"
                    variant="primary"
                    icon={<Search aria-hidden="true" className="size-4" />}
                  >
                    Find an order to bill
                  </Button>
                </Link>
              ) : null}
            </div>
          }
        />

        <FilterBar
          search={
            <SearchInput
              label="Search bills"
              placeholder="Reg. no., name or phone…"
              value={list.search}
              onChange={(event) => list.setSearch(event.target.value)}
              onClear={() => list.setSearch("")}
            />
          }
          chips={
            narrowed ? (
              <>
                {dated ? (
                  <FilterChip
                    label="Billed"
                    value={windowLabel(from, to)}
                    onRemove={() => {
                      setCustomOpen(false);
                      setFilters({ from: DEFAULT_FROM(), to: DEFAULT_TO() });
                    }}
                  />
                ) : null}
                {status === "ALL" ? null : (
                  <FilterChip
                    label="Status"
                    value={status === "CANCELLED" ? "Cancelled" : "Has due"}
                    onRemove={() => setFilters({ hasDue: "", cancelled: "" })}
                  />
                )}
                {doctorId === "" ? null : (
                  <FilterChip
                    label="Referred by"
                    value={doctors.find((doctor) => doctor.value === doctorId)?.label ?? "…"}
                    onRemove={() => setFilters({ doctorId: "" })}
                  />
                )}
                <Button type="button" size="sm" variant="ghost" onClick={clearFilters}>
                  Clear all
                </Button>
              </>
            ) : undefined
          }
        >
          <SegmentedControl<DurationPreset>
            label="Billed"
            value={duration}
            segments={DURATION_SEGMENTS}
            onChange={(next) => {
              setCustomOpen(next === "custom");
              if (next !== "custom") setFilters(presetRange(next));
            }}
          />

          <SegmentedControl<BillStatus>
            label="Status"
            value={status}
            segments={STATUS_SEGMENTS}
            onChange={(next) =>
              setFilters({
                hasDue: next === "OUTSTANDING" ? "1" : "",
                cancelled: next === "CANCELLED" ? "1" : "",
              })
            }
          />

          {/* The unset option names the filter, so the control says what it
            narrows without a label above it breaking the row's line. */}
          <select
            aria-label="Referred by"
            className={`${FILTER_CONTROL} w-full tablet:w-52`}
            value={doctorId}
            onChange={(event) => setFilters({ doctorId: event.target.value })}
          >
            <option value="">Referred by anyone</option>
            {doctors.map((doctor) => (
              <option key={doctor.value} value={doctor.value}>
                {doctor.label}
              </option>
            ))}
          </select>

          {duration === "custom" ? (
            <DateRange
              label="Billed between"
              from={from}
              to={to}
              onChange={(range) => {
                // Stay open while a date is being edited, even when the
                // window passes through one that matches a preset.
                setCustomOpen(true);
                setFilters(range);
              }}
            />
          ) : null}
        </FilterBar>

        {/* Cancelled bills add up to nothing, so there is nothing to state. */}
        {list.error || status === "CANCELLED" ? null : <BillTotals summary={summary} />}

        {list.error ? (
          <Alert
            tone="error"
            title="Could not load the bills"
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
            <BillsTable
              rows={list.rows}
              loading={list.loading}
              expanded={expanded}
              orderCache={orderCache}
              onToggleExpand={toggleExpand}
              onCancel={setCancelling}
              onCollect={setCollecting}
              onPrint={printing.print}
              printingId={printing.busyId}
              can={can}
              emptyState={
                narrowed || search ? (
                  <EmptyState
                    title="No bills match these filters."
                    action={
                      <Button type="button" size="sm" onClick={clearFilters}>
                        Clear filters
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState
                    title="No bills in the last 7 days."
                    description="An invoice is raised from an order."
                    action={
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setFilters({ from: "", to: "" })}
                      >
                        Show bills from any date
                      </Button>
                    }
                  />
                )
              }
            />

            <Pagination
              page={list.meta.page ?? 1}
              pageSize={list.meta.pageSize ?? 25}
              total={list.meta.total ?? 0}
              onPageChange={list.setPage}
            />
          </>
        )}

        {collecting ? (
          <PaymentForm
            open
            invoice={collecting}
            onClose={() => setCollecting(null)}
            onRecorded={(payment) => {
              setCollecting(null);
              toast.success(
                "Payment recorded",
                `${formatMoney(payment.amount)} · ${payment.paymentNumber}`,
              );
              // The new balance is read back from the server, never worked out here.
              refresh();
            }}
          />
        ) : null}

        <ConfirmDialog
          open={cancelling !== null}
          title="Cancel this invoice?"
          consequence={
            <>
              The invoice is withdrawn and the order it bills becomes editable again. Nothing has
              been received against it, so no money is affected.
            </>
          }
          confirmLabel="Cancel invoice"
          cancelLabel="Keep it"
          tone="destructive"
          busy={cancelBusy}
          busyLabel="Cancelling…"
          error={cancelError}
          onClose={() => {
            setCancelling(null);
            setCancelError(null);
          }}
          onConfirm={() => void confirmCancel()}
        >
          {cancelling ? (
            <p className="text-small text-ink-secondary">
              <span className="font-mono">{cancelling.invoiceNumber}</span>
              {" · "}
              <span data-numeric>{formatMoney(cancelling.total)}</span>
            </p>
          ) : null}
        </ConfirmDialog>
      </div>
    </>
  );
}

/**
 * TODO: export the filtered bills to Excel, for the accountant.
 *
 * A reminder only, and only in development: there is nothing behind it, so
 * a laboratory must never see it (`docs/DESIGN.md` §15).
 */
function ExportPlaceholder() {
  if (process.env.NODE_ENV !== "development") return null;

  return (
    <Button
      type="button"
      disabled
      title="Not built yet. Shown in development only."
      icon={<FileSpreadsheet aria-hidden="true" className="size-4" />}
    >
      Export to Excel (dev)
    </Button>
  );
}

/**
 * Billed, received and due over every bill the filters match, not just the
 * page on screen. A dash while the figures are being added up.
 */
function BillTotals({ summary }: { summary: BillSummary | undefined }) {
  const figures = [
    {
      label: "Billed",
      value: summary?.billed,
      note: summary ? `${String(summary.count)} ${summary.count === 1 ? "bill" : "bills"}` : "",
      tone: "text-ink",
    },
    {
      label: "Received",
      value: summary?.received,
      note: "against these bills",
      tone: "text-success",
    },
    { label: "Due", value: summary?.due, note: "still to collect", tone: "text-amount-due" },
  ];

  return (
    <dl
      aria-label="Totals for these bills"
      aria-busy={summary === undefined}
      className="grid grid-cols-1 divide-y divide-border rounded-xl border border-border bg-surface tablet:grid-cols-3 tablet:divide-x tablet:divide-y-0"
    >
      {figures.map((figure) => (
        <div key={figure.label} className="flex flex-col gap-xs px-lg py-md">
          <dt className="text-caption text-ink-muted">{figure.label}</dt>
          <dd className="flex flex-wrap items-baseline gap-x-sm">
            <span className={`text-card-title ${figure.tone}`} data-numeric>
              {figure.value === undefined ? "—" : formatMoney(figure.value)}
            </span>
            <span className="text-caption text-ink-muted">{figure.note}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function BillsTable({
  rows,
  loading,
  expanded,
  orderCache,
  onToggleExpand,
  onCancel,
  onCollect,
  onPrint,
  printingId,
  can,
  emptyState,
}: {
  rows: readonly Invoice[];
  loading: boolean;
  expanded: ReadonlySet<string>;
  orderCache: Record<string, Order | "loading" | "error">;
  onToggleExpand: (row: Invoice) => void;
  onCancel: (row: Invoice) => void;
  onCollect: (row: Invoice) => void;
  onPrint: (invoiceId: string) => void;
  printingId: string | null;
  emptyState: ReactNode;
  can: (permission: string) => boolean;
}) {
  if (loading) return <TableSkeleton columns={8} label="Loading bills" />;

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-surface px-xxl py-huge">{emptyState}</div>
    );
  }

  return (
    <div className="isolate overflow-auto rounded-xl border border-border bg-surface">
      <table className="w-full border-collapse text-body">
        <caption className="sr-only-label">Bills at the branches you work in</caption>
        <thead>
          <tr className="text-left">
            <th scope="col" className="w-10 border-b border-border bg-surface-subtle" />
            <th scope="col" className={HEAD_CELL}>
              Reg. no.
            </th>
            <th scope="col" className={HEAD_CELL}>
              Date
            </th>
            <th scope="col" className={HEAD_CELL}>
              Patient
            </th>
            <th scope="col" className={HEAD_CELL}>
              Referred by
            </th>
            <th scope="col" className={`${HEAD_CELL} text-right`}>
              Received
            </th>
            <th scope="col" className={`${HEAD_CELL} text-right`}>
              Due
            </th>
            <th scope="col" className={HEAD_CELL}>
              Actions
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const isOpen = expanded.has(row.id);
            const cancellable =
              can("billing:create") && row.status !== "CANCELLED" && row.paidAmount === "0.00";

            return (
              <Fragment key={row.id}>
                <tr className="border-b border-border last:border-b-0 hover:bg-surface-subtle">
                  <td className="px-sm py-md align-middle">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-label={
                        isOpen ? "Collapse the bill's line items" : "Expand the bill's line items"
                      }
                      onClick={() => onToggleExpand(row)}
                      className="rounded-sm p-xs text-ink-secondary transition-colors duration-fast hover:bg-surface-subtle hover:text-ink"
                    >
                      <ChevronRight
                        aria-hidden="true"
                        className={`size-4 transition-transform duration-fast ${isOpen ? "rotate-90" : ""}`}
                      />
                    </button>
                  </td>
                  <td className={CELL}>
                    <span className="font-mono text-caption whitespace-nowrap text-ink-secondary">
                      {row.order?.orderNumber ?? "—"}
                    </span>
                  </td>
                  <td className={CELL}>
                    <span
                      className="text-small whitespace-nowrap text-ink-secondary"
                      title={formatDateTime(row.createdAt)}
                    >
                      {formatShortDateTime(row.createdAt)}
                    </span>
                  </td>
                  <td className={CELL}>
                    {row.order?.patient ? (
                      <PatientLink patient={row.order.patient} />
                    ) : (
                      <span className="text-ink-muted">—</span>
                    )}
                  </td>
                  <td className={CELL}>
                    <span className="text-ink-secondary">
                      {row.order?.visit?.doctor?.name ?? "Self"}
                    </span>
                  </td>
                  <td className={`${CELL} text-right`}>
                    <Amount
                      value={row.paidAmount}
                      tone={row.paidAmount === ZERO ? "none" : "received"}
                    />
                  </td>
                  <td className={`${CELL} text-right`}>
                    {/* A cancelled bill still carries a balance figure, and
                        nobody owes it — so it says so rather than showing one. */}
                    {row.status === "CANCELLED" ? (
                      <StatusBadge tone="cancelled" size="sm">
                        Cancelled
                      </StatusBadge>
                    ) : (
                      <Amount
                        value={row.balanceAmount}
                        tone={isOutstanding(row) ? "due" : "none"}
                      />
                    )}
                  </td>
                  <td className={CELL}>
                    <div className="flex items-center gap-xs">
                      <IconLink
                        href={`/billing/${row.id}`}
                        label="View bill"
                        icon={<Eye aria-hidden="true" className="size-4" />}
                      />
                      <IconAction
                        label="Print bill"
                        icon={<Printer aria-hidden="true" className="size-4" />}
                        disabled={printingId === row.id}
                        onClick={() => onPrint(row.id)}
                      />
                      {can("payment:create") && isOutstanding(row) ? (
                        <Button
                          type="button"
                          size="sm"
                          className="h-[28px]!"
                          aria-label={`Collect payment for ${row.invoiceNumber}`}
                          onClick={() => onCollect(row)}
                        >
                          Collect
                        </Button>
                      ) : null}
                      {cancellable ? (
                        <Menu
                          trigger={<MoreHorizontal aria-hidden="true" className="size-4" />}
                          label={`More actions for ${row.invoiceNumber}`}
                        >
                          <MenuItem tone="danger" onSelect={() => onCancel(row)}>
                            Cancel invoice…
                          </MenuItem>
                        </Menu>
                      ) : null}
                    </div>
                  </td>
                </tr>

                {isOpen ? (
                  <tr className="border-b border-border bg-surface-subtle/60 last:border-b-0">
                    <td colSpan={8} className="px-xl py-md">
                      <ExpandedOrder cache={row.order ? orderCache[row.order.id] : undefined} />
                      <p className="mt-sm flex items-center justify-between border-t border-border pt-sm text-small font-medium text-ink">
                        <span>
                          Total
                          {row.discount === ZERO ? null : (
                            <span className="ml-sm font-normal text-ink-muted">
                              after {formatMoney(row.discount)} off
                            </span>
                          )}
                        </span>
                        <span className="font-mono">{formatMoney(row.total)}</span>
                      </p>
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Money received in green, money still owed in yellow. The column heading
 * says which is which, so the colour is never the only signal
 * (`docs/DESIGN.md` §6); a zero is left plain so the coloured ones stand out.
 */
const AMOUNT_TONE = {
  received: "font-medium text-success",
  due: "font-medium text-amount-due",
  none: "text-ink-muted",
};

function Amount({ value, tone }: { value: string; tone: keyof typeof AMOUNT_TONE }) {
  return (
    <span data-numeric className={`whitespace-nowrap ${AMOUNT_TONE[tone]}`}>
      {formatMoney(value)}
    </span>
  );
}

/** A bill's line items, fetched once on first expand (`GET /orders/:id`). */
function ExpandedOrder({ cache }: { cache: Order | "loading" | "error" | undefined }) {
  if (cache === undefined || cache === "loading") {
    return <span className="text-small text-ink-muted">Loading the bill&rsquo;s line items…</span>;
  }
  if (cache === "error") {
    return <span className="text-small text-error">Could not load the line items.</span>;
  }
  if (cache.items.length === 0) {
    return <span className="text-small text-ink-muted">This order has no line items.</span>;
  }

  return (
    <ul className="flex flex-col gap-xs">
      {cache.items.map((item) => (
        <li key={item.id} className="flex items-center justify-between text-small">
          <span className="text-ink">{item.test?.name ?? item.package?.name ?? "—"}</span>
          <span className="font-mono text-ink-secondary">{formatMoney(item.netAmount)}</span>
        </li>
      ))}
    </ul>
  );
}
