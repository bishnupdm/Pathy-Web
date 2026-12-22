"use client";

import { use, useCallback, useEffect, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatDateTime } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { Timeline } from "@/components/ui/timeline";
import { StatusBadge } from "@/components/status-badge";
import { MicroEntry } from "@/features/results/micro-entry";
import { NextInWorklist } from "@/features/results/next-in-worklist";
import { SheetContext } from "@/features/results/sheet-context";
import { SheetHeaderPanel } from "@/features/results/sheet-header";
import { VerificationPanel } from "@/features/results/verification-panel";
import {
  CULTURE_LABEL,
  RESULT_LABEL,
  RESULT_TONE,
  SUSCEPTIBILITY_LETTER,
  VERSION_TONE,
} from "@/features/results/types";
import type { MicroSheet, MicroVersion } from "@/features/results/types";

/**
 * Microbiology result entry — docs/PHASES.md Phase 11.3.
 *
 * One of the three result screens `tests.result_type` chooses between. It
 * is reached from the worklist, an order or a specimen, all of which route
 * by that field through `resultHref` rather than deciding for themselves.
 *
 * The page owns three things and delegates everything else: loading the
 * sheet, whether an amendment is in progress, and putting the shared
 * verification panel below the grid.
 */
export default function MicrobiologyResultPage({
  params,
}: {
  params: Promise<{ orderItemId: string }>;
}) {
  const { orderItemId } = use(params);
  const { can } = useAuth();

  const [sheet, setSheet] = useState<MicroSheet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [amending, setAmending] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);
  /**
   * How many times a submission has landed on this sheet.
   *
   * Counted rather than flagged, so submitting again after an amendment
   * re-asks the worklist what is next instead of showing the first round's
   * answer (docs/UI_UX.md §4.4).
   */
  const [submissions, setSubmissions] = useState(0);

  const reload = useCallback(() => setRefreshToken((token) => token + 1), []);

  useEffect(() => {
    const controller = new AbortController();

    apiData<MicroSheet>(`/api/v1/order-items/${orderItemId}/micro-result`, {
      signal: controller.signal,
    })
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setSheet(loaded);
        setError(null);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          caught instanceof ApiError
            ? caught.status === 404
              ? "That test does not exist in this laboratory."
              : caught.message
            : "Could not load this culture.",
        );
        setLoading(false);
      });

    return () => controller.abort();
  }, [orderItemId, refreshToken]);

  if (loading) return <DetailSkeleton label="Loading the culture" />;

  if (error || !sheet) {
    return (
      <Alert tone="error" title="Culture not available">
        {error ?? "Could not load this culture."}
      </Alert>
    );
  }

  const status = sheet.result?.status ?? null;
  const signable = status === "SUBMITTED" || status === "UNDER_VERIFICATION";
  const correctable = status === "VERIFIED" || status === "RELEASED";

  return (
    <div className="flex flex-col gap-xl">
      <SheetHeaderPanel sheet={sheet} status={status} />

      <MicroEntry
        sheet={sheet}
        amending={amending}
        onSaved={(saved) => {
          setSheet(saved);
          reload();
        }}
        onSubmitted={() => setSubmissions((count) => count + 1)}
        onCancelAmend={() => setAmending(false)}
      />

      {/* Only after a submission, and only for a sheet opened from the
          worklist — docs/UI_UX.md §4.4. */}
      <NextInWorklist orderItemId={sheet.orderItem.id} submissions={submissions} />

      {/* A verified culture is corrected by amendment, never by editing. */}
      {correctable && !amending && can("result:enter") && can("result:submit") ? (
        <Surface
          level="band"
          className="flex flex-wrap items-center justify-between gap-md px-lg py-md"
        >
          <p className="text-small text-ink-secondary">
            A verified culture can only be superseded by an amendment carrying a reason.
          </p>
          <Button type="button" onClick={() => setAmending(true)}>
            Amend culture
          </Button>
        </Surface>
      ) : null}

      <VerificationPanel<MicroSheet>
        orderItemId={sheet.orderItem.id}
        resource="micro-result"
        noun="culture"
        waiting={
          signable && sheet.result
            ? [
                {
                  key: sheet.result.id,
                  label: sheet.orderItem.test?.name ?? "Culture",
                  summary: summarise(sheet),
                  status: sheet.result.status,
                },
              ]
            : []
        }
        onChanged={(saved) => {
          setSheet(saved);
          reload();
        }}
      />

      {sheet.versions.length > 0 ? <History versions={sheet.versions} /> : null}

      {/* Into the shell's right sidebar rather than into this page: pinned
          beside `main`, full height and scrolling on its own, minimised to a
          strip when somebody asks (§T.11, §Z.2). The same rail the other two
          disciplines render, so the three keep one context surface as well
          as one header. */}
      <SheetContext sheet={sheet} />
    </div>
  );
}

/** The culture in one line, for the verification confirmation. */
function summarise(sheet: MicroSheet): string {
  const culture = sheet.result?.cultureResult;
  if (!culture) return "not read";

  const organisms = sheet.result?.isolates.map((isolate) => isolate.organismName) ?? [];
  return organisms.length === 0 ? CULTURE_LABEL[culture] : organisms.join(", ");
}

/**
 * Every version this culture has had, newest first.
 *
 * The grid is shown as each version froze it — which is what makes "we
 * reported the wrong organism, and here is what we said" answerable
 * (docs/DATABASE.md §25.1). Append-only, like every other history in the
 * application: nothing here offers an edit, because nothing upstream of it
 * does.
 */
function History({ versions }: { versions: readonly MicroVersion[] }) {
  return (
    <section className="flex flex-col gap-md">
      <h2 className="text-section-title text-ink">History</h2>

      <Surface level="outline" padding="md">
        <Timeline
          label="Versions of this culture"
          entries={versions.map((version) => ({
            id: version.id,
            tone: VERSION_TONE[version.status],
            title: `Version ${String(version.versionNumber)}`,
            meta: formatDateTime(version.createdAt),
            trailing: (
              <StatusBadge tone={RESULT_TONE[version.status]} size="sm">
                {RESULT_LABEL[version.status]}
              </StatusBadge>
            ),
            detail: (
              <span className="flex flex-col gap-xs">
                <span>
                  {version.cultureResult ? CULTURE_LABEL[version.cultureResult] : "Not read"}
                  {version.colonyCount ? ` · ${version.colonyCount}` : ""}
                </span>

                {version.isolates.map((isolate) => (
                  <span key={isolate.organismId}>
                    <span className="italic">{isolate.organismName}</span>
                    {isolate.susceptibilities.length > 0
                      ? ` — ${isolate.susceptibilities
                          .map(
                            (cell) =>
                              `${cell.antibioticCode} ${SUSCEPTIBILITY_LETTER[cell.interpretation]}`,
                          )
                          .join(", ")}`
                      : ""}
                  </span>
                ))}

                {version.reason ? <span>Reason: {version.reason}</span> : null}
              </span>
            ),
          }))}
        />
      </Surface>
    </section>
  );
}
