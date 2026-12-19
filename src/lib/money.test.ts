import { describe, expect, it } from "vitest";

import { fromMinorUnits, percentOf, subtractMoney, sumMoney, toMinorUnits } from "./money";

/**
 * The browser's only money arithmetic.
 *
 * Every figure here is also arrived at independently by PostgreSQL, and the
 * two must agree to the paisa — so these cases are the ones a double would
 * get wrong, not a round sample.
 */
describe("decimal strings in and out of paise", () => {
  it("survives the value a double cannot represent", () => {
    expect(toMinorUnits("0.1")).toBe(10n);
    expect(fromMinorUnits(10n)).toBe("0.10");
  });

  it("adds a column of them without drifting", () => {
    // 0.1 + 0.2 is 0.30000000000000004 in double precision.
    expect(sumMoney(["0.1", "0.2"])).toBe("0.30");
  });

  it("reads a malformed figure as zero rather than NaN", () => {
    expect(toMinorUnits("not money")).toBe(0n);
  });
});

describe("a percentage of an amount", () => {
  it("multiplies a fractional percentage out exactly", () => {
    expect(percentOf("300.00", "12.5")).toBe("37.50");
  });

  it("rounds down, so a discount never exceeds what was offered", () => {
    // 10% of 10.05 is 1.005 — a paisa that cannot be paid.
    expect(percentOf("10.05", "10")).toBe("1.00");
  });

  it("is the whole amount at a hundred per cent", () => {
    expect(percentOf("1234.56", "100")).toBe("1234.56");
  });

  it("is nothing at zero, and nothing of nothing", () => {
    expect(percentOf("500.00", "0")).toBe("0.00");
    expect(percentOf("0.00", "50")).toBe("0.00");
  });

  it("leaves a balance that still subtracts exactly", () => {
    const discount = percentOf("999.99", "33.33");
    expect(discount).toBe("333.29");
    expect(subtractMoney("999.99", discount)).toBe("666.70");
  });
});
