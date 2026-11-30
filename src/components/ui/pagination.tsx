"use client";

import { Button } from "./button";

/**
 * Offset pagination — docs/API.md §3.
 *
 * Shows the record range and total, which is the point of choosing offset
 * over cursors for these tables: an administrator wants to know there are
 * 142 tests, not merely that more exist.
 */
export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
}) {
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;

  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-md pt-lg"
    >
      <p className="text-small text-ink-muted" data-numeric>
        {first}–{last} of {total}
      </p>

      <div className="flex items-center gap-sm">
        <Button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Previous page"
        >
          Previous
        </Button>
        <span className="px-sm text-small text-ink-secondary" data-numeric>
          Page {page} of {lastPage}
        </span>
        <Button
          type="button"
          disabled={page >= lastPage}
          onClick={() => onPageChange(page + 1)}
          aria-label="Next page"
        >
          Next
        </Button>
      </div>
    </nav>
  );
}
