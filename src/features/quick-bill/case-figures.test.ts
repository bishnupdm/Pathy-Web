import { describe, expect, it } from "vitest";

import type { OrderableTest } from "@/features/orders/types";
import { caseFigures, caseProblems, groupDue, groupTotal, hasProblem } from "./case-figures";
import { EMPTY_QUICK_BILL_CASE, emptyGroup } from "./case-state";
import type { InvestigationGroup, QuickBillCase } from "./case-state";

function test(name: string, price: string): OrderableTest {
  return {
    id: name,
    name,
    code: name.toUpperCase(),
    price,
    departmentId: "lab",
    requiresSpecimen: true,
    sampleTypeId: "st-1",
    containerId: null,
    resultType: "QUANTITATIVE",
    turnaroundTime: null,
  };
}

function group(overrides: Partial<InvestigationGroup> = {}): InvestigationGroup {
  return { ...emptyGroup("lab", "LAB"), ...overrides };
}

function bill(overrides: Partial<QuickBillCase> = {}): QuickBillCase {
  return { ...EMPTY_QUICK_BILL_CASE, ...overrides };
}

/**
 * The counter's running total.
 *
 * PostgreSQL arrives at the same figures independently once the bill is
 * saved, and the two must agree to the paisa — so these cases are the ones
 * a double gets wrong and the ones a real counter actually hits.
 */
describe("what a group comes to", () => {
  it("sums its investigations exactly", () => {
    const lab = group({ chosen: [test("ADA", "100.00"), test("FBS", "100.00")] });
    expect(groupTotal(lab)).toBe("200.00");
  });

  it("is nothing when nothing has been chosen", () => {
    expect(groupTotal(group())).toBe("0.00");
  });

  it("owes nothing once it has been paid in full", () => {
    const lab = group({ chosen: [test("ADA", "100.00"), test("FBS", "100.00")], paid: "200" });
    expect(groupDue(lab)).toBe("0.00");
  });

  it("takes its own discount off what is due", () => {
    const lab = group({ chosen: [test("ADA", "100.00")], discount: "25.50", paid: "50" });
    expect(groupDue(lab)).toBe("24.50");
  });
});

describe("what the bill comes to", () => {
  it("totals across every group", () => {
    const figures = caseFigures(
      bill({
        groups: [
          group({ chosen: [test("ADA", "100.00"), test("FBS", "100.00")], paid: "200" }),
          group({ departmentId: "usg", label: "USG", chosen: [test("Echo", "1800.00")] }),
        ],
      }),
    );

    expect(figures.total).toBe("2000.00");
    expect(figures.received).toBe("200.00");
    expect(figures.balance).toBe("1800.00");
  });

  it("adds a collection charge to what is owed rather than to the price", () => {
    const figures = caseFigures(
      bill({ groups: [group({ chosen: [test("ADA", "100.00")] })], collectionCharge: "50" }),
    );

    expect(figures.total).toBe("100.00");
    expect(figures.netPayable).toBe("150.00");
  });

  it("resolves a percentage to rupees, which is what gets agreed and sent", () => {
    const figures = caseFigures(
      bill({
        groups: [group({ chosen: [test("Echo", "1800.00")] })],
        discount: "12.5",
        discountMode: "PERCENT",
      }),
    );

    expect(figures.billDiscount).toBe("225.00");
    expect(figures.netPayable).toBe("1575.00");
  });

  it("takes a percentage of the price, not of what an earlier discount left", () => {
    // "Ten per cent off" at a counter means ten per cent of the bill.
    // Compounding it onto the group's own concession is not what was said.
    const figures = caseFigures(
      bill({
        groups: [group({ chosen: [test("Echo", "1000.00")], discount: "100" })],
        discount: "10",
        discountMode: "PERCENT",
      }),
    );

    expect(figures.billDiscount).toBe("100.00");
    expect(figures.netPayable).toBe("800.00");
  });

  it("does not drift over the amounts a double cannot represent", () => {
    const figures = caseFigures(
      bill({
        groups: [
          group({ chosen: [test("A", "0.10"), test("B", "0.20")] }),
          group({ departmentId: "usg", label: "USG", chosen: [test("C", "0.10")] }),
        ],
      }),
    );

    expect(figures.total).toBe("0.40");
  });

  it("reports a negative balance when more was taken than is owed", () => {
    const figures = caseFigures(
      bill({ groups: [group({ chosen: [test("ADA", "100.00")], paid: "150" })] }),
    );

    expect(figures.balance).toBe("-50.00");
  });
});

describe("what the counter is refused", () => {
  it("passes a bill with nothing wrong with it", () => {
    expect(
      hasProblem(caseProblems(bill({ groups: [group({ chosen: [test("ADA", "100.00")] })] }))),
    ).toBe(false);
  });

  it("refuses a group discount larger than the group", () => {
    const problems = caseProblems(
      bill({ groups: [group({ chosen: [test("ADA", "100.00")], discount: "150" })] }),
    );
    expect(problems.groups.lab?.discount).toMatch(/More than/);
  });

  it("refuses money taken past what a group comes to", () => {
    const problems = caseProblems(
      bill({ groups: [group({ chosen: [test("ADA", "100.00")], discount: "20", paid: "90" })] }),
    );
    expect(problems.groups.lab?.paid).toMatch(/More than the ₹80.00/);
  });

  it("refuses an amount the server's own pattern would refuse", () => {
    const problems = caseProblems(
      bill({ groups: [group({ chosen: [test("ADA", "100.00")], paid: "-5" })] }),
    );
    expect(problems.groups.lab?.paid).toMatch(/no minus sign/);
  });

  it("refuses a percentage over a hundred", () => {
    const problems = caseProblems(
      bill({
        groups: [group({ chosen: [test("ADA", "100.00")] })],
        discount: "120",
        discountMode: "PERCENT",
      }),
    );
    expect(problems.discount).toBe("A percentage between 0 and 100.");
  });

  it("refuses a bill discount beyond what the groups left to discount", () => {
    const problems = caseProblems(
      bill({
        groups: [group({ chosen: [test("ADA", "100.00")], discount: "60" })],
        discount: "50",
      }),
    );
    expect(problems.discount).toMatch(/More than the ₹40.00/);
  });

  it("refuses a bill that has collected more than it asks for", () => {
    // `paid_amount <= total` is a CHECK constraint; this is the same
    // refusal, before the money is in the drawer.
    const problems = caseProblems(
      bill({ groups: [group({ chosen: [test("ADA", "100.00")], paid: "100" })], discount: "30" }),
    );
    expect(problems.balance).toMatch(/₹30.00 more has been taken/);
  });
});
