"use client";

import { useCallback, useRef, useState } from "react";

import { ApiError, apiData, apiRequest } from "@/lib/api-client";
import type { Patient } from "@/features/patients/types";
import { mintEventId } from "@/features/samples/transition";
import { createPatientBody } from "./create-request";
import type { QuickBillPatient } from "./form-state";
import { phoneTail } from "./phone";
import { nothingWasSaved } from "./use-submit-bill";

/** How many patients on one number the sheet will list before giving up. */
const MATCH_LIMIT = 10;

export type LookupState =
  /** No complete number yet. A patient without one is registered from here. */
  | { kind: "idle" }
  | { kind: "searching" }
  /** Several people on one number — a family. The clerk picks. */
  | { kind: "choosing"; matches: readonly Patient[] }
  /** Somebody registered: found, picked, or just created by this sheet. */
  | { kind: "existing"; patient: Patient }
  /**
   * Somebody new. `allowDuplicate` once a person has looked at who already
   * holds this number and said it is not them.
   */
  | { kind: "new"; allowDuplicate: boolean }
  /** The server thinks this is somebody it knows, and wants a decision. */
  | { kind: "duplicate"; message: string }
  /** The search or the opening did not work; nobody has been identified. */
  | { kind: "failed"; message: string };

export type Registration =
  { patient: Patient } | { duplicate: true } | { error: string; uncertain: boolean };

export interface PatientLookup {
  state: LookupState;
  /** Look a complete number up. */
  search: (phone: string) => void;
  /** Adopt somebody already picked on another screen. */
  open: (patientId: string) => void;
  /** Adopt one of several matches. */
  choose: (patient: Patient) => void;
  /** Not the person found: somebody new on the same number. */
  someoneElse: () => void;
  /**
   * Create the patient. Called by Create and by nothing else, so everything
   * typed before that press is what gets stored.
   */
  register: (
    sheet: QuickBillPatient,
    options?: { allowDuplicate?: boolean },
  ) => Promise<Registration>;
  /** The number changed: whatever was found was found for another number. */
  reset: () => void;
}

/**
 * Who the bill is for.
 *
 * A match is by `phoneTail`, the rule the server's own duplicate check uses,
 * because its search is a substring one and would otherwise offer the wrong
 * person.
 */
export function usePatientLookup(): PatientLookup {
  const [state, setState] = useState<LookupState>({ kind: "idle" });
  const inFlight = useRef<AbortController | null>(null);
  /** One id per sheet, so a retried registration is the same person. */
  const [newPatientId] = useState(mintEventId);

  const begin = useCallback((): AbortController => {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    setState({ kind: "searching" });
    return controller;
  }, []);

  const reset = useCallback(() => {
    inFlight.current?.abort();
    inFlight.current = null;
    setState({ kind: "idle" });
  }, []);

  const search = useCallback(
    (phone: string) => {
      const tail = phoneTail(phone);
      if (tail === "") return;
      const controller = begin();

      apiRequest<Patient[]>("/api/v1/patients", {
        query: { search: tail, pageSize: MATCH_LIMIT },
        signal: controller.signal,
      }).then(
        (found) => {
          if (controller.signal.aborted) return;
          const matches = found.data.filter((candidate) => phoneTail(candidate.phone) === tail);
          const [only] = matches;
          if (only === undefined) setState({ kind: "new", allowDuplicate: false });
          else if (matches.length === 1) setState({ kind: "existing", patient: only });
          else setState({ kind: "choosing", matches });
        },
        (caught: unknown) => {
          if (controller.signal.aborted) return;
          setState({
            kind: "failed",
            message: caught instanceof ApiError ? caught.message : "Could not look this number up.",
          });
        },
      );
    },
    [begin],
  );

  const open = useCallback(
    (patientId: string) => {
      const controller = begin();

      apiData<Patient>(`/api/v1/patients/${patientId}`, { signal: controller.signal }).then(
        (patient) => {
          if (!controller.signal.aborted) setState({ kind: "existing", patient });
        },
        (caught: unknown) => {
          if (controller.signal.aborted) return;
          setState({
            kind: "failed",
            message:
              caught instanceof ApiError
                ? caught.message
                : "Could not open that patient. Enter their mobile number instead.",
          });
        },
      );
    },
    [begin],
  );

  const choose = useCallback((patient: Patient) => setState({ kind: "existing", patient }), []);
  const someoneElse = useCallback(() => setState({ kind: "new", allowDuplicate: true }), []);

  const allowed = state.kind === "new" && state.allowDuplicate;
  const register = useCallback(
    async (
      sheet: QuickBillPatient,
      { allowDuplicate = allowed }: { allowDuplicate?: boolean } = {},
    ): Promise<Registration> => {
      try {
        const patient = await apiData<Patient>("/api/v1/patients", {
          method: "POST",
          body: createPatientBody(sheet, { id: newPatientId, allowDuplicate }),
        });
        setState({ kind: "existing", patient });
        return { patient };
      } catch (caught) {
        if (caught instanceof ApiError && caught.status === 409) {
          setState({ kind: "duplicate", message: caught.message });
          return { duplicate: true };
        }
        if (allowDuplicate) setState({ kind: "new", allowDuplicate: true });
        return {
          error:
            caught instanceof ApiError
              ? caught.message
              : "Could not reach the server. Check the connection.",
          uncertain: !nothingWasSaved(caught),
        };
      }
    },
    [allowed, newPatientId],
  );

  return { state, search, open, choose, someoneElse, register, reset };
}
