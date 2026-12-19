import {
  AMOUNT_PATTERN,
  formatMoney,
  fromMinorUnits,
  percentOf,
  subtractMoney,
  sumMoney,
  toMinorUnits,
} from "@/lib/money";
import type { InvestigationGroup, QuickBillCase } from "./case-state";

/**
 * What a quick bill comes to, exactly.
 *
 * **Every figure here is integer paise through `bigint`** (`lib/money.ts`),
 * which is the browser's one sanctioned piece of money arithmetic — the
 * running total shown while a bill is still being assembled, before
 * anything has been saved (AGENTS.md, docs/DATABASE.md §2). The server
 * arrives at the same figures independently in PostgreSQL, and the two must
 * agree to the paisa; that is the whole reason nothing here parses an
 * amount to `number`.
 *
 * ## Two levels of discount, because the screen has two
 *
 * A group's discount is a concession on one department's work; the bill's
 * is a concession on the whole thing. They are different conversations at
 * the counter, so they are different fields, and both subtract.
 *
 * `CreateInvoiceDto.additionalDiscount` is an absolute amount and takes no
 * percentage, and says why: the multiplication has to happen in front of
 * the person making it. So a percentage here is resolved to rupees by
 * `percentOf` and the resulting amount is what is displayed and what would
 * be sent.
 *
 * ## Received is derived, never a second editable figure
 *
 * Money is taken per group, and the panel's "Amount received" is their sum.
 * Two editable fields that must agree is precisely what this system refuses
 * everywhere else — `order_items.net_amount` and `invoices.total` are
 * generated columns for the same reason, and a CHECK constraint refuses an
 * invoice whose paid amount disagrees with its payments.
 */
export interface CaseFigures {
  /** What the chosen investigations cost, before any concession. */
  total: string;
  /** The groups' own discounts, summed. */
  groupDiscount: string;
  /** The bill's discount, resolved to an amount whichever way it was typed. */
  billDiscount: string;
  collectionCharge: string;
  /** total − groupDiscount − billDiscount + collectionCharge. */
  netPayable: string;
  /** The groups' `paid`, summed. */
  received: string;
  /** netPayable − received. Negative means more was taken than is owed. */
  balance: string;
}

/** What one group's chosen investigations cost. */
export function groupTotal(group: InvestigationGroup): string {
  return sumMoney(group.chosen.map((test) => test.price));
}

/** What is still owed on one group — its own total, less its own money. */
export function groupDue(group: InvestigationGroup): string {
  return fromMinorUnits(
    toMinorUnits(groupTotal(group)) - toMinorUnits(group.discount) - toMinorUnits(group.paid),
  );
}

export function caseFigures(bill: QuickBillCase): CaseFigures {
  const total = sumMoney(bill.groups.map(groupTotal));
  const groupDiscount = sumMoney(bill.groups.map((group) => group.discount));
  const received = sumMoney(bill.groups.map((group) => group.paid));
  const collectionCharge = sumMoney([bill.collectionCharge]);

  // A percentage is taken of the full price of the work, not of what is
  // left after the groups' own concessions: "ten per cent off" at a counter
  // means ten per cent of the bill, and compounding it onto an earlier
  // discount is not what either party said.
  const billDiscount =
    bill.discountMode === "PERCENT" ? percentOf(total, bill.discount) : sumMoney([bill.discount]);

  const netPayable = fromMinorUnits(
    toMinorUnits(total) -
      toMinorUnits(groupDiscount) -
      toMinorUnits(billDiscount) +
      toMinorUnits(collectionCharge),
  );

  return {
    total,
    groupDiscount,
    billDiscount,
    collectionCharge,
    netPayable,
    received,
    balance: subtractMoney(netPayable, received),
  };
}

/**
 * What is wrong with the money, field by field.
 *
 * Near the field it is about, which is what docs/DESIGN.md §20 asks for,
 * and in the words of the rule refusing it. Each of these is a rule the
 * server holds too — `AMOUNT_PATTERN` is `OrderItemDto`'s own, a discount
 * exceeding its line is a CHECK constraint, and `paid_amount <= total` is
 * another. Asking here only moves the same refusal earlier, to before the
 * clerk has committed in front of the patient.
 */
export interface CaseProblems {
  /** Keyed by `departmentId`. */
  groups: Record<string, { paid?: string; discount?: string }>;
  discount?: string;
  collectionCharge?: string;
  balance?: string;
}

/** The server's own shape for an amount, or a sentence saying so. */
function malformed(typed: string): string | null {
  if (typed.trim() === "") return null;
  return AMOUNT_PATTERN.test(typed.trim())
    ? null
    : "An amount with at most two decimal places, and no minus sign.";
}

export function caseProblems(bill: QuickBillCase): CaseProblems {
  const problems: CaseProblems = { groups: {} };
  const figures = caseFigures(bill);

  for (const group of bill.groups) {
    const total = groupTotal(group);
    const entry: { paid?: string; discount?: string } = {};

    const badDiscount = malformed(group.discount);
    if (badDiscount !== null) entry.discount = badDiscount;
    else if (toMinorUnits(group.discount) > toMinorUnits(total)) {
      entry.discount = `More than the ${formatMoney(total)} this group costs.`;
    }

    const badPaid = malformed(group.paid);
    if (badPaid !== null) entry.paid = badPaid;
    else if (entry.discount === undefined) {
      const owed = subtractMoney(total, group.discount);
      if (toMinorUnits(group.paid) > toMinorUnits(owed)) {
        entry.paid = `More than the ${formatMoney(owed)} this group comes to.`;
      }
    }

    if (entry.paid !== undefined || entry.discount !== undefined) {
      problems.groups[group.departmentId] = entry;
    }
  }

  if (bill.discountMode === "PERCENT") {
    const bad = malformed(bill.discount);
    if (bad !== null) problems.discount = bad;
    else if (toMinorUnits(bill.discount) > toMinorUnits("100")) {
      problems.discount = "A percentage between 0 and 100.";
    }
  } else {
    const bad = malformed(bill.discount);
    if (bad !== null) problems.discount = bad;
    else {
      const left = subtractMoney(figures.total, figures.groupDiscount);
      if (toMinorUnits(figures.billDiscount) > toMinorUnits(left)) {
        problems.discount = `More than the ${formatMoney(left)} left to discount.`;
      }
    }
  }

  const badCharge = malformed(bill.collectionCharge);
  if (badCharge !== null) problems.collectionCharge = badCharge;

  // The database refuses an invoice paid past its total, so a bill that
  // collected more than it asks for cannot be saved. Said here, where the
  // figure that caused it is still on screen.
  if (toMinorUnits(figures.balance) < 0n) {
    problems.balance = `${formatMoney(fromMinorUnits(-toMinorUnits(figures.balance)))} more has been taken than this bill comes to.`;
  }

  return problems;
}

/** Whether anything at all is wrong, for the control that commits. */
export function hasProblem(problems: CaseProblems): boolean {
  return (
    Object.keys(problems.groups).length > 0 ||
    problems.discount !== undefined ||
    problems.collectionCharge !== undefined ||
    problems.balance !== undefined
  );
}
