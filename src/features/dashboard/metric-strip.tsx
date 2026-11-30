import Link from "next/link";

import { Surface } from "@/components/ui/surface";

/**
 * The day's figures, as one instrument panel — docs/DESIGN.md §26,
 * docs/UI_IMPLEMENTATION_PLAN.md §E.3.
 *
 * ## One strip, not six cards
 *
 * Each figure used to be its own bordered white rectangle on a white-ish
 * canvas, so six of them gave the eye no entry point and made the screen
 * read as a wall of widgets — §84's "a card for every piece of data", and
 * exactly the generic-dashboard look the direction rejects.
 *
 * They are now cells of a single raised surface divided by hairlines. The
 * dividers are drawn as a right and bottom border on every cell, with the
 * grid pulled a pixel up and left so the trailing ones are clipped by the
 * surface. That handles a part-filled last row without arithmetic: the
 * cells that exist carry rules, and the space where cells do not exist
 * stays blank.
 *
 * ## Still no charts
 *
 * None of these is a trend. The only aggregate endpoint returns scalars,
 * and a sparkline drawn from one number would be decoration pretending to
 * be information (§E.4, docs/PHASES.md §25).
 *
 * ## A figure is a question; the screen behind it is the answer
 *
 * Every cell is a link to the filtered list that produced it. That is the
 * dashboard's whole value — not the number, the jump.
 */
export interface Metric {
  /** Identifies the figure for persona ordering. */
  key: string;
  label: string;
  /** Already formatted. Money arrives as a decimal string, never a number. */
  value: string;
  support?: string;
  href: string;
}

export function MetricStrip({ metrics }: { metrics: readonly Metric[] }) {
  if (metrics.length === 0) return null;

  return (
    <Surface level="raised" className="overflow-hidden">
      <div className="-mr-px -mb-px grid grid-cols-2 tablet:grid-cols-3 wide:grid-cols-6">
        {metrics.map((metric) => (
          <Link
            key={metric.key}
            href={metric.href}
            className="flex flex-col gap-xs border-r border-b border-border px-lg py-md transition-colors duration-fast hover:bg-primary-soft/40"
          >
            <span className="text-label text-ink-secondary">{metric.label}</span>

            {/* `text-metric` (28px) rather than `display` (32px), so the
                dashboard never has two competing largest elements. It
                deliberately carries no `data-numeric`: tabular figures give
                every digit the width of a zero, which is right for a column
                that must align and loose for a single large number. */}
            <span className="text-metric text-ink">{metric.value}</span>

            {metric.support ? (
              <span className="text-caption text-ink-muted">{metric.support}</span>
            ) : null}
          </Link>
        ))}
      </div>
    </Surface>
  );
}
