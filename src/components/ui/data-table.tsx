"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

import { TableSkeleton } from "./skeleton";

/**
 * The dense operational table — docs/DESIGN.md §22, §23.
 *
 * Compact rows, no vertical rules, tabular figures for anything numeric, and
 * a sticky header so column meaning survives a long scroll. Wide content
 * scrolls inside its own container rather than pushing the page sideways.
 *
 * Every addition in this revision is **optional**, because around thirty
 * screens render this component and a required prop would break all of them
 * at once.
 */
export interface Column<T> {
  key: string;
  /**
   * Usually a word. A `ReactNode` because a selection column's header is
   * the select-all control itself, which has nowhere else to live.
   */
  header: ReactNode;
  /** Right-aligned and tabular — for money, counts and durations. */
  numeric?: boolean;
  width?: string;
  render: (row: T) => ReactNode;
}

/**
 * `comfortable` is the default and right for a list somebody reads.
 * `compact` is for the worklist and the susceptibility grid, where the
 * number of rows on screen is the point.
 */
type Density = "comfortable" | "compact";

const CELL_PADDING: Record<Density, string> = {
  comfortable: "px-lg py-md",
  compact: "px-md py-sm",
};

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  caption,
  emptyState,
  loading,
  density = "comfortable",
  rowHref,
  onRowClick,
  rowClassName,
  stickyHeader = true,
  stickyFirstColumn = false,
  loadingLabel,
  maxHeight,
}: {
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  caption: string;
  emptyState: ReactNode;
  loading?: boolean;
  density?: Density;
  /**
   * Makes clicking anywhere in the row navigate, so the duplicated
   * "Actions → View" column can go.
   *
   * **It is a mouse affordance only.** A `<tr>` cannot legally wrap its
   * cells in an anchor, and a row-level `tabIndex` would add a second tab
   * stop in front of the links the cells already contain. So the contract
   * is: a row given `rowHref` must still contain a real link to the same
   * place — which every list in this application already does, usually on
   * the identifier. Keyboard users follow that link; the mouse gets the
   * whole row. A click landing on a control inside the row is left alone.
   *
   * A row with nowhere to go answers null, and does not look clickable.
   */
  rowHref?: (row: T) => string | null;
  onRowClick?: (row: T) => void;
  /**
   * Per-row classes — the worklist's left priority/breach rail and its
   * keyboard row cursor (docs/UI_IMPLEMENTATION_PLAN.md §F.13).
   *
   * **Decorative only.** A rail is a second reading of something the row
   * already says in words, because status is never carried by colour alone
   * (docs/DESIGN.md §6). Do not encode anything here that is not also
   * written in a cell.
   */
  rowClassName?: (row: T) => string;
  stickyHeader?: boolean;
  /** For grids wider than the viewport — the microbiology susceptibility sheet. */
  stickyFirstColumn?: boolean;
  loadingLabel?: string;
  /** Enables vertical scrolling inside the table, which `stickyHeader` needs. */
  maxHeight?: string;
}) {
  const router = useRouter();

  if (loading) {
    return (
      <TableSkeleton
        columns={columns.length}
        label={loadingLabel ?? `Loading ${caption.toLowerCase()}`}
      />
    );
  }

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-surface px-xxl py-huge">{emptyState}</div>
    );
  }

  return (
    <div
      // `isolate` confines the sticky cells below to this table: their
      // ladder orders itself, and none of it can reach a page bar
      // (PRA-021).
      className="isolate overflow-auto rounded-xl border border-border bg-surface"
      style={maxHeight ? { maxHeight } : undefined}
    >
      <table className="w-full border-collapse text-body">
        <caption className="sr-only-label">{caption}</caption>
        <thead>
          <tr className="text-left">
            {columns.map((column, index) => (
              <th
                key={column.key}
                scope="col"
                style={column.width ? { width: column.width } : undefined}
                className={
                  `border-b border-border bg-surface-subtle text-caption font-semibold whitespace-nowrap text-ink-secondary ` +
                  `${CELL_PADDING[density]} ` +
                  (column.numeric ? "text-right " : "") +
                  // Three sticky cells, one ladder: the body's first column
                  // sits above the scrolling cells, the header row above
                  // that, and the corner — which is both — above both.
                  //
                  // Only the header row takes a token: it is the layer
                  // PRA-009 will care about. The other two are *internal*
                  // ordering, and the wrapper's `isolate` is what keeps all
                  // three from ever reaching a page bar (PRA-021).
                  (stickyHeader ? "sticky top-0 z-(--z-table-header) " : "") +
                  (stickyFirstColumn && index === 0 ? "left-0 z-30" : "")
                }
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const href = rowHref?.(row);
            const interactive = Boolean(onRowClick ?? href);

            return (
              <tr
                key={rowKey(row)}
                onClick={
                  interactive
                    ? (event) => {
                        // A click on a real control inside the row belongs to
                        // that control, not to the row.
                        if ((event.target as HTMLElement).closest("a,button,input,select,label")) {
                          return;
                        }
                        if (onRowClick) onRowClick(row);
                        else if (href) router.push(href);
                      }
                    : undefined
                }
                className={
                  "border-b border-border last:border-b-0 " +
                  (interactive
                    ? "cursor-pointer hover:bg-primary-soft/40 "
                    : "hover:bg-surface-subtle ") +
                  (rowClassName?.(row) ?? "")
                }
              >
                {columns.map((column, index) => (
                  <td
                    key={column.key}
                    data-numeric={column.numeric ? "" : undefined}
                    className={
                      `align-middle ${CELL_PADDING[density]} ` +
                      (column.numeric ? "text-right " : "") +
                      (stickyFirstColumn && index === 0
                        ? "sticky left-0 z-10 bg-surface border-r border-border"
                        : "")
                    }
                  >
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Empty state — docs/DESIGN.md §48: say what to do, not just that it's empty. */
export function EmptyState({
  title,
  description,
  icon,
  action,
}: {
  title: string;
  /** One line of context — why it is empty, or what fills it. */
  description?: string;
  /** A 20px muted icon. Decorative. */
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-md text-center">
      {icon ? <span className="text-ink-disabled">{icon}</span> : null}
      <div className="flex flex-col gap-xs">
        <p className="text-body text-ink-secondary">{title}</p>
        {description ? <p className="text-small text-ink-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}
