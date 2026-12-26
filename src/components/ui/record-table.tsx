"use client";

import type { ReactNode } from "react";

import { useMediaQuery } from "@/lib/use-media-query";
import { mediaQuery } from "@/styles/breakpoints";
import { DataTable } from "./data-table";
import type { Column } from "./data-table";
import { TableSkeleton } from "./skeleton";

/**
 * A `DataTable`, which on a phone becomes one card a row: the first column
 * heads the card, and every other is a label and its value.
 */
export function RecordTable<T>({
  columns,
  rows,
  rowKey,
  caption,
  emptyState,
  loading = false,
  rowClassName,
}: {
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  caption: string;
  emptyState: ReactNode;
  loading?: boolean;
  rowClassName?: (row: T) => string;
}) {
  const phone = useMediaQuery(mediaQuery.mobile);
  const [head, ...rest] = columns;

  if (!phone || head === undefined) {
    return (
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={rowKey}
        rowClassName={rowClassName}
        density="compact"
        caption={caption}
        loading={loading}
        emptyState={emptyState}
      />
    );
  }

  if (loading) return <TableSkeleton columns={2} label={`Loading ${caption.toLowerCase()}`} />;
  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-surface px-lg py-huge">{emptyState}</div>
    );
  }

  return (
    <ul aria-label={caption} className="flex flex-col gap-md">
      {rows.map((row) => (
        <li
          key={rowKey(row)}
          className={`flex flex-col gap-md rounded-xl border border-border bg-surface p-lg ${rowClassName?.(row) ?? ""}`}
        >
          <div className="font-semibold text-ink">{head.render(row)}</div>
          <dl className="grid grid-cols-[auto_1fr] items-center gap-x-lg gap-y-sm text-small">
            {rest.map((column) => (
              <div key={column.key} className="contents">
                <dt className="text-ink-muted">{column.header}</dt>
                <dd
                  className="flex min-w-0 justify-end text-right break-words text-ink"
                  data-numeric={column.numeric ? "" : undefined}
                >
                  {column.render(row)}
                </dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  );
}
