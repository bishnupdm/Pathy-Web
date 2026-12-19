"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, ClipboardCheck } from "lucide-react";
import { useSearchParams } from "next/navigation";

import { apiRequest } from "@/lib/api-client";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { Surface } from "@/components/ui/surface";
import { tabHref } from "@/features/operations/tabs";
import { PRIORITY_LABEL } from "@/features/orders/types";
import { RESULT_TYPE_LABEL, resultHref } from "./types";
import type { WorklistRow } from "./types";

/**
 * "What next" after a result is submitted — docs/UI_UX.md §4.4,
 * docs/UI_IMPLEMENTATION_PLAN.md §S.3 S-8.
 *
 * §4.4 has documented this destination since the first cycle and nothing
 * implemented it: a technologist working fifteen results down the queue
 * submitted, went back to the worklist, and scrolled to find where they had
 * been. Fifteen round trips for one morning's work.
 *
 * ## It offers the queue the technologist is actually working
 *
 * The worklist's filters travel in the URL when a row is opened, so this
 * asks the **same question** the list asked — same stage, same department,
 * same turnaround filter, same search, and the server's own ordering
 * (department, then priority, then how long the specimen has waited).
 * Nothing is sorted or filtered here; a browser that re-ordered the queue
 * would be offering a different "next" from the one the list shows.
 *
 * The branch deliberately does **not** travel in the URL: it is shell
 * context, read from the same provider the worklist reads
 * (docs/DESIGN.md §15).
 *
 * ## Why the first row is the next one
 *
 * Submitting moves this line to `AWAITING_VERIFICATION`, so under the
 * common filters — `PENDING`, `IN_PROGRESS`, or a stage filter of
 * "Not started" — it has already dropped out of the queue by the time this
 * refetches, and the first row *is* the next job. When the filter still
 * includes it (stage "All", or awaiting verification), it is skipped by id.
 *
 * ## It appears only after a submission
 *
 * `submissions` is a counter the page bumps on each successful submit.
 * At zero this renders nothing: a "next" link on a sheet somebody has only
 * opened is noise, and on a sheet reached from an order or a sample there
 * is no queue to be next in.
 *
 * ## It is a navigation convenience and nothing more
 *
 * No state is advanced, nothing is claimed about the result, and the link
 * is an ordinary `<Link>` to a screen that re-reads everything from the
 * server. An empty queue is stated rather than hidden, because "nothing
 * else is waiting" is the answer a technologist wants at the end of a tray.
 */

/**
 * The worklist filters carried from the list to the sheet.
 *
 * `branchId` is absent on purpose (shell context), and so is `page` — the
 * next job is the head of the queue, not the head of whichever page the
 * operator happened to be on.
 */
const CONTEXT_KEYS = ["stage", "departmentId", "breached", "search"] as const;

type ContextKey = (typeof CONTEXT_KEYS)[number];

export type WorklistContext = Partial<Record<ContextKey, string>>;

/**
 * The query a worklist row carries when it opens a sheet.
 *
 * Empty values are dropped rather than sent blank, so a sheet opened from
 * an unfiltered worklist has a clean URL and a sheet opened from an order
 * or a sample has no worklist context at all — which is how this component
 * knows to stay quiet about queues that were never being worked.
 */
export function worklistContextQuery(context: WorklistContext): Record<string, string> {
  const query: Record<string, string> = {};
  for (const key of CONTEXT_KEYS) {
    const value = context[key];
    if (value !== undefined && value !== "") query[key] = value;
  }
  return query;
}

/** A sheet URL with the worklist's current filters appended. */
export function sheetHrefWithContext(
  orderItemId: string,
  resultType: Parameters<typeof resultHref>[1],
  context: WorklistContext,
): string {
  const query = new URLSearchParams(worklistContextQuery(context)).toString();
  const href = resultHref(orderItemId, resultType);
  return query === "" ? href : `${href}?${query}`;
}

export function NextInWorklist({
  orderItemId,
  submissions,
}: {
  orderItemId: string;
  /** Bumped by the page on every successful submission. Zero renders nothing. */
  submissions: number;
}) {
  const searchParams = useSearchParams();
  const { branchId } = useBranch();

  const [next, setNext] = useState<WorklistRow | null>(null);
  const [resolved, setResolved] = useState(false);

  // Serialised rather than passed as an object, so the effect does not
  // re-run on every render of a parent that rebuilt the same filters.
  const contextKey = CONTEXT_KEYS.map((key) => `${key}=${searchParams.get(key) ?? ""}`).join("&");

  useEffect(() => {
    if (submissions === 0) return;

    const controller = new AbortController();
    const context: Record<string, string> = {};
    for (const pair of contextKey.split("&")) {
      const [key, value] = pair.split("=");
      if (key !== undefined && value !== undefined && value !== "") context[key] = value;
    }

    apiRequest<WorklistRow[]>("/api/v1/worklist", {
      query: {
        ...context,
        branchId: branchFilter(branchId),
        page: 1,
        // A handful, not one: this line may still be in the queue under the
        // filter in force, and so may a line somebody else just claimed.
        pageSize: 5,
      },
      signal: controller.signal,
    })
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        setNext(data.find((row) => row.orderItemId !== orderItemId) ?? null);
        setResolved(true);
      })
      .catch(() => {
        // A convenience that could not load says nothing. The screen's own
        // state is unaffected and the worklist link below still works.
        if (!controller.signal.aborted) setResolved(false);
      });

    return () => controller.abort();
  }, [submissions, contextKey, branchId, orderItemId]);

  if (submissions === 0 || !resolved) return null;

  // Back to the queue being worked — the `laboratory` tab, carrying the same
  // filters the sheet was opened with (§S.4.5; `/worklist` redirects here).
  const worklistHref = tabHref(
    "laboratory",
    Object.fromEntries(
      CONTEXT_KEYS.map((key) => [key, searchParams.get(key) ?? ""]).filter(
        ([, value]) => value !== "",
      ),
    ),
  );

  return (
    <Surface
      level="band"
      as="section"
      aria-label="Next in the worklist"
      className="flex flex-wrap items-center justify-between gap-md px-xl py-md"
    >
      {next === null ? (
        <>
          <p className="flex items-center gap-sm text-body text-ink">
            <ClipboardCheck aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
            Nothing else is waiting in this queue.
          </p>
          <Link href={worklistHref} className="text-body text-primary hover:underline">
            Back to the worklist
          </Link>
        </>
      ) : (
        <>
          <div className="min-w-0">
            <p className="text-caption text-ink-muted">Next in this worklist</p>
            <p className="text-body text-ink">
              {next.test?.name ?? "Test"}
              {next.patient ? ` · ${next.patient.name}` : ""}
            </p>
            <p className="mt-xs text-caption text-ink-muted">
              <span className="font-mono">{next.orderNumber}</span>
              {next.test ? ` · ${RESULT_TYPE_LABEL[next.test.resultType]}` : ""}
              {next.department ? ` · ${next.department.name}` : ""}
              {/* The word, never the colour alone (docs/DESIGN.md §6). */}
              {next.priority === "ROUTINE" ? "" : ` · ${PRIORITY_LABEL[next.priority]}`}
            </p>
          </div>

          <div className="flex items-center gap-lg">
            <Link href={worklistHref} className="text-small text-ink-secondary hover:underline">
              Back to the worklist
            </Link>
            <Link
              href={sheetHrefWithContext(next.orderItemId, next.test?.resultType, {
                stage: searchParams.get("stage") ?? undefined,
                departmentId: searchParams.get("departmentId") ?? undefined,
                breached: searchParams.get("breached") ?? undefined,
                search: searchParams.get("search") ?? undefined,
              })}
              className="flex items-center gap-xs rounded-md bg-primary px-lg py-sm text-body text-sidebar-ink transition-colors duration-fast hover:bg-primary-hover"
            >
              Open next
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        </>
      )}
    </Surface>
  );
}
