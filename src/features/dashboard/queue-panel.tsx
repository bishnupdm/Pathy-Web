import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { StatusBadge } from "@/components/status-badge";
import { SurfacePanel } from "@/components/ui/surface";

/**
 * One "needs attention" list — docs/DESIGN.md §25.
 *
 * Five rows at most, each a link to the record itself. The point is not to
 * reproduce the worklist — it is to get from "something is waiting" to that
 * exact record without opening a list screen and filtering it down.
 *
 * Lighter than the metric strip on purpose: the strip is the summary and
 * these are the detail, so the strip is raised and these are outlined. One
 * level of hierarchy for everything was the problem the redesign started
 * from (§A.3).
 */
export interface QueueRow {
  key: string;
  href: string;
  /** The identifier a person has in hand — a barcode, an order number. */
  identifier: string;
  /** Who it is for. */
  title: string;
  /** Department, specimen type, patient code — whatever locates it. */
  meta?: string;
  /**
   * `URGENT`, `STAT`, `AMENDED`. Rendered as its own word, never as colour
   * alone (§6, §74). `ROUTINE` and null are both unmarked, so the
   * exceptions stay visible.
   */
  flag?: string | null;
  /** Age, or a balance. Already formatted. */
  trailing: string;
}

export function QueuePanel({
  title,
  empty,
  viewAllHref,
  rows,
}: {
  title: string;
  /** What it means that the queue is clear. An empty queue is good news. */
  empty: string;
  viewAllHref: string;
  rows: readonly QueueRow[];
}) {
  return (
    <SurfacePanel
      title={title}
      action={
        <Link
          href={viewAllHref}
          className="flex items-center gap-xs text-small text-primary transition-colors duration-fast hover:underline"
        >
          View all
          <ArrowRight aria-hidden="true" className="size-3" />
        </Link>
      }
    >
      {rows.length === 0 ? (
        <p className="px-xl py-lg text-small text-ink-secondary">{empty}</p>
      ) : (
        <ul>
          {rows.map((row) => (
            <li key={row.key} className="border-b border-border last:border-b-0">
              <Link
                href={row.href}
                className="flex flex-wrap items-center justify-between gap-md px-xl py-sm transition-colors duration-fast hover:bg-primary-soft/40"
              >
                <span className="flex min-w-0 items-center gap-md">
                  <span className="font-mono text-small text-primary">{row.identifier}</span>
                  <span className="truncate text-small text-ink">{row.title}</span>
                  {row.meta ? (
                    <span className="truncate text-caption text-ink-muted">{row.meta}</span>
                  ) : null}
                  {row.flag && row.flag !== "ROUTINE" ? (
                    <StatusBadge tone="rejected" size="sm">
                      {row.flag}
                    </StatusBadge>
                  ) : null}
                </span>

                <span className="text-small text-ink-secondary" data-numeric>
                  {row.trailing}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </SurfacePanel>
  );
}
