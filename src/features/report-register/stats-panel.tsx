"use client";

import { Surface } from "@/components/ui/surface";
import { TONE_BG, TONE_FG } from "@/components/status-badge";
import { REGISTER_STAGES, STAGE_BAR, STAGE_LABEL, STAGE_MEANING, STAGE_TONE } from "./types";
import type { RegisterStage, RegisterSummary, StageFilter } from "./types";

/**
 * The day in figures — the panel behind `Stats`.
 *
 * ## It is the tab row's own numbers, said in full
 *
 * Not a second source: both read one `GET /report-register/summary`
 * response, so a figure here cannot disagree with the count on a tab. What
 * this adds is the part a tab cannot carry — **what each stage means**, and
 * the proportion each is of the day.
 *
 * Those definitions are not decoration. "Final" and "Signed off" are one
 * word apart and a release apart, and a five-way split nobody can define is
 * a filter row people stop trusting.
 *
 * ## The bar is a second reading, never the only one
 *
 * Every figure is written as a number beside its label; the bar repeats it
 * (docs/DESIGN.md §6). A stage with no rows is drawn at zero width and
 * still listed — the day has five stages whether or not today used all of
 * them, and a disappearing row would make two days impossible to compare.
 *
 * ## Delivery, not printing
 *
 * A register usually carries a printed tally. Nothing in this system
 * records a print, so that counter would be a figure the screen invented.
 * What is recorded is delivery — `report_deliveries`, keyed on the report
 * **version**, so an amendment does not inherit the original's "sent"
 * (Phase 12.3). That is the honest version of the same fact.
 */
export function StatsPanel({
  summary,
  onPick,
}: {
  summary: RegisterSummary;
  /** Clicking a stage selects it, so the panel is navigation as well. */
  onPick: (stage: StageFilter) => void;
}) {
  const total = summary.total;

  return (
    <Surface level="outline" padding="md" as="section" aria-label="Register statistics">
      <div className="flex flex-col gap-lg">
        <div className="flex flex-wrap items-baseline justify-between gap-md">
          <p className="text-small text-ink-secondary">
            <span className="text-card-title text-ink" data-numeric>
              {total}
            </span>{" "}
            {total === 1 ? "registration" : "registrations"} in this window
          </p>

          {/* Of the released, how many have actually gone out. Absent — not
              zero — when nothing has been released: `0/0 delivered` reads as
              a failure rather than as "nothing has reached that stage". */}
          {summary.released === 0 ? null : (
            <p className="text-small text-ink-secondary">
              <span data-numeric className="font-semibold text-ink">
                {summary.delivered}/{summary.released}
              </span>{" "}
              released reports delivered
            </p>
          )}
        </div>

        {/* One bar, five segments, in the order the work happens. */}
        <div className="flex h-2 overflow-hidden rounded-pill bg-surface-subtle" aria-hidden="true">
          {REGISTER_STAGES.map((stage) => {
            const count = summary.counts[stage];
            if (count === 0 || total === 0) return null;

            return (
              <span
                key={stage}
                className={STAGE_BAR[stage]}
                style={{ width: `${String((count / total) * 100)}%` }}
              />
            );
          })}
        </div>

        <dl className="grid gap-md sm:grid-cols-2 xl:grid-cols-3">
          {REGISTER_STAGES.map((stage) => (
            <StageFigure
              key={stage}
              stage={stage}
              count={summary.counts[stage]}
              total={total}
              onPick={() => onPick(stage)}
            />
          ))}
        </dl>
      </div>
    </Surface>
  );
}

function StageFigure({
  stage,
  count,
  total,
  onPick,
}: {
  stage: RegisterStage;
  count: number;
  total: number;
  onPick: () => void;
}) {
  const share = total === 0 ? 0 : Math.round((count / total) * 100);

  return (
    <div className="flex flex-col gap-xs">
      <dt>
        <button
          type="button"
          onClick={onPick}
          className={
            "inline-flex items-center gap-sm rounded-md px-sm py-xs text-small font-medium " +
            "transition-colors duration-fast hover:brightness-95 " +
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary " +
            `${TONE_BG[STAGE_TONE[stage]]} ${TONE_FG[STAGE_TONE[stage]]}`
          }
        >
          {STAGE_LABEL[stage]}
          <span data-numeric className="font-semibold">
            {count}
          </span>
          <span className="text-caption opacity-80" data-numeric>
            {share}%
          </span>
        </button>
      </dt>
      <dd className="text-caption text-ink-muted">{STAGE_MEANING[stage]}</dd>
    </div>
  );
}
