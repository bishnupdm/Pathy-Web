"use client";

import { useState } from "react";

import { apiBlob, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { TextAreaField } from "@/components/ui/field";
import { renderFailure } from "./types";
import type { RenderFailure, Report, ReportDetail } from "./types";

/**
 * Open a stored PDF in a new tab.
 *
 * Fetched rather than linked: the endpoint needs an `Authorization` header
 * and the access token lives in a module variable, so a browser following
 * an `<a href>` would send nothing (docs/API.md §9).
 */
export async function openReportPdf(reportId: string, versionId: string): Promise<void> {
  const blob = await apiBlob(`/api/v1/reports/${reportId}/versions/${versionId}/pdf`);
  const url = URL.createObjectURL(blob);

  window.open(url, "_blank", "noopener");

  // Revoked once the new tab has had time to read it. Immediately races the
  // load; never leaks the whole PDF for the life of the page.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Release and amend — docs/DESIGN.md §36, §44.
 *
 * ## Release takes a deliberate confirmation
 *
 * §44 gives the wording almost verbatim: not "are you sure", but what
 * releasing *does* — the report becomes available to the patient and the
 * released version cannot be edited. Releasing is the moment a laboratory's
 * findings leave the building, and it is the one action on this screen that
 * cannot be undone.
 *
 * Both confirmations are **modals** rather than the drawers they were. A
 * drawer reads as a form to fill in; these are decisions
 * (docs/DESIGN.md §43, §94.3), and focus opens on Cancel so that a stray
 * Enter cannot release a report.
 *
 * ## Releasing *is* the authorisation
 *
 * The confirmation says so, because there is no separate authorise step and
 * none is coming (docs/UI_IMPLEMENTATION_PLAN.md §R.2 A-8, §R.3 B-2). An
 * "Authorise" control beside this one would claim a capability the server
 * does not have, and a release that read as provisional would invite
 * somebody to wait for an approval that will never arrive.
 *
 * ## Amend is destructive-looking on purpose
 *
 * It is not destructive — nothing is lost, and the released version stays
 * retrievable — but it means the patient is holding a document the
 * laboratory no longer stands behind until the new version goes out. The
 * reason is required because the server and a CHECK constraint both require
 * one.
 *
 * ## What it refuses to decide
 *
 * Nothing. `can(...)` hides buttons the server would refuse anyway, and the
 * rule that actually matters — a report carrying an unacknowledged critical
 * value cannot be released — is the server's. The refusal is shown when it
 * comes back rather than predicted: this screen does not know which values
 * were critical, and a screen that guessed would eventually guess wrong
 * about the one check that exists to make somebody pick up a telephone.
 */
export function ReportActions({
  report,
  onChanged,
}: {
  report: Report;
  onChanged: (detail: ReportDetail) => void;
}) {
  const { can } = useAuth();
  const toast = useToast();
  const [confirming, setConfirming] = useState<"release" | "amend" | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<RenderFailure | null>(null);

  const awaitingRelease = report.status !== "RELEASED";

  async function send(action: "release" | "amend") {
    setBusy(true);
    setFailure(null);

    try {
      const updated = await apiData<ReportDetail>(`/api/v1/reports/${report.id}/${action}`, {
        method: "POST",
        body: action === "amend" ? { reason: reason.trim() } : {},
      });

      onChanged(updated);
      setConfirming(null);
      setReason("");
      // After the server has answered, never on the intent: releasing is
      // the act that lets the document leave the building, and a toast
      // claiming it had happened would be claiming the patient can read it
      // (docs/DESIGN.md §46).
      toast.success(
        action === "release" ? "Report released" : "Amended — a new version is awaiting release",
        report.reportNumber,
      );
    } catch (caught) {
      // An amendment renders, so it can fail on a missing Chromium. That is
      // a 503 and reads differently from a refusal of the request itself.
      setFailure(
        renderFailure(caught, "Could not complete that. Check the connection and try again."),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-sm">
      <div className="flex flex-wrap items-center gap-sm">
        {report.currentVersionId === null ? null : (
          <Button
            type="button"
            onClick={() => {
              void openReportPdf(report.id, report.currentVersionId ?? "").catch(() =>
                setFailure({
                  tone: "error",
                  title: "Could not open that report",
                  // Retrieval serves stored bytes and never renders, so a
                  // failure here is the fetch, not the renderer.
                  message: "The stored document could not be fetched. Try again.",
                }),
              );
            }}
          >
            Open PDF
          </Button>
        )}

        {awaitingRelease && can("report:release") ? (
          <Button
            type="button"
            variant="primary"
            disabled={busy}
            onClick={() => setConfirming("release")}
          >
            Release report
          </Button>
        ) : null}

        {report.status === "RELEASED" && can("report:generate") ? (
          <Button type="button" disabled={busy} onClick={() => setConfirming("amend")}>
            Amend report
          </Button>
        ) : null}
      </div>

      {failure ? (
        <Alert
          tone={failure.tone}
          title={failure.title}
          // Capped with the measure token, not Tailwind's `max-w-prose`,
          // which is a static 65ch utility and reads no token (UI-1).
          className="max-w-(--measure-prose) text-left"
        >
          {failure.message}
        </Alert>
      ) : null}

      {/* §44: say what it does, not "are you sure". The wording is
          unchanged from when this was a drawer, with one sentence added for
          §R.2 A-8. */}
      <ConfirmDialog
        open={confirming === "release"}
        title="Release report?"
        consequence={
          <div className="flex flex-col gap-sm">
            <p className="text-body text-ink">
              This will make {report.reportNumber} available to the patient. The released version
              cannot be edited.
            </p>
            <p className="text-small text-ink-secondary">
              Releasing is the authorisation: there is no separate approval step after this.
            </p>
            <p className="text-small text-ink-secondary">
              A correction afterwards is an amendment: a new version carrying a reason, with this
              one kept exactly as it was released.
            </p>
          </div>
        }
        confirmLabel="Release report"
        busyLabel="Releasing…"
        busy={busy}
        error={confirming === "release" ? (failure?.message ?? null) : null}
        onConfirm={() => void send("release")}
        onClose={() => setConfirming(null)}
      />

      <ConfirmDialog
        open={confirming === "amend"}
        title="Amend report?"
        tone="destructive"
        consequence={
          <div className="flex flex-col gap-sm">
            <p className="text-body text-ink">
              A new version is rendered from what the results say now. Version{" "}
              {report.currentVersionNumber ?? 1} stays exactly as it was released and remains
              retrievable.
            </p>
            <p className="text-small text-ink-secondary">
              Until the new version is released, the patient is holding a document this laboratory
              has superseded.
            </p>
          </div>
        }
        confirmLabel="Amend report"
        busyLabel="Amending…"
        busy={busy}
        disabled={busy || reason.trim() === ""}
        error={confirming === "amend" ? (failure?.message ?? null) : null}
        onConfirm={() => void send("amend")}
        onClose={() => setConfirming(null)}
      >
        <TextAreaField
          label="Reason for the amendment"
          required
          rows={4}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          hint="Why the released report was wrong. Kept with the version for ever."
        />
      </ConfirmDialog>
    </div>
  );
}
