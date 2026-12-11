"use client";

import { useEffect, useState } from "react";

import { ApiError, apiData, apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { AuthorizedBranch } from "@/lib/auth-context";
import { SelectField, TextField } from "@/components/ui/field";
import type { Visit } from "@/features/patients/types";

interface DoctorOption {
  id: string;
  name: string;
}

/**
 * What a visit is being opened with, and the one request that opens it.
 *
 * Extracted from `VisitForm` for the registration workspace's merged first
 * stage (Phase UI-13.1), which asks the same four questions inline instead of
 * behind a drawer. The extraction is the whole point: **there is one
 * implementation of `POST /api/v1/visits`**, so the stage and the drawer send
 * byte-identical bodies and a rule added to one cannot be missing from the
 * other. A second copy of this body is how an order ends up filed at the
 * wrong branch.
 *
 * It is state and a request, not markup — `VisitFields` below renders it, and
 * the two callers lay those fields out differently (a drawer column, a
 * two-column stage grid) without disagreeing about what a visit is.
 */
export interface VisitDraft {
  /** This membership's authorised branches — never the laboratory's list. */
  branches: readonly AuthorizedBranch[];
  /**
   * Whether a branch is worth asking about.
   *
   * A membership with one branch has nothing to decide and the server fills
   * it in (docs/MULTI_TENANCY.md §11); a single-option dropdown would be a
   * field that can only be answered one way.
   */
  canChooseBranch: boolean;
  branchId: string;
  setBranchId: (branchId: string) => void;
  /** Named so the caller can say "Walk-in" where this is empty. */
  doctorId: string;
  setDoctorId: (doctorId: string) => void;
  notes: string;
  setNotes: (notes: string) => void;
  doctors: readonly DoctorOption[];
  canReadDoctors: boolean;
  /** The request's own refusal, or null. */
  error: string | null;
  /** The branch field's refusal, shown under the field rather than above it. */
  branchError: string | null;
  saving: boolean;
  /** Fresh fields — called when a drawer opens, or after a patient changes. */
  reset: () => void;
  /**
   * Open the visit. Returns the created visit, or null when it was refused —
   * in which case `error` or `branchError` says why.
   */
  create: (patientId: string) => Promise<Visit | null>;
}

/**
 * The branch, referrer and notes of a visit about to be created.
 *
 * `active` gates the referrer read: a drawer that is shut and a stage that is
 * not open should not be asking for a hundred doctors.
 */
export function useVisitDraft({ active }: { active: boolean }): VisitDraft {
  const { user, can } = useAuth();
  const branches = user?.activeTenant?.branches ?? [];

  const [branchId, setBranchId] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [notes, setNotes] = useState("");
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [branchError, setBranchError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const canReadDoctors = can("doctor:read");
  const canChooseBranch = branches.length > 1;

  /**
   * The branch the request will carry.
   *
   * Derived rather than seeded into state, which is what the drawer used to
   * do on every open. A single-branch membership contributes its one branch
   * without a field and without a pre-fill that could be left stale by an
   * authorisation refresh; the server checks it regardless.
   */
  const soleBranchId = canChooseBranch ? "" : (branches[0]?.id ?? "");
  const effectiveBranchId = canChooseBranch ? branchId : soleBranchId;

  /**
   * Referring doctors, read only while the fields are on screen.
   *
   * Only the active ones: a retired referrer is kept so old visits still
   * resolve them, not so new visits can pick them (docs/DATABASE.md §43). A
   * failure yields none rather than an error — the field is optional, and a
   * walk-in has no referrer at all, so a missing list must never be able to
   * block a visit.
   */
  useEffect(() => {
    if (!active || !canReadDoctors) return;
    const controller = new AbortController();

    apiRequest<DoctorOption[]>("/api/v1/doctors", {
      query: { pageSize: 100, status: "ACTIVE" },
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) setDoctors(result.data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setDoctors([]);
      });

    return () => controller.abort();
  }, [active, canReadDoctors]);

  function reset(): void {
    setBranchId("");
    setDoctorId("");
    setNotes("");
    setError(null);
    setBranchError(null);
  }

  async function create(patientId: string): Promise<Visit | null> {
    // The server's own refusal — "Choose the branch this visit takes place
    // at." — moved earlier, where the field is. `VisitsService.resolveBranch`
    // answers 400 for exactly this case and stays the authority; asking here
    // only means nobody discovers it after committing in front of a patient.
    if (canChooseBranch && branchId === "") {
      setBranchError("Choose the branch this visit takes place at.");
      setError(null);
      return null;
    }

    setBranchError(null);
    setSaving(true);
    setError(null);

    try {
      return await apiData<Visit>("/api/v1/visits", {
        method: "POST",
        body: {
          patientId,
          ...(effectiveBranchId ? { branchId: effectiveBranchId } : {}),
          ...(doctorId ? { doctorId } : {}),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        },
      });
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "Could not create the visit. Try again.",
      );
      return null;
    } finally {
      setSaving(false);
    }
  }

  return {
    branches,
    canChooseBranch,
    branchId,
    setBranchId,
    doctorId,
    setDoctorId,
    notes,
    setNotes,
    doctors,
    canReadDoctors,
    error,
    branchError,
    saving,
    reset,
    create,
  };
}

/**
 * The visit's fields, as a fragment.
 *
 * A fragment rather than a laid-out block: the drawer stacks them in one
 * column and the registration stage puts the branch and the referrer side by
 * side, and neither layout belongs to the fields themselves.
 *
 * A field nobody can answer is **absent**, not disabled — the branch where
 * there is no choice, the referrer without `doctor:read`.
 */
export function VisitFields({ draft }: { draft: VisitDraft }) {
  return (
    <>
      {draft.canChooseBranch ? (
        <SelectField
          label="Branch"
          required
          value={draft.branchId}
          error={draft.branchError ?? undefined}
          onChange={(event) => draft.setBranchId(event.target.value)}
        >
          <option value="">Choose a branch…</option>
          {draft.branches.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </SelectField>
      ) : null}

      {draft.canReadDoctors ? (
        <SelectField
          label="Referring doctor"
          hint="Leave blank for a walk-in."
          value={draft.doctorId}
          onChange={(event) => draft.setDoctorId(event.target.value)}
        >
          <option value="">No referring doctor</option>
          {draft.doctors.map((doctor) => (
            <option key={doctor.id} value={doctor.id}>
              {doctor.name}
            </option>
          ))}
        </SelectField>
      ) : null}

      <TextField
        label="Notes"
        value={draft.notes}
        onChange={(event) => draft.setNotes(event.target.value)}
      />
    </>
  );
}
