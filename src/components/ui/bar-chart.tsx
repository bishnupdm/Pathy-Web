"use client";

import { useState } from "react";

import { niceScale, shortRupees } from "@/lib/chart-scale";
import { formatMoney } from "@/lib/money";
import { useMediaQuery } from "@/lib/use-media-query";
import { mediaQuery } from "@/styles/breakpoints";

const FILLS = ["bg-chart-1", "bg-chart-2"] as const;
const HEIGHT = 220;

export interface BarChartPoint {
  key: string;
  /** Under the axis: "12 Dec". */
  label: string;
  /** Heads the details: "Week from 12 Dec 2026". */
  title: string;
  /** One decimal string per series, in the series' order. */
  bars: readonly string[];
  /** Said with the bars and not drawn: "Cases", "Spent". */
  also?: readonly { label: string; value: string }[];
}

/**
 * Money over time as bars, one or two series side by side.
 *
 * Pointing at a day, or moving along with the arrow keys, states every
 * figure for it. Pair it with a table of the same rows.
 */
export function BarChart({
  label,
  series,
  points,
}: {
  label: string;
  series: readonly string[];
  points: readonly BarChartPoint[];
}) {
  const [active, setActive] = useState<number | null>(null);
  const phone = useMediaQuery(mediaQuery.mobile);

  const { top, ticks } = niceScale(
    Math.max(0, ...points.flatMap((point) => point.bars.map(Number))),
  );
  // Labels are thinned rather than turned or shrunk.
  const every = Math.ceil(points.length / (phone ? 4 : 8));
  const shown = active === null ? undefined : points[active];

  function onKeyDown(event: React.KeyboardEvent): void {
    const last = points.length - 1;
    const moves: Partial<Record<string, number>> = {
      ArrowRight: Math.min(last, (active ?? -1) + 1),
      ArrowLeft: Math.max(0, (active ?? last + 1) - 1),
      Home: 0,
      End: last,
    };
    const next = moves[event.key];
    if (next !== undefined) {
      event.preventDefault();
      setActive(next);
    } else if (event.key === "Escape") setActive(null);
  }

  return (
    <div className="flex flex-col gap-md">
      <ul className="flex flex-wrap gap-x-lg gap-y-xs text-caption text-ink-secondary">
        {series.map((name, index) => (
          <li key={name} className="flex items-center gap-xs">
            <span aria-hidden="true" className={`size-2.5 rounded-xs ${FILLS[index] ?? ""}`} />
            {name}
          </li>
        ))}
      </ul>

      <div
        role="group"
        aria-label={`${label}. Use the arrow keys to read each one.`}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onBlur={() => setActive(null)}
        onPointerLeave={() => setActive(null)}
        className="relative pb-6 pl-12"
      >
        <div className="relative" style={{ height: HEIGHT }}>
          {ticks.map((tick) => (
            <div
              key={tick}
              aria-hidden="true"
              className="absolute inset-x-0 border-t border-border"
              style={{ bottom: `${String((tick / top) * 100)}%` }}
            >
              <span
                className="absolute right-full mr-sm -translate-y-1/2 text-caption whitespace-nowrap text-ink-muted"
                data-numeric
              >
                {shortRupees(tick)}
              </span>
            </div>
          ))}

          <div className="absolute inset-0 flex">
            {points.map((point, index) => (
              <div
                key={point.key}
                data-point={point.key}
                onPointerEnter={() => setActive(index)}
                onPointerDown={() => setActive(index)}
                className={
                  "relative flex h-full min-w-0 flex-1 items-end justify-center gap-[2px] px-[1px] " +
                  (index === active ? "bg-primary-soft/40" : "")
                }
              >
                {point.bars.map((amount, bar) => (
                  <span
                    key={series[bar]}
                    aria-hidden="true"
                    className={`max-w-[24px] min-w-0 flex-1 rounded-t-sm ${FILLS[bar] ?? ""}`}
                    style={{ height: `${String((Math.max(0, Number(amount)) / top) * 100)}%` }}
                  />
                ))}
                {index % every === 0 ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-full left-1/2 mt-xs -translate-x-1/2 text-caption whitespace-nowrap text-ink-muted"
                  >
                    {point.label}
                  </span>
                ) : null}
              </div>
            ))}
          </div>

          <div role="status">
            {shown ? (
              <div
                className="pointer-events-none absolute top-0 z-10 w-max max-w-[240px] rounded-lg border border-border bg-surface px-md py-sm shadow-popover"
                style={besides(active ?? 0, points.length)}
              >
                <p className="mb-xs text-caption font-semibold text-ink">{shown.title}</p>
                <dl className="grid grid-cols-[auto_auto] gap-x-lg gap-y-[2px] text-caption">
                  {shown.bars.map((amount, bar) => (
                    <div key={series[bar]} className="contents">
                      <dt className="flex items-center gap-xs text-ink-secondary">
                        <span
                          aria-hidden="true"
                          className={`size-2 rounded-xs ${FILLS[bar] ?? ""}`}
                        />
                        {series[bar]}
                      </dt>
                      <dd className="text-right font-medium text-ink" data-numeric>
                        {formatMoney(amount)}
                      </dd>
                    </div>
                  ))}
                  {shown.also?.map((fact) => (
                    <div key={fact.label} className="contents">
                      <dt className="text-ink-secondary">{fact.label}</dt>
                      <dd className="text-right font-medium text-ink" data-numeric>
                        {fact.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Beside the bars it describes, on whichever side has the room. */
function besides(index: number, count: number): React.CSSProperties {
  return index < count / 2
    ? { left: `calc(${String(((index + 1) / count) * 100)}% + 6px)` }
    : { right: `calc(${String(((count - index) / count) * 100)}% + 6px)` };
}
