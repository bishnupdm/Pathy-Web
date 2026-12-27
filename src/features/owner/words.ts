import { formatMoney } from "@/lib/money";
import type { Cycle, Plan } from "./types";

const COUNT = new Intl.NumberFormat("en-IN");

export const counted = (count: number, one: string, many = `${one}s`): string =>
  `${COUNT.format(count)} ${count === 1 ? one : many}`;

/** `₹2,499`, with the paise only where there are some. */
export const price = (amount: string): string => formatMoney(amount).replace(/\.00$/, "");

export const PER: Record<Cycle, string> = { MONTHLY: "a month", YEARLY: "a year" };
export const PAID: Record<Cycle, string> = { MONTHLY: "monthly", YEARLY: "yearly" };

/** What a plan allows, a line each. `has` is false for something it leaves out. */
export function allows({
  maxCasesPerMonth: cases,
  maxBranches: branches,
  reportsIncluded: reports,
}: Pick<Plan, "maxCasesPerMonth" | "maxBranches" | "reportsIncluded">) {
  return [
    {
      has: true,
      words: cases === null ? "No limit on cases" : `${counted(cases, "new case")} a month`,
    },
    {
      has: true,
      words: branches === null ? "No limit on branches" : counted(branches, "branch", "branches"),
    },
    { has: reports, words: reports ? "PDF reports to print and send" : "No PDF reports" },
  ];
}
