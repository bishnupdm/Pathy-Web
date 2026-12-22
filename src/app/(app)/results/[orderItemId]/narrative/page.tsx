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
import { NarrativeEntry } from "@/features/results/narrative-entry";
import { NextInWorklist } from "@/features/results/next-in-worklist";
import { SheetContext } from "@/features/results/sheet-context";
import { SheetHeaderPanel } from "@/features/results/sheet-header";
import { VerificationPanel } from "@/features/results/verification-panel";
import { RESULT_LABEL, RESULT_TONE, VERSION_TONE } from "@/features/results/types";
import type { NarrativeSheet, NarrativeVersion } from "@/features/results/types";

/**
 * Narrative result entry — docs/PHASES.md Phase 11.4.
 *
 * Histopathology and cytology: four sections of prose, a template to start
 * from, and the same lifecycle every other discipline moves through.
 *
 * Reached from the worklist, an order or a specimen, all of which route by
 * `tests.result_type` through `resultHref`.
 */
export default function NarrativeResultPage({
  params,
}: {
  params: Promise<{ orderItemId: string }>;
}) {
  const { orderItemId } = use(params);
  const { can } = useAuth();

  const [sheet, setSheet] = useState<NarrativeSheet | null>(null);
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

    apiData<NarrativeSheet>(`/api/v1/order-items/${orderItemId}/narrative-result`, {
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
            : "Could not load this report.",
        );
        setLoading(false);
      });

    return () => controller.abort();
  }, [orderItemId, refreshToken]);

  if (loading) return <DetailSkeleton label="Loading the report" />;

  if (error || !sheet) {
    return (
      <Alert tone="error" title="Report not available">
        {error ?? "Could not load this report."}
      </Alert>
    );
  }

  const status = sheet.result?.status ?? null;
  const signable = status === "SUBMITTED" || status === "UNDER_VERIFICATION";
  const correctable = status === "VERIFIED" || status === "RELEASED";

  return (
    <div className="flex flex-col gap-xl">
      <SheetHeaderPanel sheet={sheet} status={status} />

      <NarrativeEntry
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

      {correctable && !amending && can("result:enter") && can("result:submit") ? (
        <Surface
          level="band"
          className="flex flex-wrap items-center justify-between gap-md px-lg py-md"
        >
          <p className="text-small text-ink-secondary">
            A verified report can only be superseded by an amendment carrying a reason.
          </p>
          <Button type="button" onClick={() => setAmending(true)}>
            Amend report
          </Button>
        </Surface>
      ) : null}

      <VerificationPanel<NarrativeSheet>
        orderItemId={sheet.orderItem.id}
        resource="narrative-result"
        noun="report"
        waiting={
          signable && sheet.result
            ? [
                {
                  key: sheet.result.id,
                  label: "Impression",
                  summary: sheet.result.impression ?? "—",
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

/**
 * Every version this report has had, newest first.
 *
 * Only the impression is shown per version — it is the diagnosis, and it is
 * what an amendment is usually about. The full text of a superseded version
 * is in `narrative_result_versions`, and Phase 12 reprints it from the
 * stored PDF rather than from here.
 */
function History({ versions }: { versions: readonly NarrativeVersion[] }) {
  return (
    <section className="flex flex-col gap-md">
      <h2 className="text-section-title text-ink">History</h2>

      <Surface level="outline" padding="md">
        <Timeline
          label="Versions of this report"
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
                <span className="whitespace-pre-wrap">{version.impression ?? "—"}</span>
                {version.reason ? <span>Reason: {version.reason}</span> : null}
              </span>
            ),
          }))}
        />
      </Surface>
    </section>
  );
}
