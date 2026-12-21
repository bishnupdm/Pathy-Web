"use client";

import { use, useCallback, useEffect, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { CriticalCallForm } from "@/features/results/critical-call-form";
import { NextInWorklist } from "@/features/results/next-in-worklist";
import { ResultEntry } from "@/features/results/result-entry";
import { SheetHeaderPanel } from "@/features/results/sheet-header";
import { AmendForm, VerificationPanel } from "@/features/results/verification-panel";
import { awaitingVerification, isCritical, sheetStatus } from "@/features/results/types";
import type { EntrySheet, SheetRow } from "@/features/results/types";

/**
 * Result entry for one ordered test — docs/DESIGN.md §33, docs/PHASES.md
 * Phase 11.2.
 *
 * §33 opens with patient, order and test, and that is not decoration: the
 * single worst outcome this screen can produce is a correct value filed
 * against the wrong person. `SheetHeaderPanel` states who and what, and
 * keeps them pinned to the top of the scroll area while the grid moves
 * underneath — the same header the other two disciplines use, so none of
 * the three can drift into showing something different.
 *
 * The screen is reached from the department worklist, or from a sample or
 * an order — whichever the person opening it already had in hand.
 *
 * Phase 11.5 added the three acts that come after entry, and each is
 * deliberately its own affordance rather than another button in the grid:
 * verification carries a confirmation naming what is being signed
 * (docs/DESIGN.md §35), rejection carries a reason, and an amendment
 * carries both a reason and the knowledge that it supersedes a document
 * which may already have left the building.
 *
 * Nothing is decided in the browser. Every value posts to the server, and
 * the page re-renders from the response: flags, calculated parameters and
 * the delta are computed in SQL, and a screen that predicted them would
 * eventually disagree with the report.
 */
export default function ResultEntryPage({ params }: { params: Promise<{ orderItemId: string }> }) {
  const { orderItemId } = use(params);

  const [sheet, setSheet] = useState<EntrySheet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [acknowledging, setAcknowledging] = useState<SheetRow | null>(null);
  const [amending, setAmending] = useState(false);
  /** Bumped to refetch after the critical-value call is recorded. */
  const [refreshToken, setRefreshToken] = useState(0);
  /**
   * How many times a submission has landed on this sheet.
   *
   * Counted rather than flagged, so submitting a second time after an
   * amendment re-asks the worklist what is next instead of showing the
   * answer from the first round.
   */
  const [submissions, setSubmissions] = useState(0);

  const reload = useCallback(() => setRefreshToken((token) => token + 1), []);

  useEffect(() => {
    const controller = new AbortController();

    apiData<EntrySheet>(`/api/v1/order-items/${orderItemId}/results`, {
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
            : "Could not load this test.",
        );
        setLoading(false);
      });

    return () => controller.abort();
  }, [orderItemId, refreshToken]);

  if (loading) return <DetailSkeleton label="Loading the result sheet" />;

  if (error || !sheet) {
    return (
      <Alert tone="error" title="Result sheet not available">
        {error ?? "Could not load this test."}
      </Alert>
    );
  }

  const { orderItem } = sheet;
  /**
   * The sheet's own state: the **furthest behind** any stated parameter
   * on it. A panel with four verified values and one still submitted is a
   * panel that is not verified, and rounding that up would tell a verifier
   * the job was done.
   */
  const status = sheetStatus(sheet);

  return (
    <div className="flex flex-col gap-xl">
      <SheetHeaderPanel sheet={sheet} status={status} />

      {/* The date the reference ranges were chosen for. A paediatric range
          picked against today rather than the draw date is a wrong report,
          so the date it was picked against is on the screen.

          What that date *is* depends on whether there is a tube. The server
          uses the specimen's `collectedAt` and falls back to the order's own
          timestamp where there is none — a test that needs no specimen, or a
          laboratory that does not track collection (§V). The sentence says
          which, because "when the specimen was taken" about a specimen
          nobody drew is a claim the screen cannot support. */}
      <p className="text-caption text-ink-muted">
        Reference ranges are those in force for this patient on {formatDateTime(sheet.drawnAt)},
        {sheet.sample === null ? " when the test was registered." : " when the specimen was taken."}
      </p>

      <ResultEntry
        sheet={sheet}
        onSaved={setSheet}
        onSubmitted={() => setSubmissions((count) => count + 1)}
        onAcknowledge={setAcknowledging}
        onAmend={() => setAmending(true)}
      />

      {/* Only after a submission, and only for a sheet opened from the
          worklist — docs/UI_UX.md §4.4. */}
      <NextInWorklist orderItemId={orderItem.id} submissions={submissions} />

      <VerificationPanel<EntrySheet>
        orderItemId={orderItem.id}
        resource="results"
        noun="parameter"
        waiting={awaitingVerification(sheet).map((row) => ({
          key: row.parameter.id,
          label: row.parameter.name,
          summary: `${row.result?.value ?? "—"} ${row.parameter.unit ?? ""}`.trim(),
          status: row.result?.status ?? "DRAFT",
          criticalUnacknowledged: isCritical(row.result?.flag ?? null) && !row.criticalAcknowledged,
        }))}
        onChanged={setSheet}
      />

      <AmendForm
        sheet={sheet}
        open={amending}
        onClose={() => setAmending(false)}
        onAmended={setSheet}
      />

      <CriticalCallForm
        row={acknowledging}
        onClose={() => setAcknowledging(null)}
        onRecorded={() => {
          setAcknowledging(null);
          reload();
        }}
      />
    </div>
  );
}
