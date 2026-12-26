import { describe, expect, it } from "vitest";

import type { Choice } from "@/features/orders/use-order-selection";
import { amountProblems, caseFigures } from "./case-figures";
import { EMPTY_QUICK_BILL_CASE } from "./case-state";
import type { QuickBillCase } from "./case-state";

function pack(price: string): Choice {
  return { kind: "package", item: { id: price, name: price, code: price, price } };
}

function bill(prices: string[], rest: Partial<QuickBillCase> = {}): QuickBillCase {
  return { ...EMPTY_QUICK_BILL_CASE, chosen: prices.map(pack), ...rest };
}

describe("what the bill comes to", () => {
  it("does not drift over the amounts a double cannot represent", () => {
    expect(caseFigures(bill(["0.10", "0.20"])).total).toBe("0.30");
  });

  it("takes the discount and the money received off", () => {
    expect(caseFigures(bill(["2000.00"], { discount: "100", received: "500" }))).toEqual({
      total: "2000.00",
      discount: "100.00",
      payable: "1900.00",
      received: "500.00",
      balance: "1400.00",
    });
  });

  it("resolves a percentage to rupees, which is what gets sent", () => {
    const figures = caseFigures(bill(["1800.00"], { discount: "12.5", discountMode: "PERCENT" }));
    expect(figures.discount).toBe("225.00");
    expect(figures.payable).toBe("1575.00");
  });

  it("keeps a full payment full when the bill changes after it", () => {
    const paid = bill(["100.00"], { payInFull: true });
    expect(caseFigures(paid).received).toBe("100.00");
    expect(caseFigures({ ...paid, chosen: [pack("100.00"), pack("50.00")] }).balance).toBe("0.00");
  });
});

describe("the amounts the counter is refused", () => {
  it("passes a bill with nothing wrong with it", () => {
    expect(amountProblems(bill(["100.00"], { discount: "10", received: "90" }))).toEqual({});
  });

  it("refuses more than there is to pay", () => {
    const problems = amountProblems(bill(["100.00"], { discount: "20", received: "90" }));
    expect(problems.received).toMatch(/More than the ₹80.00/);
  });

  it("refuses a discount past the total, or past a hundred per cent", () => {
    expect(amountProblems(bill(["100.00"], { discount: "150" })).discount).toMatch(/More than/);
    expect(
      amountProblems(bill(["100.00"], { discount: "120", discountMode: "PERCENT" })).discount,
    ).toBe("A percentage between 0 and 100.");
  });

  it("refuses an amount the server's own pattern would refuse", () => {
    expect(amountProblems(bill(["100.00"], { received: "-5" })).received).toMatch(/no minus sign/);
  });
});
