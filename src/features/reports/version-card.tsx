"use client";

import { FileText, Lock } from "lucide-react";

import { formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/status-badge";
import { versionState } from "./types";
import type { Report, ReportVersion, VersionState } from "./types";

/**
 * How each state reads. The words carry it; the tint is a second reading.
 *
 * Both released states say **cannot be changed** in so many words, because
 * §36 asks a released report to communicate immutability and a badge alone
 * does not tell somebody that what they are looking at is final
 * (docs/UI_UX.md §11.7).
 */
const TREATMENT: Record<
  VersionState,
  { label: string; tone: "completed" | "cancelled" | "rejected" | "submitted"; surface: string }
> = {
  SEALED: {
    label: "Released",
    tone: "completed",
    surface: "border-success/40 bg-success-soft/40",
  },
  SUPERSEDED: {
    label: "Released, since superseded",
    tone: "cancelled",
    surface: "border-border bg-surface",
  },
  SUPERSEDING: {
    label: "Correction, not released",
    tone: "rejected",
    surface: "border-error bg-error-soft/60",
  },
  AWAITING_RELEASE: {
    label: "Not released",
    tone: "submitted",
    surface: "border-border bg-surface",
  },
};

/**
 * One version of a report — docs/UI_IMPLEMENTATION_PLAN.md §F.16.
 *
 * ## A released version looks sealed
 *
 * It carries a lock, a tinted edge and the sentence that it can no longer
 * be changed. That is the whole of §36's "released reports must visually
 * communicate immutability", and it is true of the data rather than a
 * promise this card makes: the database refuses a change to one.
 *
 * ## Opening one never updates it
 *
 * `onOpen` shows that version's PDF in the Document tab, made from what the
 * version holds. There is deliberately no "refresh" anywhere near this card: a
 * version that took on current results would stop being the document the
 * patient was sent, which is the one guarantee Phase 12 exists to keep.
 */
export function VersionCard({
  report,
  version,
  onOpen,
}: {
  report: Report;
  version: ReportVersion;
  onOpen: () => void;
}) {
  const state = versionState(report, version);
  const { label, tone, surface } = TREATMENT[state];
  const sealed = state === "SEALED" || state === "SUPERSEDED";

  return (
    <li
      className={`flex flex-wrap items-start justify-between gap-lg rounded-xl border px-lg py-md ${surface}`}
    >
      <div className="flex min-w-0 flex-col gap-xs">
        <span className="flex flex-wrap items-center gap-md">
          {sealed ? (
            // Decorative: "Released" is written beside it, and the sentence
            // below says what it means (docs/DESIGN.md §6).
            <Lock aria-hidden="true" className="size-4 text-ink-muted" />
          ) : (
            <FileText aria-hidden="true" className="size-4 text-ink-muted" />
          )}

          <span className="text-body font-semibold text-ink">Version {version.versionNumber}</span>

          <StatusBadge tone={tone} size="sm">
            {label}
          </StatusBadge>
        </span>

        <span className="text-caption text-ink-muted">
          Generated {formatDateTime(version.generatedAt)}
          {version.releasedAt === null ? "" : ` · released ${formatDateTime(version.releasedAt)}`}
        </span>

        {/* What the state means, in words rather than in a colour. */}
        <span className="text-small text-ink-secondary">
          {state === "SEALED"
            ? "This is the document the patient holds. It cannot be changed — a correction is a new version."
            : state === "SUPERSEDED"
              ? report.status === "AMENDED"
                ? "This is what the patient holds. The correction to it has not been released."
                : "A later version has been released. This one is kept exactly as it went out, and the patient may still be holding it."
              : state === "SUPERSEDING"
                ? "This correction has not gone out. Until it is released, the patient holds a document this laboratory has superseded."
                : "Not yet released, so it has not gone to the patient."}
        </span>

        {version.releaseReason ? (
          <span className="text-small text-ink">
            <span className="font-medium">Reason:</span> {version.releaseReason}
          </span>
        ) : null}
      </div>

      <Button
        type="button"
        size="sm"
        onClick={onOpen}
        // The version number is in the name: a history of four cards all
        // reading "View" tells a screen reader nothing about which.
        aria-label={`View version ${String(version.versionNumber)}`}
      >
        View
      </Button>
    </li>
  );
}
