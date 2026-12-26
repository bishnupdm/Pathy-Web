import type { PaymentMethod } from "@/features/billing/types";

export const EXPENSE_CATEGORIES = [
  "REAGENTS",
  "CONSUMABLES",
  "SALARY",
  "RENT",
  "UTILITIES",
  "EQUIPMENT",
  "MAINTENANCE",
  "OUTSIDE_LAB",
  "TRANSPORT",
  "OFFICE",
  "MARKETING",
  "TAXES",
  "OTHER",
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  REAGENTS: "Reagents and kits",
  CONSUMABLES: "Consumables",
  SALARY: "Salaries",
  RENT: "Rent",
  UTILITIES: "Electricity, water and internet",
  EQUIPMENT: "Equipment",
  MAINTENANCE: "Repairs and service",
  OUTSIDE_LAB: "Outside laboratories",
  TRANSPORT: "Transport and courier",
  OFFICE: "Office and stationery",
  MARKETING: "Marketing",
  TAXES: "Taxes and fees",
  OTHER: "Other",
};

/** `GET /expenses` (docs/API.md §23). */
export interface Expense {
  id: string;
  branchId: string;
  /** A calendar date, `YYYY-MM-DD`. */
  expenseDate: string;
  category: ExpenseCategory;
  amount: string;
  method: PaymentMethod;
  paidTo: string | null;
  reference: string | null;
  note: string | null;
  /** A voided one stays on the list and counts towards nothing. */
  status: "RECORDED" | "VOIDED";
  voidReason: string | null;
  version: number;
  branch: { id: string; name: string } | null;
  recordedBy: string | null;
}

export interface ExpenseSummary {
  count: number;
  total: string;
  categories: { category: ExpenseCategory; count: number; total: string }[];
}
