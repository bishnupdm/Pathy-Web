"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { ChevronRight, MoreHorizontal, Phone, Search } from "lucide-react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { ALL_BRANCHES, branchFilter, useBranch } from "@/lib/branch-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useUrlFilters } from "@/lib/use-url-filter";
import { useToast } from "@/lib/use-toast";
import { formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/data-table";
import { DateRange } from "@/components/ui/date-range";
import { FILTER_CONTROL, FilterBar, FilterChip, FilterField } from "@/components/ui/filter-bar";
import { Menu, MenuItem } from "@/components/ui/menu";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { TableSkeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/status-badge";
import { useCatalogueOptions } from "@/features/master-data/use-catalogue-options";
import { patientName } from "@/features/patients/types";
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

const textParam = (raw: string | null): string => raw ?? "";
const flagParam = (raw: string | null): "1" | "" => (raw === "1" ? "1" : "");

/** "Has due" / "Cancelled" are two readings of the one `status` axis the
 * server already exposes — never both narrowed at once, so checking one
 * clears the other rather than asking for an empty intersection. */
function statusFor(hasDue: string, cancelled: string): "ALL" | "OUTSTANDING" | "CANCELLED" {
  if (cancelled === "1") return "CANCELLED";
  if (hasDue === "1") return "OUTSTANDING";
  return "ALL";
}

function dueTone(row: Invoice): "pending" | "completed" | "cancelled" {
  if (row.status === "CANCELLED") return "cancelled";
  return isOutstanding(row) ? "pending" : "completed";
}

function dueLabel(row: Invoice): string {
  if (row.status === "CANCELLED") return "Cancelled";
  return isOutstanding(row) ? "Has due" : "No due";
}

const HEAD_CELL =
  "border-b border-border bg-surface-subtle px-lg py-md text-caption font-semibold " +
  "whitespace-nowrap text-ink-secondary";
const CELL = "px-lg py-md align-middle";

/**
 * All bills — a ledger view of invoices, alongside the existing Billing
 * screen (hidden from the rail for now, see HIDDEN_PAGES.md at the repo
 * root). Same data, same `billing:read` gate; this one opens on the last
 * week rather than on what is owed, and reads wider: reg. no., referrer,
 * paid and discount sit beside the total rather than only the balance.
 *
 * "Reg. no." is the patient's own code (`patientCode`) — nothing new, just
 * the consumer-facing name for an identifier every other screen already
 * shows bare. "Referred by" is the visit's doctor, newly joined in here
 * (`BillingService.invoiceQuery`) because an invoice has none of its own.
 * "Sample collection agent" has no master data behind it anywhere in this
 * system — same disabled stub `features/quick-bill/referrer-row.tsx` already
 * uses, rather than inventing a concept the backend does not have.
 */
export default function BillsPage() {
  const { can } = useAuth();
  const toast = useToast();
  const { branchId, branches, setBranchId } = useBranch();
  const doctors = useCatalogueOptions("doctors");

  const [{ from, to, doctorId, hasDue, cancelled }, setFilters] = useUrlFilters({
    from: (raw) => raw ?? DEFAULT_FROM(),
    to: (raw) => raw ?? DEFAULT_TO(),
    doctorId: textParam,
    hasDue: flagParam,
    cancelled: flagParam,
  });

  const status = statusFor(hasDue, cancelled);

  const list = usePaginatedList<Invoice>(
    "invoices",
    {
      status,
      branchId: branchFilter(branchId),
      from,
      to,
      doctorId: doctorId || undefined,
    },
    { urlState: true },
  );

  /**
   * Two boxes over one API filter. The server has one fuzzy `search` across
   * invoice/order number, patient code and patient name (`BillingService`) —
   * no dedicated "reg. no." or "first name" parameter exists, so these stay
   * local inputs that both feed the one committed term `usePaginatedList`
   * already debounces and carries on the URL as `?search=`.
   */
  const [regNo, setRegNo] = useState("");
  const [firstName, setFirstName] = useState("");

  function setSearchTerms(nextRegNo: string, nextFirstName: string): void {
    list.setSearch([nextRegNo, nextFirstName].filter((part) => part !== "").join(" "));
  }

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
      list.reload();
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
    setRegNo("");
    setFirstName("");
    list.setSearch("");
    setFilters({ from: DEFAULT_FROM(), to: DEFAULT_TO(), doctorId: "", hasDue: "", cancelled: "" });
    setBranchId(ALL_BRANCHES);
  }

  const dated = from !== DEFAULT_FROM() || to !== DEFAULT_TO();
  const referrer = doctors.find((doctor) => doctor.value === doctorId);

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="All bills"
        description="Every invoice raised at the branches you work in."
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
        chips={
          <>
            {dated ? (
              <FilterChip
                label="Duration"
                value={`${from} – ${to}`}
                onRemove={() => setFilters({ from: DEFAULT_FROM(), to: DEFAULT_TO() })}
              />
            ) : null}
            {referrer ? (
              <FilterChip
                label="Referred by"
                value={referrer.label}
                onRemove={() => setFilters({ doctorId: "" })}
              />
            ) : null}
            {hasDue === "1" ? (
              <FilterChip
                label="Status"
                value="Has due"
                onRemove={() => setFilters({ hasDue: "" })}
              />
            ) : null}
            {cancelled === "1" ? (
              <FilterChip
                label="Status"
                value="Cancelled"
                onRemove={() => setFilters({ cancelled: "" })}
              />
            ) : null}
          </>
        }
      >
        <FilterField label="Duration">
          <select
            aria-label="Duration preset"
            className={FILTER_CONTROL}
            value={presetFor(from, to)}
            onChange={(event) => {
              const value = event.target.value as DurationPreset;
              if (value !== "custom") setFilters(presetRange(value));
            }}
          >
            <option value="today">Today</option>
            <option value="7d">Past 7 days</option>
            <option value="30d">Past 30 days</option>
            <option value="custom">Custom range</option>
          </select>
        </FilterField>

        <DateRange label="" from={from} to={to} onChange={(range) => setFilters(range)} />

        <FilterField label="Reg. no.">
          <input
            type="text"
            className={FILTER_CONTROL}
            value={regNo}
            onChange={(event) => {
              setRegNo(event.target.value);
              setSearchTerms(event.target.value, firstName);
            }}
          />
        </FilterField>

        <FilterField label="Patient first name">
          <input
            type="text"
            className={FILTER_CONTROL}
            value={firstName}
            onChange={(event) => {
              setFirstName(event.target.value);
              setSearchTerms(regNo, event.target.value);
            }}
          />
        </FilterField>

        <FilterField label="Referred by">
          <select
            className={FILTER_CONTROL}
            value={doctorId}
            onChange={(event) => setFilters({ doctorId: event.target.value })}
          >
            <option value="">All</option>
            {doctors.map((doctor) => (
              <option key={doctor.value} value={doctor.value}>
                {doctor.label}
              </option>
            ))}
          </select>
        </FilterField>

        {branches.length > 0 ? (
          <FilterField label="Collection centre">
            <select
              className={FILTER_CONTROL}
              value={branchId}
              onChange={(event) => setBranchId(event.target.value)}
            >
              <option value={ALL_BRANCHES}>All branches</option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </FilterField>
        ) : null}

        <FilterField label="Sample collection agent" hint="No collection-agent master exists yet.">
          <select className={FILTER_CONTROL} disabled value="">
            <option value="" />
          </select>
        </FilterField>

        <label className="flex items-center gap-xs self-end py-sm text-body text-ink">
          <input
            type="checkbox"
            checked={hasDue === "1"}
            onChange={(event) =>
              setFilters({ hasDue: event.target.checked ? "1" : "", cancelled: "" })
            }
          />
          Has due
        </label>

        <label className="flex items-center gap-xs self-end py-sm text-body text-ink">
          <input
            type="checkbox"
            checked={cancelled === "1"}
            onChange={(event) =>
              setFilters({ cancelled: event.target.checked ? "1" : "", hasDue: "" })
            }
          />
          Cancelled
        </label>

        <div className="flex items-end gap-sm">
          <Button
            type="button"
            icon={<Search aria-hidden="true" className="size-4" />}
            onClick={() => list.reload()}
          >
            Search
          </Button>
          <Button type="button" variant="secondary" onClick={clearFilters}>
            Clear
          </Button>
        </div>
      </FilterBar>

      {list.error ? <Alert tone="error">{list.error}</Alert> : null}

      <BillsTable
        rows={list.rows}
        loading={list.loading}
        expanded={expanded}
        orderCache={orderCache}
        onToggleExpand={toggleExpand}
        onCancel={setCancelling}
        can={can}
      />

      <Pagination
        page={list.meta.page ?? 1}
        pageSize={list.meta.pageSize ?? 25}
        total={list.meta.total ?? 0}
        onPageChange={list.setPage}
      />

      <ConfirmDialog
        open={cancelling !== null}
        title="Cancel this invoice?"
        consequence={
          <>
            The invoice is withdrawn and the order it bills becomes editable again. Nothing has been
            received against it, so no money is affected.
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
  );
}

function BillsTable({
  rows,
  loading,
  expanded,
  orderCache,
  onToggleExpand,
  onCancel,
  can,
}: {
  rows: readonly Invoice[];
  loading: boolean;
  expanded: ReadonlySet<string>;
  orderCache: Record<string, Order | "loading" | "error">;
  onToggleExpand: (row: Invoice) => void;
  onCancel: (row: Invoice) => void;
  can: (permission: string) => boolean;
}) {
  if (loading) return <TableSkeleton columns={10} label="Loading bills" />;

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-surface px-xxl py-huge">
        <EmptyState
          title="No bills match these filters."
          description="An invoice is raised from an order."
        />
      </div>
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
              Total
            </th>
            <th scope="col" className={`${HEAD_CELL} text-right`}>
              Paid
            </th>
            <th scope="col" className={`${HEAD_CELL} text-right`}>
              Discount
            </th>
            <th scope="col" className={HEAD_CELL}>
              Status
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
                    <span className="font-mono text-caption text-ink-muted">
                      {row.order?.patient?.patientCode ?? "—"}
                    </span>
                  </td>
                  <td className={CELL}>
                    <span className="text-small text-ink-secondary">
                      {formatDateTime(row.createdAt)}
                    </span>
                  </td>
                  <td className={CELL}>
                    {row.order?.patient ? (
                      <Link
                        href={`/patients/${row.order.patient.id}`}
                        className="text-ink hover:underline"
                      >
                        <span>{patientName(row.order.patient)}</span>
                        {row.order.patient.phone ? (
                          <span className="mt-xs flex items-center gap-xs text-caption text-ink-muted">
                            <Phone aria-hidden="true" className="size-3" />
                            {row.order.patient.phone}
                          </span>
                        ) : null}
                      </Link>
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
                    <span className="text-ink-secondary">{formatMoney(row.total)}</span>
                  </td>
                  <td className={`${CELL} text-right`}>
                    <span className="text-ink-secondary">{formatMoney(row.paidAmount)}</span>
                  </td>
                  <td className={`${CELL} text-right`}>
                    <span className="text-ink-secondary">{formatMoney(row.discount)}</span>
                  </td>
                  <td className={CELL}>
                    <StatusBadge tone={dueTone(row)} size="sm">
                      {dueLabel(row)}
                    </StatusBadge>
                  </td>
                  <td className={CELL}>
                    <div className="flex items-center gap-sm">
                      <Link
                        href={`/billing/${row.id}`}
                        className="text-small text-primary hover:underline"
                      >
                        View bill
                      </Link>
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
                    <td colSpan={10} className="px-xl py-md">
                      <ExpandedOrder cache={row.order ? orderCache[row.order.id] : undefined} />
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
