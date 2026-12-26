import type { ReactNode } from "react";

import { formatMoney } from "@/lib/money";

const TONES = {
  plain: "text-ink",
  received: "text-success",
  due: "text-amount-due",
  /** A figure below zero. */
  negative: "text-error",
};

export interface Total {
  label: string;
  /** As it should read. `undefined` while it is being added up: a dash. */
  value: string | undefined;
  note?: ReactNode;
  tone?: keyof typeof TONES;
}

export const moneyOf = (amount: string | undefined): string | undefined =>
  amount === undefined ? undefined : formatMoney(amount);

/**
 * What a list adds up to: a few figures side by side in one white card, or as
 * the top band of a card that is already there (`inset`).
 */
export function TotalsStrip({
  label,
  totals,
  inset = false,
}: {
  label: string;
  totals: readonly Total[];
  inset?: boolean;
}) {
  return (
    <div
      className={
        inset
          ? "border-b border-border"
          : "overflow-hidden rounded-xl border border-border bg-surface"
      }
    >
      <dl
        aria-label={label}
        aria-busy={totals.some((total) => total.value === undefined)}
        // The gaps show the colour behind them, so the rules follow any wrapping.
        className="flex flex-wrap gap-px bg-border"
      >
        {totals.map(({ label: name, value, note, tone = "plain" }) => (
          <div
            key={name}
            className="flex min-w-0 flex-1 basis-[150px] flex-col gap-xs bg-surface px-lg py-md"
          >
            <dt className="text-caption text-ink-muted">{name}</dt>
            <dd className="flex flex-wrap items-baseline gap-x-sm">
              <span className={`text-card-title ${TONES[tone]}`} data-numeric>
                {value ?? "—"}
              </span>
              {note ? <span className="text-caption text-ink-muted">{note}</span> : null}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
