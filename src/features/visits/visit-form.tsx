"use client";

import { useEffect, useState } from "react";

import { ApiError, apiData, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { SelectField, TextField } from "@/components/ui/field";
import { patientName } from "@/features/patients/types";
import type { Patient, Visit } from "@/features/patients/types";

interface DoctorOption {
  id: string;
  name: string;
}

/**
 * Create a visit — docs/DESIGN.md §29.
 *
 * One drawer, four fields, no multi-page wizard: this is the highest
 * frequency action a receptionist performs and every extra step is paid for
 * hundreds of times a day.
 *
 * The branch selector appears only when there is a choice to make. A
 * membership with one branch has nothing to decide, and the server fills it
 * in (docs/MULTI_TENANCY.md §11) — showing a single-option dropdown would be
 * a field that can only be answered one way.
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
  const { user, can } = useAuth();
  const branches = user?.activeTenant?.branches ?? [];

  const [branchId, setBranchId] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [notes, setNotes] = useState("");
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const canReadDoctors = can("doctor:read");

  /**
   * Referring doctors, loaded once the drawer is actually open.
   *
   * Only the active ones: a retired referrer is kept so old visits still
   * resolve them, not so new visits can pick them (docs/DATABASE.md §43).
   */
  useEffect(() => {
    if (!open || !canReadDoctors) return;
    const controller = new AbortController();

    apiRequest<DoctorOption[]>("/api/v1/doctors", {
      query: { pageSize: 100, status: "ACTIVE" },
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) setDoctors(result.data);
      })
      .catch(() => {
        // A missing referrer list must not block the visit: the field is
        // optional, and a walk-in has no referrer at all.
        if (!controller.signal.aborted) setDoctors([]);
      });

    return () => controller.abort();
  }, [open, canReadDoctors]);

  /**
   * Fresh fields each time the drawer opens.
   *
   * Adjusted during render rather than in an effect, which would paint the
   * previous visit's values for a frame before clearing them. The branch is
   * pre-filled when there is only one, so the common case needs no answer.
   */
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setBranchId(branches.length === 1 ? (branches[0]?.id ?? "") : "");
      setDoctorId("");
      setNotes("");
      setError(null);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);

    try {
      const visit = await apiData<Visit>("/api/v1/visits", {
        method: "POST",
        body: {
          patientId: patient.id,
          ...(branchId ? { branchId } : {}),
          ...(doctorId ? { doctorId } : {}),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        },
      });
      onCreated(visit);
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "Could not create the visit. Try again.",
      );
    } finally {
      setSaving(false);
    }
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
            loading={saving}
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
        {error ? <Alert tone="error">{error}</Alert> : null}

        <div className="rounded-sm border border-border bg-surface-subtle px-md py-sm">
          <p className="text-caption text-ink-muted">Patient</p>
          <p className="text-body text-ink">{patientName(patient)}</p>
          <p className="font-mono text-caption text-ink-secondary">{patient.patientCode}</p>
        </div>

        {branches.length > 1 ? (
          <SelectField
            label="Branch"
            required
            value={branchId}
            onChange={(event) => setBranchId(event.target.value)}
          >
            <option value="">Choose a branch…</option>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </SelectField>
        ) : null}

        {canReadDoctors ? (
          <SelectField
            label="Referring doctor"
            hint="Leave blank for a walk-in."
            value={doctorId}
            onChange={(event) => setDoctorId(event.target.value)}
          >
            <option value="">No referring doctor</option>
            {doctors.map((doctor) => (
              <option key={doctor.id} value={doctor.id}>
                {doctor.name}
              </option>
            ))}
          </SelectField>
        ) : null}

        <TextField label="Notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
      </form>
    </Drawer>
  );
}
