import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";

import { StatusBadge } from "@/components/status-badge";
import { Surface, SurfacePanel } from "@/components/ui/surface";

/**
 * One "needs attention" list — docs/DESIGN.md §25.
 *
 * Five rows at most, each a link to the record itself. The point is not to
 * reproduce the worklist — it is to get from "something is waiting" to that
 * exact record without opening a list screen and filtering it down.
 *
 * Two lines a row: who it is for, then what locates it. On one line the
 * identifier, name and metadata ran together, and pushed a phone sideways.
 */
export interface QueueRow {
  key: string;
  href: string;
  /** Who it is for. */
  title: string;
  /** A barcode, an order number, a specimen type — whatever locates it. */
  details: readonly (string | null)[];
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
  total,
  trailingLabel,
  viewAllHref,
  rows,
}: {
  title: string;
  /** How many there are in all, where the server counted them. */
  total?: number;
  /** What the right-hand value is: "Waiting", "Balance". */
  trailingLabel: string;
  viewAllHref: string;
  rows: readonly QueueRow[];
}) {
  return (
    <SurfacePanel
      title={title}
      action={
        <Link
          href={viewAllHref}
          className="group flex shrink-0 items-center gap-xs text-small font-medium text-primary hover:underline"
        >
          {total === undefined ? "View all" : `View all ${String(total)}`}
          <span className="sr-only-label">: {title}</span>
          <ArrowRight
            aria-hidden="true"
            className="size-3 transition-transform duration-fast group-hover:translate-x-0.5"
          />
        </Link>
      }
    >
      <ul>
        {rows.map((row) => (
          <li key={row.key} className="border-b border-border last:border-b-0">
            <Link
              href={row.href}
              className="flex items-center justify-between gap-lg px-xl py-md transition-colors duration-fast hover:bg-surface-subtle"
            >
              <span className="min-w-0">
                <span className="flex items-center gap-sm">
                  <span className="truncate text-body font-medium text-ink">{row.title}</span>
                  {row.flag && row.flag !== "ROUTINE" ? (
                    <StatusBadge tone="rejected" size="sm">
                      {row.flag}
                    </StatusBadge>
                  ) : null}
                </span>
                <span className="mt-0.5 block truncate text-caption text-ink-muted">
                  {row.details.filter(Boolean).join(" · ")}
                </span>
              </span>

              <span className="shrink-0 text-right">
                <span className="block text-small font-medium text-ink" data-numeric>
                  {row.trailing}
                </span>
                <span className="block text-caption text-ink-muted">{trailingLabel}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </SurfacePanel>
  );
}

export interface ClearQueue {
  key: string;
  /** What it means that the queue is clear. An empty queue is good news. */
  empty: string;
  viewAllHref: string;
}

/**
 * The queues with nothing in them, together.
 *
 * Each used to be a full panel around one sentence, so a quiet morning was a
 * page of empty boxes and the one queue with work in it was somewhere among
 * them. They are still all here: a clear queue is stated, never dropped,
 * because a missing one means the reader may not see it.
 */
export function ClearQueues({ queues }: { queues: readonly ClearQueue[] }) {
  if (queues.length === 0) return null;

  return (
    <Surface level="band">
      <ul className="flex flex-wrap gap-x-xxl gap-y-sm px-xl py-md">
        {queues.map((queue) => (
          <li key={queue.key}>
            <Link
              href={queue.viewAllHref}
              className="flex items-center gap-sm text-small text-ink-secondary hover:text-ink hover:underline"
            >
              <Check aria-hidden="true" className="size-4 shrink-0 text-success" />
              {queue.empty}
            </Link>
          </li>
        ))}
      </ul>
    </Surface>
  );
}
