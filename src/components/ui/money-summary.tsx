import type { ReactNode } from "react";

/**
 * Subtotal, discount, tax, total, paid, balance — docs/DESIGN.md §37, §38,
 * §68.
 *
 * ## It cannot calculate, by construction
 *
 * Every row takes an **already-formatted string**. There is no arithmetic
 * here and there is nowhere to put any: amounts are `NUMERIC` in PostgreSQL,
 * arrive as strings, and are handed to `Intl` by `formatMoney` without ever
 * becoming a JavaScript number (AGENTS.md, Money; docs/DATABASE.md §2).
 *
 * The two places the browser is allowed to add money up — the order
 * builder's running total and the payment drawer's balance check — do it in
 * integer paise through `bigint` in `lib/money.ts`, and hand the result here
 * as a string like everything else.
 *
 * ## The emphasised row
 *
 * On an invoice the balance is what the screen is for, and §38 wants it
 * unmistakable. `emphasis` makes exactly one row dominant; more than one
 * emphasised row is no emphasis at all.
 */
export interface MoneyRow {
  label: string;
  /** A formatted decimal string. Never a number. */
  value: string;
  emphasis?: boolean;
  /** A deduction, shown with a leading minus and quieter ink. */
  negative?: boolean;
  /** One line under the label — "3 payments", "after 10% discount". */
  note?: ReactNode;
}

export function MoneySummary({
  rows,
  caption,
  className = "",
}: {
  rows: readonly MoneyRow[];
  /** Names the block for assistive technology — "Invoice totals". */
  caption: string;
  className?: string;
}) {
  return (
    <dl
      aria-label={caption}
      className={`flex flex-col gap-sm rounded-xl border border-border bg-surface px-xl py-lg ${className}`}
    >
      {rows.map((row) => (
        <div
          key={row.label}
          className={
            "flex items-baseline justify-between gap-md " +
            // A separating rule above the emphasised row, which is where a
            // reader's eye should stop.
            (row.emphasis ? "mt-xs border-t border-border pt-md" : "")
          }
        >
          <dt
            className={
              row.emphasis ? "text-body font-semibold text-ink" : "text-small text-ink-secondary"
            }
          >
            {row.label}
            {row.note ? (
              <span className="mt-[2px] block text-caption font-normal text-ink-muted">
                {row.note}
              </span>
            ) : null}
          </dt>

          <dd
            data-numeric
            className={
              row.emphasis
                ? "text-section-title font-semibold text-ink"
                : row.negative
                  ? "text-small text-ink-muted"
                  : "text-small text-ink-secondary"
            }
          >
            {row.negative ? `−${row.value}` : row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
