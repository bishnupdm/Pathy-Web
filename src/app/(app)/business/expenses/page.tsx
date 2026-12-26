"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { CreditCard, ListChecks, Pencil, Plus, Tag, Trash2, Wallet } from "lucide-react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { readAll } from "@/lib/csv";
import type { CsvColumn } from "@/lib/csv";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { useListSummary } from "@/lib/use-list-summary";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useToast } from "@/lib/use-toast";
import { useUrlFilters } from "@/lib/use-url-filter";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CsvButton } from "@/components/ui/csv-button";
import { EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { TextField } from "@/components/ui/field";
import { FilterCard, FilterSearch, FilterSelect } from "@/components/ui/filter-card";
import { FilterDateRange } from "@/components/ui/filter-date-range";
import { IconAction } from "@/components/ui/icon-link";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { RankedBars } from "@/components/ui/ranked-bars";
import { RecordTable } from "@/components/ui/record-table";
import { SortSelect } from "@/components/ui/sort-select";
import { SurfacePanel } from "@/components/ui/surface";
import { moneyOf } from "@/components/ui/totals-strip";
import { METHOD_LABEL, PAYMENT_METHODS } from "@/features/billing/types";
import type { PaymentMethod } from "@/features/billing/types";
import { LoadFailed, NoAccess } from "@/features/business/parts";
import { countOf, describePeriod, fileName, oneOf, periodOf } from "@/features/business/period";
import { ExpenseForm } from "@/features/expenses/expense-form";
import { CATEGORY_LABEL, EXPENSE_CATEGORIES } from "@/features/expenses/types";
import type { Expense, ExpenseCategory, ExpenseSummary } from "@/features/expenses/types";

const PERIOD = periodOf(30);
const FILTERS = {
  ...PERIOD,
  category: oneOf<ExpenseCategory | "">("", ...EXPENSE_CATEGORIES),
  method: oneOf<PaymentMethod | "">("", ...PAYMENT_METHODS),
  status: oneOf("RECORDED", "VOIDED"),
  sort: oneOf("NEWEST", "OLDEST", "LARGEST"),
};

const FILE: CsvColumn<Expense>[] = [
  { header: "Date", value: (row) => row.expenseDate },
  { header: "Spent on", value: (row) => CATEGORY_LABEL[row.category] },
  { header: "Paid to", value: (row) => row.paidTo },
  { header: "Amount", value: (row) => row.amount },
  { header: "Paid by", value: (row) => METHOD_LABEL[row.method] },
  { header: "Reference", value: (row) => row.reference },
  { header: "Note", value: (row) => row.note },
  { header: "Branch", value: (row) => row.branch?.name },
  { header: "Added by", value: (row) => row.recordedBy },
];

/** What the laboratory spent — docs/UI_IMPLEMENTATION_PLAN.md §AZ. */
export default function ExpensesPage() {
  const { can } = useAuth();
  const toast = useToast();
  const { branchId, branches } = useBranch();
  const manages = can("expense:manage");

  const [{ from, to, category, method, status, sort }, setFilters] = useUrlFilters(FILTERS);
  const removed = status === "VOIDED";

  const narrowing = {
    method: method || undefined,
    branchId: branchFilter(branchId),
    from: from || undefined,
    to: to || undefined,
  };
  const listed = { ...narrowing, category: category || undefined, status, sort };
  const list = usePaginatedList<Expense>("expenses", listed, { urlState: true });

  // The search the list has committed, not the one being typed.
  const search = useSearchParams().get("search") ?? undefined;
  const [changes, setChanges] = useState(0);
  // Asked without the category, so choosing one does not empty the list of them.
  const summary = useListSummary<ExpenseSummary>(
    "/api/v1/expenses/summary",
    { ...narrowing, search },
    changes,
  );
  const chosen =
    category === "" || summary === undefined
      ? summary
      : (summary.categories.find((row) => row.category === category) ?? {
          count: 0,
          total: "0.00",
        });

  const [clears, setClears] = useState(0);
  /** Which expense the form is open on; null is a new one. */
  const [editing, setEditing] = useState<Expense | null | undefined>(undefined);
  const [removing, setRemoving] = useState<Expense | null>(null);

  if (!can("expense:read")) return <NoAccess to="expenses" />;

  function refresh(): void {
    list.reload();
    setChanges((count) => count + 1);
  }

  function clear(): void {
    setClears((count) => count + 1);
    list.setSearch("");
    setFilters({
      from: PERIOD.from(null),
      to: PERIOD.to(null),
      category: "",
      method: "",
      status: "RECORDED",
    });
  }

  const dated = from !== PERIOD.from(null) || to !== PERIOD.to(null);
  const narrowed = dated || category !== "" || method !== "" || removed;

  const columns: Column<Expense>[] = [
    {
      key: "what",
      header: "Spent on",
      render: (row) => (
        <span className="flex flex-col gap-[2px]">
          <span className="text-small text-ink">{CATEGORY_LABEL[row.category]}</span>
          {row.note ? (
            <span
              className="max-w-64 truncate text-caption font-normal text-ink-muted"
              title={row.note}
            >
              {row.note}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: "date",
      header: "Date",
      render: (row) => (
        <span className="text-small whitespace-nowrap text-ink-secondary" data-numeric>
          {formatDate(row.expenseDate)}
        </span>
      ),
    },
    {
      key: "to",
      header: "Paid to",
      render: (row) => <span className="text-small text-ink-secondary">{row.paidTo ?? "—"}</span>,
    },
    {
      key: "by",
      header: "Paid by",
      render: (row) => (
        <span className="flex flex-col text-small text-ink-secondary">
          {METHOD_LABEL[row.method]}
          {row.reference ? (
            <span className="text-caption break-all text-ink-muted">{row.reference}</span>
          ) : null}
        </span>
      ),
    },
    ...(branches.length > 1
      ? [
          {
            key: "branch",
            header: "Branch",
            render: (row: Expense) => (
              <span className="text-small text-ink-secondary">{row.branch?.name ?? "—"}</span>
            ),
          },
        ]
      : []),
    {
      key: "amount",
      header: "Amount",
      numeric: true,
      render: (row) => (
        <span
          className={`whitespace-nowrap ${removed ? "text-ink-muted line-through" : "text-ink"}`}
        >
          {formatMoney(row.amount)}
        </span>
      ),
    },
    ...(removed
      ? [
          {
            key: "reason",
            header: "Why removed",
            render: (row: Expense) => (
              <span className="flex flex-col items-start gap-xs text-small text-ink-secondary">
                <StatusBadge tone="cancelled" size="sm">
                  Removed
                </StatusBadge>
                {row.voidReason}
              </span>
            ),
          },
        ]
      : manages
        ? [
            {
              key: "actions",
              header: "Actions",
              render: (row: Expense) => (
                <span className="flex gap-xs">
                  <IconAction
                    label="Change expense"
                    icon={<Pencil aria-hidden="true" className="size-4" />}
                    onClick={() => setEditing(row)}
                  />
                  <IconAction
                    label="Remove expense"
                    icon={<Trash2 aria-hidden="true" className="size-4" />}
                    onClick={() => setRemoving(row)}
                  />
                </span>
              ),
            },
          ]
        : []),
  ];

  const addButton = manages ? (
    <Button
      type="button"
      variant="primary"
      icon={<Plus aria-hidden="true" className="size-4" />}
      onClick={() => setEditing(null)}
    >
      Add expense
    </Button>
  ) : null;

  return (
    <div className="flex flex-col gap-lg">
      <PageHeader
        title="Expenses"
        description="What the laboratory spent, and on what."
        secondaryAction={
          <CsvButton
            name={fileName("expenses", from, to)}
            columns={FILE}
            rows={() => readAll<Expense>("/api/v1/expenses", { ...listed, search })}
            disabled={list.rows.length === 0}
          />
        }
        action={addButton}
      />

      <FilterCard onClear={narrowed ? clear : undefined}>
        <FilterSearch
          label="Search expenses"
          placeholder="Paid to, reference or note"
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
          months
          onChange={setFilters}
        />
        <FilterSelect
          label="Spent on"
          icon={<Tag className="size-3.5" />}
          active={category !== ""}
          value={category}
          onChange={(event) => setFilters({ category: FILTERS.category(event.target.value) })}
        >
          <option value="">Anything</option>
          {EXPENSE_CATEGORIES.map((value) => (
            <option key={value} value={value}>
              {CATEGORY_LABEL[value]}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect
          label="Paid by"
          icon={<CreditCard className="size-3.5" />}
          active={method !== ""}
          value={method}
          onChange={(event) => setFilters({ method: FILTERS.method(event.target.value) })}
        >
          <option value="">Any way</option>
          {PAYMENT_METHODS.map((value) => (
            <option key={value} value={value}>
              {METHOD_LABEL[value]}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect
          label="Show"
          icon={<ListChecks className="size-3.5" />}
          active={removed}
          value={status}
          onChange={(event) => setFilters({ status: FILTERS.status(event.target.value) })}
        >
          <option value="RECORDED">Expenses</option>
          <option value="VOIDED">Removed ones</option>
        </FilterSelect>
      </FilterCard>

      {list.error ? (
        <LoadFailed what="the expenses" reason={list.error} onRetry={refresh} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-md">
            {/* Removed ones add up to nothing. */}
            {removed ? (
              <span />
            ) : (
              <p className="flex items-baseline gap-sm" aria-busy={chosen === undefined}>
                <span className="text-section-title text-ink" data-numeric>
                  {moneyOf(chosen?.total) ?? "—"}
                </span>
                <span className="text-small text-ink-muted">
                  spent{chosen ? ` · ${countOf(chosen.count, "expense")}` : ""}
                </span>
              </p>
            )}
            <SortSelect
              value={sort}
              onChange={(event) => setFilters({ sort: FILTERS.sort(event.target.value) })}
            >
              <option value="NEWEST">Newest first</option>
              <option value="OLDEST">Oldest first</option>
              <option value="LARGEST">Largest first</option>
            </SortSelect>
          </div>

          <div
            className={
              "grid items-start gap-lg " +
              (removed ? "" : "min-[1280px]:grid-cols-[minmax(0,1fr)_300px]")
            }
          >
            <div className="flex min-w-0 flex-col gap-md">
              <RecordTable
                columns={columns}
                rows={list.rows}
                rowKey={(row) => row.id}
                caption="Expenses"
                loading={list.loading}
                emptyState={
                  narrowed || search ? (
                    <EmptyState
                      icon={<Wallet aria-hidden="true" className="size-5" />}
                      title="No expenses match these filters."
                      action={
                        <Button type="button" size="sm" onClick={clear}>
                          Clear filters
                        </Button>
                      }
                    />
                  ) : (
                    <EmptyState
                      icon={<Wallet aria-hidden="true" className="size-5" />}
                      title="No expenses in the last 30 days."
                      description="Add rent, salaries, reagents and anything else the laboratory pays for."
                      action={addButton}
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
            </div>

            {removed || !summary?.categories.length ? null : (
              <SurfacePanel title="Where it went" bodyClassName="px-xl py-lg">
                <p className="mb-md text-caption text-ink-muted">{describePeriod(from, to)}</p>
                <RankedBars
                  empty=""
                  rows={summary.categories.map((row) => ({
                    key: row.category,
                    name: (
                      <button
                        type="button"
                        aria-pressed={row.category === category}
                        onClick={() =>
                          setFilters({ category: row.category === category ? "" : row.category })
                        }
                        className={
                          "text-left hover:text-primary hover:underline " +
                          (row.category === category ? "font-semibold text-primary" : "")
                        }
                      >
                        {CATEGORY_LABEL[row.category]}
                      </button>
                    ),
                    amount: row.total,
                  }))}
                />
              </SurfacePanel>
            )}
          </div>
        </>
      )}

      {editing === undefined ? null : (
        <ExpenseForm
          expense={editing}
          onClose={() => setEditing(undefined)}
          onSaved={(saved) => {
            toast.success(
              editing ? "Expense changed" : "Expense added",
              `${formatMoney(saved.amount)} · ${CATEGORY_LABEL[saved.category]}`,
            );
            setEditing(undefined);
            refresh();
          }}
        />
      )}

      {removing ? (
        <RemoveExpense
          expense={removing}
          onClose={() => setRemoving(null)}
          onRemoved={() => {
            toast.success("Expense removed", formatMoney(removing.amount));
            setRemoving(null);
            refresh();
          }}
        />
      ) : null}
    </div>
  );
}

function RemoveExpense({
  expense,
  onClose,
  onRemoved,
}: {
  expense: Expense;
  onClose: () => void;
  onRemoved: () => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await apiData(`/api/v1/expenses/${expense.id}/void`, {
        method: "POST",
        body: { reason: reason.trim() },
      });
      onRemoved();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "That did not work. Try again.");
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open
      title="Remove this expense?"
      consequence="It stops counting in every total. It stays under “Removed ones” with your reason, and cannot be brought back."
      confirmLabel="Remove expense"
      cancelLabel="Keep it"
      tone="destructive"
      busy={busy}
      busyLabel="Removing…"
      error={error}
      disabled={busy || reason.trim() === ""}
      onClose={onClose}
      onConfirm={() => void remove()}
    >
      <p className="text-small text-ink-secondary">
        {CATEGORY_LABEL[expense.category]} · {formatMoney(expense.amount)} ·{" "}
        {formatDate(expense.expenseDate)}
      </p>
      <TextField
        label="Reason"
        required
        maxLength={300}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
    </ConfirmDialog>
  );
}
