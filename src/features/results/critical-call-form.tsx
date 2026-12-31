"use client";

import { useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { TextAreaField, TextField } from "@/components/ui/field";
import { FLAG_LABEL, formatRange, rangeOf, unitOf } from "./types";
import type { CriticalAcknowledgement, SheetRow } from "./types";

/**
 * Recording that a critical value was telephoned through
 * (docs/PHASES.md Phase 11.2).
 *
 * A value outside the critical bounds is not merely flagged. Somebody has
 * to tell a clinician, and the laboratory has to be able to show afterwards
 * that they did — so this asks for the three things an inspection asks for:
 * **who was told, when, and what they repeated back**. Who made the call is
 * the authenticated user and is never typed in.
 *
 * The read-back is the point of the whole exercise: a clinician repeating
 * the value is what catches a number misheard over a bad line, and it is
 * required rather than encouraged.
 *
 * The value being called about is shown at the top of the drawer, because
 * the person on the telephone is reading it off this screen.
 */
export function CriticalCallForm({
  row,
  onClose,
  onRecorded,
}: {
  row: SheetRow | null;
  onClose: () => void;
  onRecorded: () => void;
}) {
  const toast = useToast();
  const [notifiedPerson, setNotifiedPerson] = useState("");
  const [readBack, setReadBack] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * Cleared whenever a different value is opened, so one call's read-back
   * can never be submitted against another's number.
   *
   * Adjusted during render rather than in an effect, which would paint the
   * previous parameter's read-back for a frame before clearing it — the
   * same pattern `RejectSampleForm` uses.
   */
  const resultId = row?.result?.id ?? null;
  const [lastResultId, setLastResultId] = useState(resultId);
  if (resultId !== lastResultId) {
    setLastResultId(resultId);
    setNotifiedPerson("");
    setReadBack("");
    setError(null);
  }

  if (!row?.result) return null;

  const { parameter, result } = row;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!row?.result) return;

    setBusy(true);
    setError(null);

    try {
      await apiData<CriticalAcknowledgement[]>(`/api/v1/results/${row.result.id}/acknowledge`, {
        method: "POST",
        body: { notifiedPerson, readBack },
      });
      // Only once it is stored: this record is what an inspection reads,
      // and a toast is not allowed to run ahead of it (docs/DESIGN.md §46).
      toast.success("Critical-value call recorded", row.parameter.name);
      onRecorded();
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Could not record the call. Check the connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer open title="Record the critical-value call" onClose={onClose}>
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-lg">
        <div className="rounded-md bg-error-soft px-md py-sm">
          <p className="text-body font-semibold text-error">
            {parameter.name} {result.value} {unitOf(row) ?? ""} —{" "}
            {result.flag ? FLAG_LABEL[result.flag] : "critical"}
          </p>
          <p className="text-caption text-error">
            Reference {formatRange(rangeOf(row))} {unitOf(row) ?? ""}
          </p>
        </div>

        {error ? <Alert tone="error">{error}</Alert> : null}

        <TextField
          label="Who was told"
          required
          value={notifiedPerson}
          maxLength={200}
          onChange={(event) => setNotifiedPerson(event.target.value)}
          hint="The clinician's name, as you would write it in a call log."
        />

        <TextAreaField
          label="Read-back"
          required
          rows={3}
          value={readBack}
          maxLength={2000}
          onChange={(event) => setReadBack(event.target.value)}
          hint="What they repeated back to you, in their words."
        />

        <div className="flex justify-end gap-sm">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            loading={busy}
            loadingLabel="Recording…"
            disabled={busy || notifiedPerson.trim() === "" || readBack.trim() === ""}
          >
            Record the call
          </Button>
        </div>
      </form>
    </Drawer>
  );
}
