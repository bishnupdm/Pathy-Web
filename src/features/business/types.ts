import type { ExpenseCategory } from "@/features/expenses/types";
import type { PaymentMethod } from "@/features/billing/types";

/** `GET /business/*` (docs/API.md §23). Amounts are decimal strings. */

export interface Takings {
  cases: number;
  billed: string;
  received: string;
  /** Absent for a reader without `expense:read`. */
  spent?: string;
  net?: string;
}

export interface DailyBusiness {
  totals: Takings;
  days: (Takings & { day: string })[];
  methods: { method: PaymentMethod; count: number; amount: string }[];
  collectors: { name: string | null; count: number; amount: string }[];
  categories?: { category: ExpenseCategory; count: number; amount: string }[];
}

interface Ranked {
  name: string;
  count: number;
  value: string;
}

export interface BusinessAnalysis {
  by: "day" | "week" | "month";
  totals: Takings;
  previous: {
    from: string;
    to: string;
    totals: Takings;
    /** Percent, or null where there was nothing before to compare with. */
    change: Partial<Record<keyof Takings, string | null>>;
  } | null;
  trend: (Takings & { start: string })[];
  patients: { total: number; new: number } | null;
  tests: Ranked[];
  departments: Ranked[];
  packages: Ranked[];
  branches: (Takings & { id: string; name: string })[];
}

export interface ReferralRow {
  /** Null is a patient who came by themselves. */
  doctor: { id: string; name: string; phone: string | null } | null;
  cases: number;
  patients: number;
  billed: string;
  received: string;
  due: string;
  /** Percent of everything billed. */
  share: string;
  lastCaseAt: string;
}

export interface ReferralSummary {
  doctors: number;
  cases: number;
  referredCases: number;
  billed: string;
  referredBilled: string;
  received: string;
  due: string;
}

/** `GET /orders/money` */
export interface CaseMoney {
  cases: number;
  price: string;
  discount: string;
  value: string;
  received: string;
  due: string;
  notBilled: { cases: number; value: string };
}

export const BILL_AGES = ["0_7", "8_30", "31_90", "OVER_90"] as const;
export type BillAge = (typeof BILL_AGES)[number];

export const AGE_LABEL: Record<BillAge, string> = {
  "0_7": "0–7 days",
  "8_30": "8–30 days",
  "31_90": "31–90 days",
  OVER_90: "Over 90 days",
};

/** `GET /invoices/ageing` */
export type BillAgeing = Record<BillAge, { count: number; due: string }>;
