import Link from "next/link";
import { ChevronRight } from "lucide-react";

/**
 * Where this record sits — docs/DESIGN.md §13, docs/UI_UX.md §4.3.
 *
 *     Patients  ›  Ramesh Kulkarni  ›  Visit V-2026-00412  ›  New order
 *
 * Replaces the ad-hoc `← Patient` and `← Back to visits` links written into
 * three screens, which said where you came from rather than where you are.
 *
 * Rules:
 *
 * - Detail and nested routes only. A top-level list is not inside anything.
 * - The last crumb is **text, not a link** — it is the page you are on.
 * - The middle truncates on a narrow screen; the last crumb never does.
 * - A crumb's label is the record's own identifier where it has one, because
 *   that is what a person recognises.
 */
export interface Crumb {
  label: string;
  /** Omitted on the final crumb. */
  href?: string;
}

export function Breadcrumbs({ crumbs }: { crumbs: readonly Crumb[] }) {
  if (crumbs.length === 0) return null;

  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-xs text-small text-ink-muted">
        {crumbs.map((crumb, index) => {
          const last = index === crumbs.length - 1;

          return (
            <li
              key={`${crumb.label}-${String(index)}`}
              className="flex min-w-0 items-center gap-xs"
            >
              {index > 0 ? (
                <ChevronRight aria-hidden="true" className="size-3 shrink-0 text-ink-disabled" />
              ) : null}

              {last || !crumb.href ? (
                <span
                  // The page you are on, named for assistive technology the
                  // same way the active nav item is.
                  aria-current={last ? "page" : undefined}
                  className={last ? "text-ink-secondary" : "truncate"}
                >
                  {crumb.label}
                </span>
              ) : (
                <Link
                  href={crumb.href}
                  className="max-w-[200px] truncate transition-colors duration-fast hover:text-ink hover:underline"
                >
                  {crumb.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
