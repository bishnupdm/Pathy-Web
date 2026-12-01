"use client";

import { Loader2 } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { patientName } from "@/features/patients/types";
import { SAMPLE_LABEL } from "./types";
import type { Sample } from "./types";
import type { ScanOutcome } from "./use-scan";

/**
 * What a scan came to — docs/UI_IMPLEMENTATION_PLAN.md §S.10 (UI-17,
 * criterion 2).
 *
 * The rule this exists to enforce: **no scan outcome is silent.** The defect
 * it replaces was a scan that found nothing and said nothing, which reads as
 * a broken scanner (§S.3 S-2). So every outcome but "resolved" renders
 * something, and each says what to do next:
 *
 * - **unknown** — the code is not in this laboratory. The code stays in the
 *   box so it can be re-read rather than retyped from the tube.
 * - **ambiguous** — the text matched more than one thing, or matched
 *   something as a *substring* without being any specimen's barcode. The
 *   candidates are listed, because guessing which one was meant is the one
 *   thing a specimen screen must never do.
 * - **failed** — the lookup itself did not complete, which is a different
 *   fact from "not found" and has a different person fixing it.
 *
 * `resolved` renders nothing: the caller has already acted on it — opened
 * the specimen, or filled the reception panel.
 */
export function ScanNotice({
  outcome,
  onOpen,
}: {
  outcome: ScanOutcome;
  /**
   * Picking one of the candidates of an ambiguous scan.
   *
   * The candidate itself, not its id: collection opens it, and reception
   * re-resolves it **by barcode** so the loop stays in the loop rather
   * than navigating away from the scan box.
   */
  onOpen: (candidate: Sample) => void;
}) {
  if (outcome.kind === "idle" || outcome.kind === "resolved") return null;

  if (outcome.kind === "searching") {
    return (
      <p
        role="status"
        aria-live="polite"
        className="flex items-center gap-sm text-small text-ink-muted"
      >
        <Loader2 aria-hidden="true" className="size-4 animate-spin" />
        Looking up <span className="font-mono text-ink-secondary">{outcome.code}</span>…
      </p>
    );
  }

  if (outcome.kind === "unknown") {
    return (
      <Alert tone="warning" title="That code is not known here">
        No specimen at the branches you work in carries the barcode{" "}
        <span className="font-mono">{outcome.code}</span>. Check the tube and scan it again — the
        code is still in the box.
      </Alert>
    );
  }

  if (outcome.kind === "failed") {
    return (
      <Alert tone="error" title="The lookup did not complete">
        {outcome.message} The code <span className="font-mono">{outcome.code}</span> has not been
        looked up, so nothing about it is known either way.
      </Alert>
    );
  }

  return (
    <Alert tone="info" title="That is not one specimen's barcode">
      <p>
        <span className="font-mono">{outcome.code}</span> matches{" "}
        <span data-numeric>{outcome.total}</span> record
        {outcome.total === 1 ? "" : "s"} without being any specimen&apos;s full barcode. Scan the
        tube rather than typing part of a code, or pick one below.
      </p>

      <ul className="mt-sm flex flex-col gap-xs">
        {outcome.candidates.map((candidate) => (
          <li key={candidate.id}>
            <button
              type="button"
              onClick={() => onOpen(candidate)}
              className="rounded-sm text-left text-small text-primary hover:underline"
            >
              <span className="font-mono">{candidate.barcode}</span>
              {candidate.order?.patient ? ` · ${patientName(candidate.order.patient)}` : ""}
              {candidate.order ? ` · ${candidate.order.orderNumber}` : ""}
              {` · ${SAMPLE_LABEL[candidate.status]}`}
            </button>
          </li>
        ))}
      </ul>
    </Alert>
  );
}
