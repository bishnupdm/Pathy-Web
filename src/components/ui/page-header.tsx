import type { ReactNode } from "react";

import { Breadcrumbs } from "./breadcrumbs";
import type { Crumb } from "./breadcrumbs";

/**
 * Page header — docs/DESIGN.md §17, §18.
 *
 * Title left, primary action right, never hidden behind a menu (§84).
 * 24px title, not display type: this is an operational screen (§9).
 *
 * Everything beyond `title`, `description` and `action` is optional, because
 * every screen in the application already renders this component.
 */
export function PageHeader({
  title,
  description,
  action,
  secondaryAction,
  crumbs,
  meta,
  status,
}: {
  title: string;
  description?: string;
  /** The primary action. One per screen. */
  action?: ReactNode;
  /** Sits left of the primary action, visually quieter. */
  secondaryAction?: ReactNode;
  /** Where this record sits. Detail and nested routes only (§4.3). */
  crumbs?: readonly Crumb[];
  /**
   * Identifiers and context under the title — a patient code, a branch, a
   * moment. Kept out of `description`, which is a sentence about the screen
   * rather than facts about the record.
   */
  meta?: ReactNode;
  /** A `StatusBadge` beside the title, where the record has a lifecycle. */
  status?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-md border-b border-border pb-lg">
      {crumbs && crumbs.length > 0 ? <Breadcrumbs crumbs={crumbs} /> : null}

      <div className="flex flex-wrap items-start justify-between gap-lg">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-md">
            <h1 className="text-page-title text-ink">{title}</h1>
            {status}
          </div>

          {description ? (
            <p className="mt-xs text-small text-ink-secondary">{description}</p>
          ) : null}

          {meta ? (
            <div className="mt-sm flex flex-wrap items-center gap-md text-small text-ink-muted">
              {meta}
            </div>
          ) : null}
        </div>

        {(action ?? secondaryAction) ? (
          <div className="flex flex-wrap items-center gap-sm">
            {secondaryAction}
            {action}
          </div>
        ) : null}
      </div>
    </header>
  );
}
