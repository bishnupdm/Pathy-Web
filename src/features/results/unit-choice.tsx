"use client";

import { useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { useToast } from "@/lib/use-toast";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Select } from "@/components/ui/select";
import type { EntrySheet, SheetParameter } from "./types";

/** A unit somebody has picked and not confirmed yet. */
export interface PickedUnit {
  parameter: SheetParameter;
  unit: string;
}

/**
 * The unit of one parameter, chosen where it is read
 * (docs/UI_IMPLEMENTATION_PLAN.md §BM).
 *
 * Drawn as the plain text the other units are, with an arrow beside it: it is
 * chosen once by a laboratory and then left alone, so it must not look like
 * another box to fill in on every sheet.
 */
export function UnitChoice({
  parameter,
  choices,
  onPick,
}: {
  parameter: SheetParameter;
  choices: readonly string[];
  onPick: (picked: PickedUnit) => void;
}) {
  return (
    // As wide as the longest unit, which the table would otherwise cut short,
    // and a row of its own, which keeps it level with the plain units.
    <div className="flex w-max">
      <Select
        aria-label={`${parameter.name} unit`}
        value={parameter.unit ?? ""}
        onChange={(event) => onPick({ parameter, unit: event.target.value })}
        className={
          "-mx-sm -my-sm h-9 rounded-md px-sm text-body whitespace-nowrap text-ink-secondary " +
          "transition-colors duration-fast hover:bg-surface-subtle hover:text-ink"
        }
      >
        {choices.map((unit) => (
          <option key={unit} value={unit}>
            {unit}
          </option>
        ))}
      </Select>
    </div>
  );
}

/**
 * Asked before a unit changes, because it changes the test for everybody and
 * not this sheet.
 *
 * What happens to the range and to numbers already saved is the server's to
 * say. Nothing is converted here.
 */
export function UnitQuestion({
  orderItemId,
  picked,
  onClose,
  onChanged,
}: {
  orderItemId: string;
  picked: PickedUnit;
  onClose: () => void;
  onChanged: (sheet: EntrySheet) => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { parameter, unit } = picked;

  async function change() {
    setBusy(true);
    setError(null);

    try {
      const sheet = await apiData<EntrySheet>(`/api/v1/order-items/${orderItemId}/results/unit`, {
        method: "POST",
        body: { parameter: parameter.code, unit },
      });
      onChanged(sheet);
      onClose();
      toast.success(`${parameter.name} is now in ${unit}`);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Could not change the unit. Check the connection and try again.",
      );
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open
      title={`Use ${unit} for ${parameter.name} from now on?`}
      consequence={
        "It changes for every patient, in every test that has it, and so does its normal range. " +
        "Numbers saved in drafts are converted. Results already submitted stay as they are."
      }
      confirmLabel={`Use ${unit}`}
      busy={busy}
      busyLabel="Changing…"
      error={error}
      onConfirm={() => void change()}
      onClose={onClose}
    />
  );
}
