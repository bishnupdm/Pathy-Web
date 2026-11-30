/**
 * Loading placeholders — docs/DESIGN.md §47: "Prefer skeletons for
 * page-level data."
 *
 * Replaces the bare string `Loading…`, which appeared in eighteen files and
 * told a screen reader nothing at all.
 *
 * ## It is announced, not merely drawn
 *
 * Every skeleton region carries `aria-busy` and a polite live region, so the
 * state change reaches somebody who cannot see the grey blocks
 * (docs/UI_IMPLEMENTATION_PLAN.md §J.2 #9). The visible blocks are
 * `aria-hidden`: a screen reader reading out twelve empty rectangles is
 * worse than silence.
 *
 * The shimmer is a CSS animation, suppressed globally under
 * `prefers-reduced-motion` by the rule in `app/globals.css`.
 */
export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`block animate-pulse rounded-sm bg-surface-subtle ${className}`}
    />
  );
}

/**
 * Wraps a loading region so assistive technology knows what is happening.
 *
 * `label` says what is loading — "Loading patients", not "Loading" — because
 * a page may be waiting on more than one thing.
 */
export function SkeletonRegion({
  label,
  className = "",
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div role="status" aria-busy="true" aria-live="polite" className={className}>
      <span className="sr-only-label">{label}</span>
      {children}
    </div>
  );
}

/**
 * A table's shape while its rows are in flight.
 *
 * Matches the real table's geometry — same border, same header band, same
 * row height — so the content does not jump when it arrives.
 */
export function TableSkeleton({
  columns,
  rows = 8,
  label = "Loading records",
}: {
  columns: number;
  rows?: number;
  label?: string;
}) {
  return (
    <SkeletonRegion
      label={label}
      className="overflow-hidden rounded-xl border border-border bg-surface"
    >
      <div className="flex gap-lg border-b border-border bg-surface-subtle px-lg py-md">
        {Array.from({ length: columns }, (_, index) => (
          <Skeleton key={index} className="h-3 flex-1" />
        ))}
      </div>

      {Array.from({ length: rows }, (_, rowIndex) => (
        <div
          key={rowIndex}
          className="flex items-center gap-lg border-b border-border px-lg py-md last:border-b-0"
        >
          {Array.from({ length: columns }, (_, columnIndex) => (
            <Skeleton
              key={columnIndex}
              // Varied widths so it reads as data rather than as a grid of
              // identical bars.
              className={"h-4 flex-1 " + (columnIndex === 0 ? "max-w-[40%]" : "")}
            />
          ))}
        </div>
      ))}
    </SkeletonRegion>
  );
}

/** A detail route's header and fact grid, while the record loads. */
export function DetailSkeleton({ label = "Loading record" }: { label?: string }) {
  return (
    <SkeletonRegion label={label} className="flex flex-col gap-xl">
      <div className="flex flex-col gap-sm border-b border-border pb-lg">
        <Skeleton className="h-7 w-[280px]" />
        <Skeleton className="h-4 w-[420px] max-w-full" />
      </div>

      <div className="grid gap-lg rounded-xl border border-border bg-surface p-xl tablet:grid-cols-2 desktop:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className="flex flex-col gap-xs">
            <Skeleton className="h-3 w-[72px]" />
            <Skeleton className="h-4 w-[120px]" />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}
