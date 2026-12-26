import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";

import { StatusBadge } from "@/components/status-badge";
import { SurfacePanel } from "@/components/ui/surface";

/**
 * One short list on the dashboard — docs/DESIGN.md §25.
 *
 * Five rows at most, each a link to the record itself where it has one. The point is not to
 * reproduce the worklist — it is to get from "something is waiting" to that
 * exact record without opening a list screen and filtering it down.
 *
 * Two lines a row: who it is for, then what locates it. On one line the
 * identifier, name and metadata ran together, and pushed a phone sideways.
 */
export interface QueueRow {
  key: string;
  href?: string;
  /** Who it is for, or what happened. */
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
  /** What `trailing` is, where it differs from row to row. */
  trailingLabel?: string;
}

interface ListProps {
  title: string;
  /** How many there are in all, where the server counted them. */
  total?: number;
  /** What the right-hand value is: "Waiting", "Balance". */
  trailingLabel?: string;
  /** Absent where no screen lists them all. */
  viewAllHref?: string;
  rows: readonly QueueRow[];
}

export function QueuePanel({
  title,
  total,
  trailingLabel,
  viewAllHref,
  rows,
  empty,
  children,
}: ListProps & {
  /** Said in place of the rows when there are none. */
  empty?: string;
  /** Above the rows: what they add up to. */
  children?: ReactNode;
}) {
  return (
    <SurfacePanel
      title={title}
      action={
        viewAllHref === undefined ? undefined : (
          <ViewAll title={title} total={total} href={viewAllHref} />
        )
      }
    >
      {children ? <div className="border-b border-border px-xl py-lg">{children}</div> : null}
      {rows.length === 0 && empty !== undefined ? (
        <p className="px-xl py-lg text-small text-ink-muted">{empty}</p>
      ) : null}
      <Rows rows={rows} trailingLabel={trailingLabel} />
    </SurfacePanel>
  );
}

/**
 * Everything waiting on somebody, in one card: each queue with work in it, then
 * a line for each that is clear. Nothing at all when there is neither.
 */
export function AttentionPanel({
  waiting,
  clear,
}: {
  waiting: readonly (ListProps & { key: string })[];
  clear: readonly ClearQueue[];
}) {
  if (waiting.length === 0 && clear.length === 0) return null;

  return (
    <SurfacePanel title="Needs attention">
      {waiting.map(({ key, title, total, viewAllHref, rows, trailingLabel }) => (
        <section key={key} aria-label={title} className="border-b border-border last:border-b-0">
          <div className="flex items-center justify-between gap-md px-xl pt-md">
            <h4 className="text-label text-ink-secondary">{title}</h4>
            {viewAllHref === undefined ? null : (
              <ViewAll title={title} total={total} href={viewAllHref} />
            )}
          </div>
          <Rows rows={rows} trailingLabel={trailingLabel} />
        </section>
      ))}
      {clear.length > 0 ? (
        <ul className="flex flex-col gap-sm px-xl py-md">
          {clear.map((queue) => (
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
      ) : null}
    </SurfacePanel>
  );
}

function ViewAll({ title, total, href }: { title: string; total?: number; href: string }) {
  return (
    <Link
      href={href}
      className="group flex shrink-0 items-center gap-xs text-small font-medium text-primary hover:underline"
    >
      {total === undefined ? "View all" : `View all ${String(total)}`}
      <span className="sr-only-label">: {title}</span>
      <ArrowRight
        aria-hidden="true"
        className="size-3 transition-transform duration-fast group-hover:translate-x-0.5"
      />
    </Link>
  );
}

function Rows({ rows, trailingLabel }: { rows: readonly QueueRow[]; trailingLabel?: string }) {
  if (rows.length === 0) return null;

  return (
    <ul>
      {rows.map((row) => (
        <li key={row.key} className="border-b border-border last:border-b-0">
          {row.href === undefined ? (
            <div className={ROW}>
              <RowContent row={row} trailingLabel={trailingLabel} />
            </div>
          ) : (
            <Link
              href={row.href}
              className={`${ROW} transition-colors duration-fast hover:bg-surface-subtle`}
            >
              <RowContent row={row} trailingLabel={trailingLabel} />
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

const ROW = "flex items-center justify-between gap-lg px-xl py-md";

function RowContent({ row, trailingLabel }: { row: QueueRow; trailingLabel?: string }) {
  return (
    <>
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
        {(row.trailingLabel ?? trailingLabel) ? (
          <span className="block text-caption text-ink-muted">
            {row.trailingLabel ?? trailingLabel}
          </span>
        ) : null}
      </span>
    </>
  );
}

export interface ClearQueue {
  key: string;
  /** What it means that the queue is clear. An empty queue is good news. */
  empty: string;
  viewAllHref: string;
}
