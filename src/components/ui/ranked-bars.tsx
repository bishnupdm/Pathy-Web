import type { ReactNode } from "react";

import { formatMoney, toMinorUnits } from "@/lib/money";

export interface RankedRow {
  key: string;
  name: ReactNode;
  /** "12 payments". Beside the amount, in quieter ink. */
  note?: string;
  amount: string;
}

/**
 * Amounts in order of size, each over a bar of its share of the largest.
 *
 * The bar repeats the figure above it, so it is hidden from assistive
 * technology.
 */
export function RankedBars({ rows, empty }: { rows: readonly RankedRow[]; empty: string }) {
  if (rows.length === 0) return <p className="text-small text-ink-muted">{empty}</p>;

  const amounts = rows.map((row) => toMinorUnits(row.amount));
  const largest = amounts.reduce((most, amount) => (amount > most ? amount : most), 0n);

  return (
    <ul className="flex flex-col gap-md">
      {rows.map((row, index) => (
        <li key={row.key} className="flex flex-col gap-xs">
          <span className="flex items-baseline justify-between gap-md text-small">
            <span className="min-w-0 break-words text-ink">{row.name}</span>
            <span className="shrink-0 text-right whitespace-nowrap" data-numeric>
              {row.note ? (
                <span className="mr-sm text-caption text-ink-muted">{row.note}</span>
              ) : null}
              <span className="font-medium text-ink">{formatMoney(row.amount)}</span>
            </span>
          </span>
          <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-pill bg-surface-subtle">
            <span
              className="block h-full rounded-pill bg-chart-1"
              style={{ width: `${String(shareOf(amounts[index] ?? 0n, largest))}%` }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A width, not a figure: worked out in paise, whole percent. */
const shareOf = (part: bigint, whole: bigint): number =>
  whole <= 0n || part <= 0n ? 0 : Number((part * 100n) / whole);
