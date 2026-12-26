"use client";

import { IndianRupee, Percent } from "lucide-react";

import { formatMoney, subtractMoney, toMinorUnits } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { SelectField, TextField } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { MoneySummary } from "@/components/ui/money-summary";
import type { MoneyRow } from "@/components/ui/money-summary";
import { METHOD_LABEL, PAYMENT_METHODS } from "@/features/billing/types";
import type { PaymentMethod } from "@/features/billing/types";
import { caseFigures, groupTotal } from "./case-figures";
import type { CaseProblems } from "./case-figures";
import type { QuickBillCase } from "./case-state";

/**
 * What the bill comes to, and what was taken for it.
 *
 * Every figure is computed by `case-figures.ts` in integer paise — the
 * browser's one sanctioned piece of money arithmetic, and the same figures
 * PostgreSQL will arrive at independently once this is saved
 * (docs/DATABASE.md §2). The figures themselves are drawn by
 * `MoneySummary`, which **cannot calculate by construction**: it takes
 * formatted strings and has nowhere to put arithmetic. That is the right
 * shape for this block and the reason the screen's read-only figures are
 * gathered into one summary rather than interleaved with the inputs —
 * docs/DESIGN.md §37 and §38 define exactly this list, with the balance as
 * the one emphasised row.
 *
 * ## Amount received is derived, not a second editable figure
 *
 * Money is taken **per group**, and this is their sum. Two editable fields
 * that have to agree is what this system refuses everywhere else:
 * `order_items.net_amount` and `invoices.total` are generated columns,
 * `invoices.paid_amount` is a SQL sum over the invoice's payments, and a
 * CHECK constraint refuses a row where the two disagree. A received box
 * that could differ from the money actually allocated would be the
 * browser's version of the same bug.
 *
 * ## The percentage is resolved in front of the person making it
 *
 * `CreateInvoiceDto.additionalDiscount` takes an absolute amount and no
 * percentage, because "a percentage has to be multiplied out somewhere, and
 * the only place that can be done without a rounding decision is in front
 * of the person making it". So the `%` toggle changes how the figure is
 * *typed*, and the rupees it comes to are shown on the summary row — that
 * amount is what is agreed with the patient and what would be sent.
 */
export function PaymentDetails({
  bill,
  problems,
  onChange,
  onPayGroupsInFull,
}: {
  bill: QuickBillCase;
  problems: CaseProblems;
  onChange: (patch: Partial<QuickBillCase>) => void;
  /** Fills every group's Paid with what that group still owes. */
  onPayGroupsInFull: () => void;
}) {
  const figures = caseFigures(bill);
  const percent = bill.discountMode === "PERCENT";

  /** Whether any group has money still to allocate, for the ₹ control. */
  const owing = bill.groups.some(
    (group) => subtractMoney(groupTotal(group), group.discount) !== group.paid,
  );

  // Rows that are zero and say nothing are left out: a summary listing four
  // concessions nobody gave is harder to read than one listing none.
  const rows: MoneyRow[] = [{ label: "Total", value: formatMoney(figures.total) }];

  if (toMinorUnits(figures.groupDiscount) !== 0n) {
    rows.push({
      label: "Group discounts",
      value: formatMoney(figures.groupDiscount),
      negative: true,
    });
  }

  if (toMinorUnits(figures.billDiscount) !== 0n) {
    rows.push({
      label: "Discount",
      value: formatMoney(figures.billDiscount),
      negative: true,
      note: percent ? `${bill.discount}% of the total` : undefined,
    });
  }

  if (toMinorUnits(figures.collectionCharge) !== 0n) {
    rows.push({ label: "Collection charge", value: formatMoney(figures.collectionCharge) });
  }

  rows.push(
    { label: "Payable", value: formatMoney(figures.netPayable) },
    {
      label: "Amount received",
      value: formatMoney(figures.received),
      note: "Added up from the groups above",
    },
    { label: "Balance", value: formatMoney(figures.balance), emphasis: true },
  );

  return (
    <section
      aria-label="Payment details"
      className="rounded-xl border border-border bg-surface px-xl py-lg"
    >
      <h3 className="text-card-title text-ink">Payment details</h3>

      <div className="mt-lg grid gap-xl tablet:grid-cols-2">
        <div className="flex flex-col gap-lg">
          <div className="flex items-start gap-sm">
            <div className="w-[12rem]">
              <TextField
                label={percent ? "Discount (%)" : "Discount"}
                inputMode="decimal"
                autoComplete="off"
                placeholder={percent ? "0" : "0.00"}
                error={problems.discount}
                value={bill.discount}
                onChange={(event) => onChange({ discount: event.target.value })}
              />
            </div>
            {/* A toggle, not two fields: a bill carries one discount, and an
                amount box beside a percentage box invites somebody to fill
                in both. */}
            <IconButton
              label={
                percent
                  ? "Enter the discount as an amount instead"
                  : "Enter the discount as a percentage instead"
              }
              icon={<Percent aria-hidden="true" className="size-4" />}
              aria-pressed={percent}
              onClick={() =>
                onChange({
                  discountMode: percent ? "AMOUNT" : "PERCENT",
                  // The number means something different on each side of the
                  // toggle, so it does not carry across: "10" is ten rupees
                  // or ten per cent, never silently both.
                  discount: "",
                })
              }
              className={
                "mt-[26px] " + (percent ? "bg-primary-soft text-primary" : "border border-border")
              }
            />
          </div>

          <div className="w-[12rem]">
            <TextField
              label="Collection charge"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              error={problems.collectionCharge}
              value={bill.collectionCharge}
              onChange={(event) => onChange({ collectionCharge: event.target.value })}
            />
          </div>

          <div className="w-[12rem]">
            <SelectField
              label="Mode"
              value={bill.mode}
              onChange={(event) => onChange({ mode: event.target.value as PaymentMethod })}
            >
              {PAYMENT_METHODS.map((method) => (
                <option key={method} value={method}>
                  {METHOD_LABEL[method]}
                </option>
              ))}
            </SelectField>
          </div>

          <TextField
            label="Remarks"
            autoComplete="off"
            maxLength={100}
            value={bill.remarks}
            onChange={(event) => onChange({ remarks: event.target.value })}
          />
        </div>

        <div className="flex flex-col gap-sm">
          <MoneySummary caption="Bill totals" rows={rows} />

          {problems.balance ? (
            <p role="alert" className="text-caption text-error">
              {problems.balance}
            </p>
          ) : null}

          <div>
            <Button
              type="button"
              icon={<IndianRupee aria-hidden="true" className="size-4" />}
              disabled={!owing}
              onClick={onPayGroupsInFull}
            >
              Pay each group in full
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
