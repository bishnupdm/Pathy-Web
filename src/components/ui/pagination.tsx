"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

/** Up to this many pages are all listed; beyond it the middle is elided. */
const ALL_SHOWN = 7;

/**
 * The page numbers to offer, with `null` where some are skipped.
 *
 * Always seven entries once there are more than seven pages, so the arrows
 * stay under the pointer while somebody clicks through.
 */
export function pageSlots(page: number, lastPage: number): (number | null)[] {
  if (lastPage <= ALL_SHOWN) return Array.from({ length: lastPage }, (_, index) => index + 1);
  if (page <= 4) return [1, 2, 3, 4, 5, null, lastPage];
  if (page >= lastPage - 3) {
    return [1, null, lastPage - 4, lastPage - 3, lastPage - 2, lastPage - 1, lastPage];
  }
  return [1, null, page - 1, page, page + 1, null, lastPage];
}

/**
 * Offset pagination — docs/API.md §3.
 *
 * Shows the record range and total, which is the point of choosing offset
 * over cursors for these tables: an administrator wants to know there are
 * 142 tests, not merely that more exist.
 *
 * A list that fits on one page shows the range alone. Two disabled buttons
 * and "Page 1 of 1" say nothing the range has not.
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
      className="flex min-h-[32px] flex-wrap items-center justify-between gap-md"
    >
      <p className="text-small text-ink-muted" data-numeric>
        Showing{" "}
        <span className="font-medium text-ink">
          {first}–{last}
        </span>{" "}
        of <span className="font-medium text-ink">{total}</span>
      </p>

      {lastPage === 1 ? null : (
        <div className="flex items-center gap-xs">
          <PageButton
            label="Previous page"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </PageButton>

          {pageSlots(page, lastPage).map((slot, index) =>
            slot === null ? (
              <span
                key={`gap-${String(index)}`}
                aria-hidden="true"
                className="w-[32px] text-center text-small text-ink-muted"
              >
                …
              </span>
            ) : (
              <PageButton
                key={slot}
                label={`Page ${String(slot)}`}
                current={slot === page}
                onClick={() => {
                  if (slot !== page) onPageChange(slot);
                }}
              >
                {slot}
              </PageButton>
            ),
          )}

          <PageButton
            label="Next page"
            disabled={page >= lastPage}
            onClick={() => onPageChange(page + 1)}
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </PageButton>
        </div>
      )}
    </nav>
  );
}

function PageButton({
  label,
  current = false,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  current?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={current ? "page" : undefined}
      disabled={disabled}
      onClick={onClick}
      data-numeric
      className={
        "inline-flex h-[32px] min-w-[32px] items-center justify-center rounded-sm px-xs text-small " +
        "transition-colors duration-fast disabled:cursor-not-allowed disabled:opacity-40 " +
        (current
          ? "bg-primary bg-button-gradient font-semibold text-surface"
          : "text-ink-secondary enabled:hover:bg-surface-subtle enabled:hover:text-ink")
      }
    >
      {children}
    </button>
  );
}
