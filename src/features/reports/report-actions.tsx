"use client";

import { useState } from "react";

import { ApiError, apiBlob, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { TextAreaField } from "@/components/ui/field";
import type { Report, ReportDetail } from "./types";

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
  const [confirming, setConfirming] = useState<"release" | "amend" | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const awaitingRelease = report.status !== "RELEASED";

  async function send(action: "release" | "amend") {
    setBusy(true);
    setError(null);

    try {
      const updated = await apiData<ReportDetail>(`/api/v1/reports/${report.id}/${action}`, {
        method: "POST",
        body: action === "amend" ? { reason: reason.trim() } : {},
      });

      onChanged(updated);
      setConfirming(null);
      setReason("");
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Could not complete that. Check the connection and try again.",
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
                setError("Could not open that report."),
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

      {error ? (
        <p role="alert" className="rounded-sm bg-error-soft px-md py-sm text-small text-error">
          {error}
        </p>
      ) : null}

      {/* §44: say what it does, not "are you sure". */}
      <Drawer
        open={confirming === "release"}
        title="Release report?"
        onClose={() => setConfirming(null)}
        footer={
          <div className="flex justify-end gap-sm">
            <Button type="button" onClick={() => setConfirming(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={busy}
              onClick={() => void send("release")}
            >
              {busy ? "Releasing…" : "Release report"}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-md">
          <p className="text-body text-ink">
            This will make {report.reportNumber} available to the patient. The released version
            cannot be edited.
          </p>
          <p className="text-small text-ink-secondary">
            A correction afterwards is an amendment: a new version carrying a reason, with this one
            kept exactly as it was released.
          </p>
        </div>
      </Drawer>

      <Drawer
        open={confirming === "amend"}
        title="Amend report?"
        onClose={() => setConfirming(null)}
        footer={
          <div className="flex justify-end gap-sm">
            <Button type="button" onClick={() => setConfirming(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy || reason.trim() === ""}
              onClick={() => void send("amend")}
            >
              {busy ? "Amending…" : "Amend report"}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-md">
          <p className="text-body text-ink">
            A new version is rendered from what the results say now. Version{" "}
            {report.currentVersionNumber ?? 1} stays exactly as it was released and remains
            retrievable.
          </p>
          <p className="text-small text-ink-secondary">
            Until the new version is released, the patient is holding a document this laboratory has
            superseded.
          </p>

          <TextAreaField
            label="Reason for the amendment"
            required
            rows={4}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            hint="Why the released report was wrong. Kept with the version for ever."
          />
        </div>
      </Drawer>
    </div>
  );
}
