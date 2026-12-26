import type { ReactNode } from "react";

import { formatMoney, toMinorUnits } from "@/lib/money";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { moneyOf } from "@/components/ui/totals-strip";
import type { Total } from "@/components/ui/totals-strip";
import type { Takings } from "./types";

export function NoAccess({ to }: { to: string }) {
  return (
    <Alert tone="info" title={`No access to ${to}`}>
      You do not have permission to view this. An administrator can grant it.
    </Alert>
  );
}

/** In place of the figures, never above them: zeros under an error are a claim. */
export function LoadFailed({
  what,
  reason = "Check the connection and try again.",
  onRetry,
}: {
  what: string;
  reason?: string;
  onRetry: () => void;
}) {
  return (
    <Alert
      tone="error"
      title={`Could not load ${what}`}
      action={
        <Button type="button" size="sm" onClick={onRetry}>
          Try again
        </Button>
      }
    >
      {reason}
    </Alert>
  );
}

const isZero = (amount: string): boolean => toMinorUnits(amount) === 0n;

/** Received in green and owed in yellow, wherever a row states them. Nothing is a dash. */
export function Amount({
  value,
  tone = "plain",
}: {
  value: string;
  tone?: "plain" | "received" | "due" | "left";
}) {
  if (isZero(value)) return <span className="text-ink-muted">—</span>;
  const colour =
    tone === "received"
      ? "text-success"
      : tone === "due"
        ? "text-amount-due"
        : tone === "left" && value.startsWith("-")
          ? "text-error"
          : "text-ink";
  return <span className={`whitespace-nowrap ${colour}`}>{formatMoney(value)}</span>;
}

/** Billed, received, spent and left over. The last two only when they may be seen. */
export function takingsTotals(
  totals: Takings | undefined,
  { spends, notes = {} }: { spends: boolean; notes?: Partial<Record<keyof Takings, ReactNode>> },
): Total[] {
  const figures: Total[] = [
    {
      label: "Cases",
      value: totals && String(totals.cases),
      note: notes.cases,
    },
    { label: "Billed", value: moneyOf(totals?.billed), note: notes.billed },
    { label: "Received", value: moneyOf(totals?.received), note: notes.received, tone: "received" },
  ];
  if (spends) {
    figures.push(
      { label: "Spent", value: moneyOf(totals?.spent), note: notes.spent },
      {
        label: "Left over",
        value: moneyOf(totals?.net),
        note: notes.net,
        tone: totals?.net?.startsWith("-") ? "negative" : "plain",
      },
    );
  }
  return figures;
}
