"use client";

import { useRef, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { useBranch } from "@/lib/branch-context";
import { todayIso } from "@/lib/format";
import { AMOUNT_PATTERN, toMinorUnits } from "@/lib/money";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { METHOD_LABEL, PAYMENT_METHODS } from "@/features/billing/types";
import type { PaymentMethod } from "@/features/billing/types";
import { CATEGORY_LABEL, EXPENSE_CATEGORIES } from "./types";
import type { Expense, ExpenseCategory } from "./types";

/** Records an expense, or corrects one. Mount it afresh for each. */
export function ExpenseForm({
  expense,
  onClose,
  onSaved,
}: {
  /** The one being corrected, or null for a new one. */
  expense: Expense | null;
  onClose: () => void;
  onSaved: (saved: Expense) => void;
}) {
  const { branchId, branches } = useBranch();
  const [draft, setDraft] = useState({
    branchId: expense?.branchId ?? (branchId || (branches.length === 1 ? branches[0]?.id : "")),
    expenseDate: expense?.expenseDate ?? todayIso(),
    category: expense?.category ?? "",
    amount: expense?.amount ?? "",
    method: expense?.method ?? "CASH",
    paidTo: expense?.paidTo ?? "",
    reference: expense?.reference ?? "",
    note: expense?.note ?? "",
  });
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** Written at once, so a double click cannot record the same money twice. */
  const sending = useRef(false);

  const set = (change: Partial<typeof draft>): void =>
    setDraft((current) => ({ ...current, ...change }));

  const amount = draft.amount.trim();
  const problems = {
    branchId: draft.branchId ? undefined : "Choose the branch.",
    expenseDate: !draft.expenseDate
      ? "Choose the date."
      : draft.expenseDate > todayIso()
        ? "The date is in the future."
        : undefined,
    category: draft.category ? undefined : "Choose what it was for.",
    amount: !AMOUNT_PATTERN.test(amount)
      ? "Enter an amount with at most two decimal places."
      : toMinorUnits(amount) === 0n
        ? "Enter an amount greater than zero."
        : undefined,
  };
  const problem = (key: keyof typeof problems) => (checked ? problems[key] : undefined);

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setChecked(true);
    if (Object.values(problems).some(Boolean) || sending.current) return;

    sending.current = true;
    setSaving(true);
    setError(null);
    const { branchId: branch, ...fields } = draft;
    const body = { ...fields, amount };
    try {
      onSaved(
        expense
          ? await apiData<Expense>(`/api/v1/expenses/${expense.id}`, {
              method: "PUT",
              body: { ...body, expectedVersion: expense.version },
            })
          : await apiData<Expense>("/api/v1/expenses", {
              method: "POST",
              body: { ...body, branchId: branch },
            }),
      );
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save. Try again.");
    } finally {
      sending.current = false;
      setSaving(false);
    }
  }

  return (
    <Drawer
      open
      title={expense ? "Change expense" : "Add expense"}
      onClose={onClose}
      footer={
        <>
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="expense-form"
            variant="primary"
            loading={saving}
            loadingLabel="Saving…"
            disabled={saving}
          >
            {expense ? "Save changes" : "Add expense"}
          </Button>
        </>
      }
    >
      <form
        id="expense-form"
        noValidate
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-lg"
      >
        {error ? <Alert tone="error">{error}</Alert> : null}

        <div className="grid grid-cols-2 gap-lg">
          <TextField
            label="Amount (₹)"
            required
            inputMode="decimal"
            autoFocus
            value={draft.amount}
            error={problem("amount")}
            onChange={(event) => set({ amount: event.target.value })}
          />
          <TextField
            label="Date"
            required
            type="date"
            max={todayIso()}
            value={draft.expenseDate}
            error={problem("expenseDate")}
            onChange={(event) => set({ expenseDate: event.target.value })}
          />
        </div>

        <SelectField
          label="Spent on"
          required
          value={draft.category}
          error={problem("category")}
          onChange={(event) => set({ category: event.target.value as ExpenseCategory })}
        >
          <option value="">Choose…</option>
          {EXPENSE_CATEGORIES.map((value) => (
            <option key={value} value={value}>
              {CATEGORY_LABEL[value]}
            </option>
          ))}
        </SelectField>

        <TextField
          label="Paid to"
          hint="A supplier, a person or a company."
          maxLength={200}
          value={draft.paidTo}
          onChange={(event) => set({ paidTo: event.target.value })}
        />

        <div className="grid grid-cols-2 gap-lg">
          <SelectField
            label="Paid by"
            required
            value={draft.method}
            onChange={(event) => set({ method: event.target.value as PaymentMethod })}
          >
            {PAYMENT_METHODS.map((value) => (
              <option key={value} value={value}>
                {METHOD_LABEL[value]}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Bill or reference no."
            maxLength={100}
            value={draft.reference}
            onChange={(event) => set({ reference: event.target.value })}
          />
        </div>

        {/* Asked only where there is a choice. It cannot be moved afterwards. */}
        {!expense && branches.length > 1 ? (
          <SelectField
            label="Branch"
            required
            value={draft.branchId}
            error={problem("branchId")}
            onChange={(event) => set({ branchId: event.target.value })}
          >
            <option value="">Choose…</option>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </SelectField>
        ) : null}

        <TextAreaField
          label="Note"
          rows={3}
          maxLength={500}
          value={draft.note}
          onChange={(event) => set({ note: event.target.value })}
        />
      </form>
    </Drawer>
  );
}
