"use client";

import { Button } from "@/components/ui/button";
import { SelectField, TextField } from "@/components/ui/field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { METHOD_LABEL, PAYMENT_METHODS } from "@/features/billing/types";
import type { PaymentMethod } from "@/features/billing/types";
import { toMinorUnits } from "@/lib/money";
import type { CaseFigures, CaseProblems } from "./case-figures";
import type { DiscountMode, QuickBillCase } from "./case-state";

const DISCOUNT_SEGMENTS: readonly { value: DiscountMode; label: string }[] = [
  { value: "AMOUNT", label: "₹" },
  { value: "PERCENT", label: "%" },
];

/**
 * The two amounts somebody types. What they come to is the bar's to say
 * (`BillBar`), so no figure is on the screen twice.
 */
export function PaymentDetails({
  bill,
  figures,
  problems,
  onChange,
  canTakePayment,
  discountLocked,
  paymentLocked,
}: {
  bill: QuickBillCase;
  figures: CaseFigures;
  problems: CaseProblems;
  onChange: (patch: Partial<QuickBillCase>) => void;
  /** Without the grant the money boxes are absent, not disabled. */
  canTakePayment: boolean;
  discountLocked: boolean;
  paymentLocked: boolean;
}) {
  const nothingToPay = toMinorUnits(figures.payable) <= 0n;

  return (
    <div className="flex flex-col gap-lg">
      <fieldset disabled={discountLocked} className="flex min-w-0 items-start gap-sm">
        <div className="min-w-0 flex-1">
          <TextField
            label="Discount"
            inputMode="decimal"
            autoComplete="off"
            placeholder={bill.discountMode === "PERCENT" ? "0" : "0.00"}
            error={problems.discount}
            value={bill.discount}
            onChange={(event) => onChange({ discount: event.target.value })}
          />
        </div>
        <SegmentedControl
          label="Discount in"
          value={bill.discountMode}
          segments={DISCOUNT_SEGMENTS}
          // "10" is ten rupees or ten per cent, never silently both.
          onChange={(discountMode) => onChange({ discountMode, discount: "" })}
          className="mt-[22px]"
        />
      </fieldset>

      {canTakePayment ? (
        <fieldset disabled={paymentLocked} className="flex min-w-0 flex-col gap-lg">
          <div className="flex items-start gap-sm">
            <div className="min-w-0 flex-1">
              <TextField
                label="Amount received"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                error={problems.received}
                value={bill.payInFull ? figures.payable : bill.received}
                onChange={(event) => onChange({ received: event.target.value, payInFull: false })}
              />
            </div>
            <Button
              type="button"
              className={`mt-[22px] ${bill.payInFull ? "border-primary! bg-primary-soft! text-primary!" : ""}`}
              disabled={nothingToPay}
              aria-pressed={bill.payInFull}
              onClick={() => onChange({ payInFull: !bill.payInFull, received: "" })}
            >
              Full payment
            </Button>
          </div>
          <SelectField
            label="Paid by"
            value={bill.mode}
            onChange={(event) => onChange({ mode: event.target.value as PaymentMethod })}
          >
            {PAYMENT_METHODS.map((method) => (
              <option key={method} value={method}>
                {METHOD_LABEL[method]}
              </option>
            ))}
          </SelectField>
        </fieldset>
      ) : null}
    </div>
  );
}
