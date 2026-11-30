"use client";

import { useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { TextField } from "@/components/ui/field";
import { sampleTests } from "./types";
import type { Sample } from "./types";

/** The reasons a specimen is refused, in the words a technician uses. */
const COMMON_REASONS = [
  "Haemolysed",
  "Clotted",
  "Insufficient volume",
  "Wrong container",
  "Unlabelled or mislabelled",
  "Leaked in transit",
] as const;

/**
 * Reject a sample — docs/PHASES.md §16.
 *
 * Two decisions, and they are genuinely separate. The **reason** is a record
 * somebody will read months later when they ask why a test was run twice, so
 * it is required and a CHECK constraint refuses a blank one beneath this.
 * **Recollection** is a decision about the patient: they are still at the
 * counter and can give another sample, or they have gone home and reception
 * must call them. Defaulting either way would make the wrong one invisible,
 * so the choice is explicit.
 *
 * Nothing here decides anything. The rejection, the replacement sample and
 * its barcode all come back from the server; this drawer closes on the
 * response and the caller reloads.
 */
export function RejectSampleForm({
  open,
  sample,
  onClose,
  onRejected,
}: {
  open: boolean;
  sample: Sample;
  onClose: () => void;
  onRejected: (sample: Sample) => void;
}) {
  const [reason, setReason] = useState("");
  const [recollect, setRecollect] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  /**
   * Fresh fields each time the drawer opens.
   *
   * Adjusted during render rather than in an effect, which would paint the
   * previous sample's reason for a frame before clearing it.
   */
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setReason("");
      setRecollect(true);
      setError(null);
    }
  }

  const typed = reason.trim();
  const tests = sampleTests(sample);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (typed === "") return;

    setSaving(true);
    setError(null);

    try {
      const rejected = await apiData<Sample>(`/api/v1/samples/${sample.id}/reject`, {
        method: "POST",
        body: { reason: typed, recollect },
      });
      onRejected(rejected);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Could not reject the sample. Reload it and try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer
      open={open}
      title="Reject sample"
      onClose={onClose}
      footer={
        <>
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="reject-sample-form"
            variant="destructive"
            loading={saving}
            loadingLabel="Rejecting…"
            disabled={typed === ""}
          >
            Reject sample
          </Button>
        </>
      }
    >
      <form
        id="reject-sample-form"
        onSubmit={(event) => void submit(event)}
        noValidate
        className="flex flex-col gap-lg"
      >
        {error ? <Alert tone="error">{error}</Alert> : null}

        <div className="rounded-sm border border-border bg-surface-subtle px-md py-sm">
          <p className="text-caption text-ink-muted">Sample</p>
          <p className="font-mono text-body text-ink">{sample.barcode}</p>
          <p className="mt-xs text-small text-ink-secondary">
            {sample.sampleType?.name ?? "Specimen"}
            {tests.length > 0 ? ` · ${tests.join(", ")}` : ""}
          </p>
        </div>

        <TextField
          label="Reason"
          required
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Why the specimen cannot be used"
          maxLength={500}
          list="sample-rejection-reasons"
          hint="Recorded against the sample permanently."
        />
        {/* A datalist, not a select: these are the common reasons, not the
            only ones, and a technician must be able to describe something
            the list does not anticipate. */}
        <datalist id="sample-rejection-reasons">
          {COMMON_REASONS.map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>

        <label className="flex items-start gap-sm rounded-sm border border-border px-md py-sm">
          <input
            type="checkbox"
            checked={recollect}
            onChange={(event) => setRecollect(event.target.checked)}
            className="mt-xs"
          />
          <span>
            <span className="text-body text-ink">Request a fresh sample</span>
            <span className="mt-xs block text-caption text-ink-muted">
              {recollect
                ? `A new specimen will be added to the collection list${
                    tests.length > 0 ? ` for ${tests.join(", ")}` : ""
                  }.`
                : "The tests on this sample will have no specimen until one is ordered again."}
            </span>
          </span>
        </label>
      </form>
    </Drawer>
  );
}
