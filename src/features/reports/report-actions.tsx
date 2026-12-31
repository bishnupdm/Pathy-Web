"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { Ellipsis, FilePen } from "lucide-react";

import { apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { TextAreaField } from "@/components/ui/field";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { ReleaseDialog } from "./release-dialog";
import { renderFailure } from "./types";
import type { RenderFailure, Report, ReportDetail } from "./types";

/** Whether amending is offered. The server decides. */
export const canAmend = (report: Report, can: (code: string) => boolean): boolean =>
  report.status === "RELEASED" && can("report:generate");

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
  more,
}: {
  report: Report;
  onChanged: (detail: ReportDetail) => void;
  /**
   * What else is seldom wanted, for a `⋯` menu with amending at its end: on the report
   * page a released report is there to be printed and sent (§BN). Without it amending is a
   * button, as on a result sheet whose corrected value makes it the next thing to do.
   */
  more?: ReactNode;
}) {
  const { can } = useAuth();
  const toast = useToast();
  const [confirming, setConfirming] = useState<"release" | "amend" | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<RenderFailure | null>(null);

  const awaitingRelease = report.status !== "RELEASED";
  // On a small screen its buttons are the header's own, or an empty box would take room there.
  const inHeader = more === undefined ? "" : "max-desktop:contents";

  function ask(action: "release" | "amend") {
    setFailure(null);
    setConfirming(action);
  }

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
    <div className={`flex flex-col items-end gap-sm ${inHeader}`}>
      <div className={`flex flex-wrap items-center gap-sm ${inHeader}`}>
        {awaitingRelease && can("report:release") ? (
          <Button
            type="button"
            variant="primary"
            aria-label="Release report"
            disabled={busy}
            onClick={() => ask("release")}
          >
            <span>
              Release<span className="max-tablet:hidden"> report</span>
            </span>
          </Button>
        ) : null}

        {more === undefined && canAmend(report, can) ? (
          <Button type="button" disabled={busy} onClick={() => ask("amend")}>
            Amend report
          </Button>
        ) : null}

        {more === undefined ? null : (
          // On a small screen the row is full, so it goes to the corner of the header.
          <div className="max-desktop:absolute max-desktop:top-0 max-desktop:right-0">
            <Menu
              label="More actions"
              bordered
              disabled={busy}
              trigger={<Ellipsis aria-hidden="true" className="size-4" />}
            >
              {more}
              {canAmend(report, can) ? (
                <>
                  <MenuSeparator />
                  <MenuItem onSelect={() => ask("amend")}>
                    <FilePen aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
                    Amend report
                  </MenuItem>
                </>
              ) : null}
            </Menu>
          </div>
        )}
      </div>

      {/* The dialog says it while it is open. After that it stays here, because
          a refused release names what has to be done first. */}
      {failure && confirming === null ? (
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

      <ReleaseDialog
        open={confirming === "release"}
        number={report.reportNumber}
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
              {report.currentVersionNumber ?? 1} keeps what it says and can still be opened.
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
