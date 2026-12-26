import Link from "next/link";
import {
  ChevronRight,
  FileCheck2,
  FlaskConical,
  PackageCheck,
  Send,
  TestTube,
  type LucideIcon,
} from "lucide-react";

import { Surface } from "@/components/ui/surface";
import type { MetricKey } from "./use-persona";

/**
 * The day at a glance — docs/DESIGN.md §25, §26.
 *
 * ## Two kinds of figure, drawn two ways
 *
 * Every figure used to be an identical cell in one strip, which hid the one
 * thing they have to say to each other: five of them are consecutive steps
 * in a specimen's journey, and the other two are totals for the day. So the
 * totals stand on the left and the steps run in order on the right, joined
 * by a line. The order is the laboratory's, not the reader's — a sequence
 * re-sorted by persona would stop being one.
 *
 * ## Still one surface, and still no charts
 *
 * Not a card per statistic (§84), and nothing here is a trend: the endpoint
 * returns scalars. A step with work waiting is lit and a clear one is quiet;
 * the number says the same thing, so colour never carries it alone.
 *
 * Every figure links to the list that produced it, and a figure the server
 * did not send is absent rather than zero.
 */
export interface Metric {
  key: MetricKey;
  label: string;
  /** Already formatted. Money arrives as a decimal string, never a number. */
  value: string;
  support: string;
  href: string;
}

export interface Stage {
  key: MetricKey;
  /** The step's short name; the section heading supplies "waiting". */
  label: string;
  count: number;
  support: string;
  href: string;
}

const STAGE_ICONS: Partial<Record<MetricKey, LucideIcon>> = {
  awaitingCollection: TestTube,
  awaitingReception: PackageCheck,
  awaitingResults: FlaskConical,
  awaitingVerification: FileCheck2,
  awaitingRelease: Send,
};

export function DayOverview({
  totals,
  stages,
}: {
  totals: readonly Metric[];
  stages: readonly Stage[];
}) {
  if (totals.length === 0 && stages.length === 0) return null;

  const both = totals.length > 0 && stages.length > 0;

  return (
    <Surface
      className={
        "overflow-hidden " + (both ? "wide:grid wide:grid-cols-[280px_minmax(0,1fr)]" : "")
      }
    >
      {totals.length > 0 ? (
        <div
          className={
            "grid grid-cols-1 divide-y divide-border tablet:auto-cols-fr tablet:grid-flow-col " +
            "tablet:grid-cols-none tablet:divide-x tablet:divide-y-0 " +
            (both
              ? "border-b border-border wide:grid-flow-row wide:divide-x-0 wide:divide-y wide:border-r wide:border-b-0"
              : "")
          }
        >
          {totals.map((metric) => (
            <Link
              key={metric.key}
              href={metric.href}
              className="group flex items-center justify-between gap-md px-xl py-lg transition-colors duration-fast hover:bg-surface-subtle"
            >
              <span className="min-w-0">
                <span className="block text-label text-ink-secondary">{metric.label}</span>
                <span className="mt-xs block text-metric break-words text-ink">{metric.value}</span>
                <span className="mt-xs block text-caption text-ink-muted">{metric.support}</span>
              </span>
              <ChevronRight
                aria-hidden="true"
                className="size-4 shrink-0 text-ink-muted transition-transform duration-fast group-hover:translate-x-0.5"
              />
            </Link>
          ))}
        </div>
      ) : null}

      {stages.length > 0 ? (
        <section aria-labelledby="stages-heading" className="px-md py-lg">
          <h2 id="stages-heading" className="px-sm text-card-title text-ink">
            Work waiting at each step
          </h2>
          <ol className="mt-md flex flex-col tablet:flex-row">
            {stages.map((stage, index) => (
              <StageStep key={stage.key} stage={stage} last={index === stages.length - 1} />
            ))}
          </ol>
        </section>
      ) : null}
    </Surface>
  );
}

function StageStep({ stage, last }: { stage: Stage; last: boolean }) {
  const Icon = STAGE_ICONS[stage.key] ?? TestTube;
  const waiting = stage.count > 0;

  return (
    <li className="relative min-w-0 tablet:flex-1">
      {/* The line to the next step: down on a phone, across from tablet up.
          It runs between the icons' centres, behind them. */}
      {last ? null : (
        <span
          aria-hidden="true"
          className="absolute top-1/2 left-[28px] h-full w-px bg-border tablet:top-[28px] tablet:h-px tablet:w-full"
        />
      )}

      <Link
        href={stage.href}
        className="group relative flex items-center gap-md rounded-lg p-sm tablet:h-full tablet:flex-col tablet:items-start"
      >
        <span
          className={
            "flex size-10 shrink-0 items-center justify-center rounded-pill ring-4 ring-surface transition-colors duration-fast " +
            (waiting
              ? "bg-primary-soft text-primary group-hover:bg-primary group-hover:text-surface"
              : "bg-surface-subtle text-ink-muted")
          }
        >
          <Icon aria-hidden="true" className="size-[18px]" />
        </span>

        <span className="flex min-w-0 flex-1 items-center justify-between gap-md tablet:flex-col-reverse tablet:items-start tablet:justify-end tablet:gap-xs">
          <span className="min-w-0">
            <span className="block text-label text-ink group-hover:underline">{stage.label}</span>
            <span className="block text-caption text-ink-muted">{stage.support}</span>
          </span>
          <span className={"text-metric " + (waiting ? "text-ink" : "text-ink-muted")}>
            {stage.count}
          </span>
        </span>
      </Link>
    </li>
  );
}
