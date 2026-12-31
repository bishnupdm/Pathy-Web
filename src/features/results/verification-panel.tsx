"use client";

import { useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Drawer } from "@/components/ui/drawer";
import { CONTROL_BASE, TextAreaField, controlBorder } from "@/components/ui/field";
import { Surface } from "@/components/ui/surface";
import { amendable, submitWording, typedUnit, unitOf } from "./types";
import type { EntrySheet, ResultStatus } from "./types";

type Action = "review" | "verify" | "reject";

/**
 * What the verifier is being asked to sign, in whatever discipline.
 *
 * A quantitative sheet has one of these per parameter; a culture and a
 * narrative report have exactly one, because the sheet *is* the result.
 * The panel needs no more than this, which is what lets one component
 * serve all three.
 */
export interface Signable {
  key: string;
  label: string;
  /** The finding itself, short enough to read in a confirmation list. */
  summary: string;
  status: ResultStatus;
  /** A critical value with no telephone call recorded against it. */
  criticalUnacknowledged?: boolean;
}

/**
 * Verification actions on one sheet — docs/DESIGN.md §35,
 * docs/PHASES.md Phase 11.5.
 *
 * §35 calls verification a high-risk workflow and asks for two things:
 * that the patient, the values, the ranges, the flags and the history are
 * all in front of the verifier, and that the action itself takes a
 * **deliberate confirmation**. The first is the screen this panel sits at
 * the foot of; the second is the dialog below, which names the number of
 * parameters being signed rather than asking "are you sure".
 *
 * ## A modal, not a drawer
 *
 * Both confirmations were drawers, and a drawer reads as "a form to fill
 * in" (docs/DESIGN.md §42, §43, §94.3). Verifying a result and sending one
 * back are decisions, so they are modals: focus opens on **Cancel**, and a
 * stray Enter dismisses rather than signs. The wording is unchanged — it
 * was already right.
 *
 * ## What it refuses to do in the browser
 *
 * It does not decide who may verify. `can(...)` hides the buttons a server
 * would refuse anyway, and the rule that actually matters — a result is
 * never verified by the person who entered it — is the server's, checked
 * against the authenticated user on every request. The panel shows the
 * refusal when it comes back rather than trying to predict it: the entry
 * sheet does not carry who entered each value, and a screen that guessed
 * would sooner or later guess wrong about the one thing this workflow
 * exists to guarantee.
 */
export function VerificationPanel<T>({
  orderItemId,
  resource,
  noun,
  waiting,
  onChanged,
}: {
  orderItemId: string;
  /** The discipline's path segment: `results`, `micro-result`, … */
  resource: string;
  /** What one signable item is called here — "parameter", "culture". */
  noun: string;
  waiting: readonly Signable[];
  onChanged: (sheet: T) => void;
}) {
  const { can } = useAuth();
  const toast = useToast();
  const [confirming, setConfirming] = useState<Action | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reviewable = waiting.filter((row) => row.status === "SUBMITTED");
  const underReview = waiting.filter((row) => row.status === "UNDER_VERIFICATION");
  const unacknowledged = waiting.filter((row) => row.criticalUnacknowledged === true);

  if (!can("result:verify") || waiting.length === 0) return null;

  async function send(action: Action) {
    setBusy(true);
    setError(null);

    try {
      const updated = await apiData<T>(`/api/v1/order-items/${orderItemId}/${resource}/${action}`, {
        method: "POST",
        body: action === "reject" ? { reason: reason.trim() } : {},
      });

      onChanged(updated);
      setConfirming(null);
      setReason("");
      // Said only once the server has said it. Verification closes the
      // work — the last outstanding value completes the line, the last
      // line completes the order — so the toast names the act, not a save.
      toast.success(
        action === "verify"
          ? "Verified"
          : action === "reject"
            ? "Sent back to the technician"
            : "Taken for review",
      );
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
    <Surface as="section" padding="md" className="flex flex-col gap-md">
      <div className="flex flex-wrap items-center justify-between gap-md">
        <div className="flex flex-col gap-xs">
          <h2 className="text-section-title text-ink">Verification</h2>
          <p className="text-small text-ink-secondary">
            {waiting.length === 1
              ? `One ${noun} has been reported and is waiting to be signed off.`
              : `${String(waiting.length)} ${noun}s have been reported and are waiting to be signed off.`}
          </p>
        </div>

        <div className="flex flex-wrap gap-sm">
          {reviewable.length > 0 ? (
            <Button
              type="button"
              loading={busy && confirming === null}
              loadingLabel="Taking…"
              disabled={busy}
              onClick={() => void send("review")}
            >
              Take for review
            </Button>
          ) : null}
          <Button type="button" disabled={busy} onClick={() => setConfirming("reject")}>
            Send back
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={busy}
            onClick={() => setConfirming("verify")}
          >
            Verify results
          </Button>
        </div>
      </div>

      {/* "Being reviewed" is a claim, not a stage — docs/PRD.md §18, and
          §R.2 A-7 of the UI plan, which asks for this to be said out loud:
          a queue that read as the first of two sign-offs would describe a
          technical-validation step this laboratory does not have. No name
          is given because none is recorded — there is no claimant column,
          and `verified_by` is tied by a CHECK constraint to a result
          actually being verified. */}
      {underReview.length > 0 ? (
        <p className="text-caption text-ink-muted">
          {underReview.length === waiting.length && waiting.length === 1
            ? `This ${noun} has been taken up for review, which means somebody has the sheet open.`
            : `${String(underReview.length)} of these have been taken up for review, which means somebody has the sheet open.`}{" "}
          It is still awaiting verification: there is one sign-off, not two, and the reviewer is
          recorded when they sign.
        </p>
      ) : null}

      {/* A refusal from a confirmation is shown inside that confirmation,
          where the action was taken. This is for the one action that has no
          dialog in front of it. */}
      {error && confirming === null ? <Alert tone="error">{error}</Alert> : null}

      {/* A critical value with no call recorded does not block verification —
          the server does not refuse it, and inventing a refusal here would
          be a rule nothing else enforces. It blocks *release*, which is
          Phase 12.2, so the verifier is told now rather than at the end. */}
      {unacknowledged.length > 0 ? (
        <Alert tone="error" title="A clinician has to be told">
          {unacknowledged.length === 1
            ? `${unacknowledged[0]?.label ?? "A parameter"} is a critical value and no clinician has been recorded as told. The report cannot be released until that call is made.`
            : `${String(unacknowledged.length)} critical values have no clinician recorded as told. The report cannot be released until those calls are made.`}
        </Alert>
      ) : null}

      {/* §35: "Verification action should require deliberate confirmation",
          and the example names the count rather than asking "are you sure". */}
      <ConfirmDialog
        open={confirming === "verify"}
        title="Confirm verification"
        consequence={
          <div className="flex flex-col gap-sm">
            <p className="text-body text-ink">
              You are verifying{" "}
              {waiting.length === 1 ? `1 ${noun}` : `${String(waiting.length)} ${noun}s`}.
            </p>
            <p className="text-caption text-ink-muted">
              Once verified, a value can only be superseded by an amendment carrying a reason. It is
              never edited in place.
            </p>
          </div>
        }
        confirmLabel="Confirm verification"
        busyLabel="Verifying…"
        busy={busy}
        error={confirming === "verify" ? error : null}
        onConfirm={() => void send("verify")}
        onClose={() => setConfirming(null)}
      >
        <ul className="flex flex-col gap-xs">
          {waiting.map((row) => (
            <li key={row.key} className="text-small text-ink-secondary">
              {row.label} — {row.summary}
            </li>
          ))}
        </ul>
      </ConfirmDialog>

      <ConfirmDialog
        open={confirming === "reject"}
        title="Send back to the technician"
        tone="destructive"
        consequence="The values stay on the sheet and become editable again. What was reported is kept in the history with this reason against it."
        confirmLabel="Send back"
        busyLabel="Sending…"
        busy={busy}
        disabled={busy || reason.trim() === ""}
        error={confirming === "reject" ? error : null}
        onConfirm={() => void send("reject")}
        onClose={() => setConfirming(null)}
      >
        <TextAreaField
          label="Reason"
          required
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          hint="What the bench has to do — repeat, dilute, check the calibration."
          rows={4}
        />
      </ConfirmDialog>
    </Surface>
  );
}

/**
 * Correcting a verified value (docs/PHASES.md Phase 11.5).
 *
 * Deliberately not part of the entry grid, and deliberately still a
 * **drawer** where the two confirmations above became modals: an amendment
 * collects values, and a form is what a drawer is for (docs/DESIGN.md §42).
 * It is a different act from entry — it needs a reason, it supersedes a
 * document that may already have left the building, and it sends the value
 * back for verification by somebody else — so it asks for its values in
 * their own drawer rather than quietly re-opening the inputs in the table.
 *
 * Only the parameters actually being corrected are sent. The rest of the
 * panel stands, and re-stating a value nobody changed would drag it back
 * through verification for nothing.
 */
export function AmendForm({
  sheet,
  open,
  onClose,
  onAmended,
}: {
  sheet: EntrySheet;
  open: boolean;
  onClose: () => void;
  onAmended: (sheet: EntrySheet) => void;
}) {
  const toast = useToast();
  const [values, setValues] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rows = amendable(sheet);
  const wording = submitWording(sheet);

  /**
   * Cleared when the drawer opens, so one correction's reason can never be
   * submitted against another's. Adjusted during render rather than in an
   * effect, which would paint the previous reason for a frame first.
   */
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setValues({});
      setReason("");
      setError(null);
    }
  }

  const changed = rows.filter((row) => {
    const typed = (values[row.parameter.id] ?? "").trim();
    return typed !== "" && typed !== (row.result?.value ?? "");
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const updated = await apiData<EntrySheet>(
        `/api/v1/order-items/${sheet.orderItem.id}/results/amend`,
        {
          method: "POST",
          body: {
            reason: reason.trim(),
            values: changed.map((row) => ({
              testParameterId: row.parameter.id,
              value: (values[row.parameter.id] ?? "").trim(),
              ...typedUnit(row),
            })),
          },
        },
      );

      onAmended(updated);
      onClose();
      toast.success(
        sheet.requiresVerification
          ? changed.length === 1
            ? "Amended — 1 value is waiting to be verified again"
            : `Amended — ${String(changed.length)} values are waiting to be verified again`
          : wording.amended,
      );
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Could not amend these results. Check the connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer
      open={open}
      title="Amend verified results"
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-sm">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="amend-results"
            variant="destructive"
            loading={busy}
            loadingLabel="Amending…"
            disabled={busy || reason.trim() === "" || changed.length === 0}
          >
            Amend results
          </Button>
        </div>
      }
    >
      <form
        id="amend-results"
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-lg"
      >
        {error ? <Alert tone="error">{error}</Alert> : null}

        {/* The last clause is the only part that depends on how this
            laboratory works: where `REQUIRE_RESULT_VERIFICATION` is off the
            correction is signed by whoever makes it, and promising a second
            reader who is never going to come would misdescribe the record
            the amendment actually leaves. */}
        <p className="text-small text-ink-secondary">
          Each corrected value becomes a new version of its result, carrying this reason. The
          previous version is kept exactly as it read,{" "}
          {sheet.requiresVerification
            ? "and the corrected value has to be verified again — by somebody other than whoever amends it."
            : "and the correction is signed off in your name as you submit it."}
        </p>

        <div className="flex flex-col gap-md">
          {rows.map((row) => (
            <div key={row.parameter.id} className="flex flex-col gap-xs">
              <label htmlFor={`amend-${row.parameter.id}`} className="text-label text-ink">
                {row.parameter.name}
                {row.parameter.unit ? (
                  <span className="text-ink-muted"> ({row.parameter.unit})</span>
                ) : null}
              </label>
              <input
                id={`amend-${row.parameter.id}`}
                // `inputMode` rather than `type="number"`: a number input
                // drops a trailing decimal point while it is being typed
                // and silently rounds what it cannot represent.
                inputMode={row.parameter.dataType === "NUMERIC" ? "decimal" : undefined}
                value={values[row.parameter.id] ?? ""}
                // Only where it is a value in the unit asked for.
                placeholder={unitOf(row) === row.parameter.unit ? (row.result?.value ?? "") : ""}
                onChange={(event) =>
                  setValues((current) => ({ ...current, [row.parameter.id]: event.target.value }))
                }
                data-numeric={row.parameter.dataType === "NUMERIC" ? "" : undefined}
                className={`${CONTROL_BASE} ${controlBorder(false)}`}
              />
              <span className="text-caption text-ink-muted">
                Currently {row.result?.value ?? "—"}
                {unitOf(row) ? ` ${unitOf(row) ?? ""}` : ""}. Leave blank to keep it.
              </span>
            </div>
          ))}
        </div>

        <TextAreaField
          label="Reason for the amendment"
          required
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          hint="Why the reported value was wrong. This is kept with the result for ever."
          rows={4}
        />
      </form>
    </Drawer>
  );
}
