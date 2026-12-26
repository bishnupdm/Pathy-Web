import Link from "next/link";
import { Banknote, ClipboardList, Hourglass, Receipt, type LucideIcon } from "lucide-react";

import type { MetricKey } from "./use-persona";

/**
 * The day's figures, a card each — docs/DESIGN.md §25, §26.
 *
 * Every card links to the list behind its figure, and one the reader may not
 * see is absent rather than zero.
 */
export interface Metric {
  key: MetricKey;
  label: string;
  /** Already formatted. Money arrives as a decimal string, never a number. */
  value: string;
  support: string;
  href: string;
}

const ICONS: Partial<Record<MetricKey, LucideIcon>> = {
  ordersToday: ClipboardList,
  billedToday: Receipt,
  receivedToday: Banknote,
  outstanding: Hourglass,
};

export function StatCards({ totals }: { totals: readonly Metric[] }) {
  if (totals.length === 0) return null;

  return (
    <ul
      aria-label="Key figures"
      className="grid grid-cols-2 gap-sm tablet:gap-lg desktop:auto-cols-fr desktop:grid-flow-col desktop:grid-cols-none"
    >
      {totals.map((metric) => {
        const Icon = ICONS[metric.key] ?? ClipboardList;
        return (
          // The card's own width sets the size of the figure, so that an amount
          // is never broken across two lines.
          <li key={metric.key} className="@container min-w-0">
            <Link
              href={metric.href}
              className="flex h-full flex-col rounded-xl border border-border bg-surface px-lg py-md transition-colors duration-fast hover:border-border-strong tablet:px-xl tablet:py-lg"
            >
              <span className="flex items-center justify-between gap-sm">
                <span className="text-label text-ink-secondary">{metric.label}</span>
                <span className="hidden size-8 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary @min-[200px]:flex">
                  <Icon aria-hidden="true" className="size-4" />
                </span>
              </span>
              <span className="mt-xs text-card-title break-words text-ink @min-[200px]:text-page-title @min-[260px]:text-metric">
                {metric.value}
              </span>
              <span className="mt-xs text-caption text-ink-muted">{metric.support}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
