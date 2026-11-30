import type { ReactNode } from "react";

/**
 * An append-only history — docs/DESIGN.md §66.
 *
 * The sample lifecycle, a result's versions, a report's versions, a
 * delivery's attempts, an invoice's payments. All five render this shape by
 * hand today, as a list of bordered rows.
 *
 * ## Append-only is the point
 *
 * Phase 10's completion criterion is that the sample lifecycle is
 * *traceable*: every entry names who did it and when, and a mistake is
 * corrected by the next event rather than by editing the last one. Nothing
 * in this component offers an edit, because nothing upstream of it does.
 *
 * Newest first, which is the order every screen already uses — the question
 * is almost always "what happened last".
 */
export interface TimelineEntry {
  id: string;
  /** What happened — "Collected", "Verified", "Version 2 released". */
  title: ReactNode;
  /** Who and when, already formatted. */
  meta?: ReactNode;
  /** The reason, the provider's words, the value that changed. */
  detail?: ReactNode;
  /**
   * Tints the marker. Decorative only — the tone must never be the sole
   * carrier of meaning, so `title` always says what happened (§6).
   */
  tone?: "neutral" | "success" | "warning" | "error" | "primary";
  /** Trailing content — an action, a badge, a figure. */
  trailing?: ReactNode;
}

const MARKER: Record<NonNullable<TimelineEntry["tone"]>, string> = {
  neutral: "bg-border-strong",
  primary: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  error: "bg-error",
};

export function Timeline({ entries, label }: { entries: readonly TimelineEntry[]; label: string }) {
  if (entries.length === 0) return null;

  return (
    <ol aria-label={label} className="flex flex-col">
      {entries.map((entry, index) => {
        const last = index === entries.length - 1;

        return (
          <li key={entry.id} className="flex gap-md">
            {/* The rail: a dot per entry, joined by a line that stops at the
                last one so the history does not appear to continue. */}
            <div aria-hidden="true" className="flex w-[9px] shrink-0 flex-col items-center">
              <span
                className={`mt-[7px] size-[9px] shrink-0 rounded-pill ${MARKER[entry.tone ?? "neutral"]}`}
              />
              {last ? null : <span className="w-px flex-1 bg-border" />}
            </div>

            <div
              className={
                "flex min-w-0 flex-1 flex-wrap items-start gap-md " + (last ? "pb-0" : "pb-lg")
              }
            >
              <div className="min-w-0 flex-1">
                <p className="text-body text-ink">{entry.title}</p>
                {entry.meta ? (
                  <p className="mt-xs text-caption text-ink-muted">{entry.meta}</p>
                ) : null}
                {entry.detail ? (
                  <div className="mt-xs text-small text-ink-secondary">{entry.detail}</div>
                ) : null}
              </div>

              {entry.trailing ? <div className="shrink-0">{entry.trailing}</div> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
