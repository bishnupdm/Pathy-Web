import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { canCancel, standing, stepFor } from "./plan-steps";
import type { Offer, Plan, PlanView, PlatformInvoice } from "./types";
import { allows, price } from "./words";

const STANDARD: Plan = {
  id: "standard",
  name: "Standard",
  description: "",
  monthlyPrice: "2499.00",
  yearlyPrice: "24990.00",
  maxBranches: 3,
  maxCasesPerMonth: 2000,
  reportsIncluded: true,
};

const HAS = {
  id: "standard",
  name: "Standard",
  cycle: "MONTHLY" as const,
  price: "2499.00",
  maxBranches: 3,
  maxCasesPerMonth: 2000,
};

/** A laboratory with a month paid to 10 January, and nothing waiting. */
const view = (over: Partial<PlanView> = {}): PlanView => ({
  stage: "ACTIVE",
  coveredUntil: "2027-01-10T06:00:00.000Z",
  restrictedFrom: "2027-01-17T06:00:00.000Z",
  cancelled: false,
  plan: HAS,
  next: null,
  reportsIncluded: true,
  usage: { branches: 1, casesThisMonth: 7 },
  details: null,
  onSale: true,
  payOnline: true,
  taxRate: "18.00",
  plans: [],
  invoices: [],
  seller: { name: "", email: "", phone: "" },
  states: {},
  ...over,
});

const offer = (starts: Offer["starts"], over: Partial<Offer> = {}): Offer => ({
  cycle: "MONTHLY",
  price: "2499.00",
  credit: "0.00",
  starts,
  ...over,
});

const due = (over: Partial<PlatformInvoice> = {}): PlatformInvoice => ({
  id: "charge",
  status: "DUE",
  number: null,
  planName: "Large",
  cycle: "MONTHLY",
  startsWhenPaid: true,
  price: "5999.00",
  credit: "0.00",
  taxRate: "18.00",
  cgst: "0.00",
  sgst: "0.00",
  igst: "1079.82",
  total: "7078.82",
  dueAt: "2026-12-27T06:00:00.000Z",
  paidAt: null,
  periodStartsAt: null,
  periodEndsAt: null,
  paidHow: null,
  ...over,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-27T06:00:00.000Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("where a laboratory stands", () => {
  it.each([
    ["before plans are sold", { onSale: false, stage: "TRIAL", plan: null }, /not on sale yet/],
    ["on a trial", { stage: "TRIAL", plan: null }, /ends on 10 Jan 2027\. Choose a plan/],
    ["paid", {}, /^Paid until 10 Jan 2027\.$/],
    ["cancelled", { cancelled: true }, /will not renew\. New cases stop on that day/],
    [
      "changing",
      { next: { name: "Starter", cycle: "YEARLY" } },
      /Then it changes to Starter, yearly/,
    ],
    ["late", { stage: "DUE" }, /From 17 Jan 2027, new cases cannot be added until it is paid/],
    ["stopped", { stage: "RESTRICTED" }, /Results, reports and bills still work\. Pay to start/],
    ["stopped after a trial", { stage: "RESTRICTED", plan: null }, /Choose a plan to start again/],
    ["never on a plan", { stage: "NONE", plan: null }, /nothing stops/],
  ] as [string, Partial<PlanView>, RegExp][])("%s", (_, over, words) => {
    expect(standing(view(over)).words).toMatch(words);
  });

  it("calls a plan given away free, and offers no way to stop it", () => {
    const free = view({ plan: { ...HAS, price: "0.00" } });
    expect(standing(free).words).toBe("Free until 10 Jan 2027.");
    expect(canCancel(free)).toBe(false);
    expect(canCancel(view())).toBe(true);
  });
});

describe("what a plan's card offers", () => {
  it("is nothing for the plan they have, until its end is near", () => {
    expect(stepFor(view(), STANDARD, offer("CURRENT"))).toEqual({ says: "Your plan" });
    const ending = view({ coveredUntil: "2027-01-02T06:00:00.000Z" });
    expect(stepFor(ending, STANDARD, offer("CURRENT"))).toMatchObject({ label: "Renew Standard" });
  });

  it("is a way to pay for one that has run out", () => {
    const late = view({ stage: "DUE", coveredUntil: "2026-12-20T06:00:00.000Z" });
    expect(stepFor(late, STANDARD, offer("CURRENT"))).toMatchObject({ label: "Renew Standard" });
  });

  it("is a way back, from cancelling, changing, or a charge not wanted", () => {
    const labelIn = (over: Partial<PlanView>) => stepFor(view(over), STANDARD, offer("CURRENT"));
    expect(labelIn({ cancelled: true })).toMatchObject({ label: "Keep Standard" });
    expect(labelIn({ next: { name: "Starter", cycle: "MONTHLY" } })).toMatchObject({
      label: "Stay on Standard",
    });
    expect(labelIn({ invoices: [due()] })).toMatchObject({ label: "Stay on Standard" });
  });

  it("asks first only for what takes effect without paying", () => {
    const large = { ...STANDARD, name: "Large" };
    expect(stepFor(view(), large, offer("NEXT"))).toMatchObject({ confirm: true });
    expect(stepFor(view(), large, offer("BUY"))).not.toHaveProperty("confirm");
    expect(stepFor(view(), large, offer("TODAY"))).not.toHaveProperty("confirm");
  });

  it("says what has been chosen already", () => {
    const large = { ...STANDARD, name: "Large" };
    expect(stepFor(view({ invoices: [due()] }), large, offer("TODAY"))).toEqual({
      says: "Waiting for your payment",
    });
    // The same plan by the year is another thing to choose.
    expect(
      stepFor(view({ invoices: [due()] }), large, offer("TODAY", { cycle: "YEARLY" })),
    ).toMatchObject({ label: "Upgrade to Large" });
    expect(
      stepFor(view({ next: { name: "Large", cycle: "MONTHLY" } }), large, offer("NEXT")),
    ).toEqual({ says: "Starts on 10 Jan 2027" });
  });
});

describe("the words", () => {
  it("names each limit, or that there is none", () => {
    expect(allows(STANDARD).map(({ words }) => words)).toEqual([
      "2,000 new cases a month",
      "3 branches",
      "PDF reports to print and send",
    ]);
    expect(
      allows({ maxBranches: 1, maxCasesPerMonth: null, reportsIncluded: false }).map(
        ({ words }) => words,
      ),
    ).toEqual(["No limit on cases", "1 branch", "No PDF reports"]);
  });

  it("drops the paise only where there are none", () => {
    expect(price("2499.00")).toBe("₹2,499");
    expect(price("2499.50")).toBe("₹2,499.50");
  });
});
