"use client";

import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { patientName } from "@/features/patients/types";
import type { Patient, Visit } from "@/features/patients/types";
import { VisitFields, useVisitDraft } from "./visit-fields";

/**
 * Create a visit — docs/DESIGN.md §29.
 *
 * One drawer, four fields, no multi-page wizard: this is the highest
 * frequency action a receptionist performs and every extra step is paid for
 * hundreds of times a day.
 *
 * ## The fields and the request moved out; the drawer did not
 *
 * `useVisitDraft` and `VisitFields` are now shared with the registration
 * workspace's first stage, which asks the same questions inline rather than
 * behind a drawer (Phase UI-13.1). This component is unchanged in every way
 * a caller can observe — same props, same title, same `POST /api/v1/visits`
 * body — because the body is now written in exactly one place and both
 * callers use it.
 *
 * `/patients/[patientId]` and `/visits` keep this drawer. The branch selector
 * still appears only when there is a choice to make: a membership with one
 * branch has nothing to decide and the server fills it in
 * (docs/MULTI_TENANCY.md §11).
 */
export function VisitForm({
  open,
  patient,
  onClose,
  onCreated,
}: {
  open: boolean;
  patient: Patient;
  onClose: () => void;
  onCreated: (visit: Visit) => void;
}) {
  const draft = useVisitDraft({ active: open });

  /**
   * Fresh fields each time the drawer opens.
   *
   * Adjusted during render rather than in an effect, which would paint the
   * previous visit's values for a frame before clearing them.
   */
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) draft.reset();
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const created = await draft.create(patient.id);
    if (created) onCreated(created);
  }

  return (
    <Drawer
      open={open}
      title="New visit"
      onClose={onClose}
      footer={
        <>
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          {/* Disabled while in flight — docs/DESIGN.md §80. */}
          <Button
            type="submit"
            form="visit-form"
            variant="primary"
            loading={draft.saving}
            loadingLabel="Creating visit…"
          >
            Create visit
          </Button>
        </>
      }
    >
      <form
        id="visit-form"
        onSubmit={(event) => void submit(event)}
        noValidate
        className="flex flex-col gap-lg"
      >
        {draft.error ? <Alert tone="error">{draft.error}</Alert> : null}

        <div className="rounded-sm border border-border bg-surface-subtle px-md py-sm">
          <p className="text-caption text-ink-muted">Patient</p>
          <p className="text-body text-ink">{patientName(patient)}</p>
          <p className="font-mono text-caption text-ink-secondary">{patient.patientCode}</p>
        </div>

        <VisitFields draft={draft} />
      </form>
    </Drawer>
  );
}
