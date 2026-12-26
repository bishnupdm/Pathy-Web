import {
  AMOUNT_PATTERN,
  formatMoney,
  percentOf,
  subtractMoney,
  sumMoney,
  toMinorUnits,
} from "@/lib/money";
import type { QuickBillCase } from "./case-state";

/**
 * What the bill comes to, in integer paise through `bigint` (`lib/money.ts`).
 *
 * The browser's sanctioned exception while a bill is still being assembled:
 * PostgreSQL arrives at the same figures independently once it is saved.
 */
export interface CaseFigures {
  total: string;
  /** Always rupees, even when it was typed as a percentage. */
  discount: string;
  payable: string;
  received: string;
  balance: string;
}

export function caseFigures(bill: QuickBillCase): CaseFigures {
  const total = sumMoney(bill.chosen.map((choice) => choice.item.price));
  const discount =
    bill.discountMode === "PERCENT" ? percentOf(total, bill.discount) : sumMoney([bill.discount]);
  const payable = subtractMoney(total, discount);
  const received = bill.payInFull ? payable : sumMoney([bill.received]);

  return { total, discount, payable, received, balance: subtractMoney(payable, received) };
}

export interface CaseProblems {
  tests?: string;
  branch?: string;
  discount?: string;
  received?: string;
}

const BAD_AMOUNT = "An amount with at most two decimal places, and no minus sign.";

function malformed(typed: string): boolean {
  return typed.trim() !== "" && !AMOUNT_PATTERN.test(typed.trim());
}

/** The two amounts, checked as they are typed. */
export function amountProblems(bill: QuickBillCase): Pick<CaseProblems, "discount" | "received"> {
  const problems: Pick<CaseProblems, "discount" | "received"> = {};
  const figures = caseFigures(bill);

  if (malformed(bill.discount)) problems.discount = BAD_AMOUNT;
  else if (bill.discountMode === "PERCENT") {
    if (toMinorUnits(bill.discount) > toMinorUnits("100")) {
      problems.discount = "A percentage between 0 and 100.";
    }
  } else if (toMinorUnits(figures.discount) > toMinorUnits(figures.total)) {
    problems.discount = `More than the ${formatMoney(figures.total)} total.`;
  }

  if (!bill.payInFull) {
    if (malformed(bill.received)) problems.received = BAD_AMOUNT;
    else if (
      problems.discount === undefined &&
      toMinorUnits(figures.received) > toMinorUnits(figures.payable)
    ) {
      // `paid_amount <= total` is a CHECK constraint; this says it before
      // the money is in the drawer.
      problems.received = `More than the ${formatMoney(figures.payable)} to pay.`;
    }
  }

  return problems;
}
