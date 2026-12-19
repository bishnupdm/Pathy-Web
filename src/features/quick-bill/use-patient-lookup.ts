"use client";

import { useCallback, useRef, useState } from "react";

import { ApiError, apiData, apiRequest } from "@/lib/api-client";
import type { Patient } from "@/features/patients/types";
import { createPatientBody, patientReady } from "./create-request";
import { phoneTail } from "./phone";
import type { QuickBillPatient } from "./form-state";

/** How many patients on one number the sheet will list before giving up. */
const MATCH_LIMIT = 10;

export type LookupState =
  /** Nothing asked yet, or the number has been edited since. */
  | { kind: "idle" }
  | { kind: "searching" }
  /** Several people on one number — a family. The clerk picks. */
  | { kind: "choosing"; matches: readonly Patient[] }
  /** Somebody already registered, adopted into the sheet. */
  | { kind: "existing"; patient: Patient }
  /** Nobody has this number. Registration happens once the sheet is ready. */
  | { kind: "new" }
  | { kind: "registering" }
  | { kind: "registered"; patient: Patient }
  /** The server refused as a likely duplicate and is awaiting a decision. */
  | { kind: "duplicate"; message: string }
  | { kind: "failed"; message: string };

export interface PatientLookup {
  state: LookupState;
  /** Look this number up. Ten digits; the caller gates on that. */
  search: (phone: string) => void;
  /** Adopt one of several matches. */
  choose: (patient: Patient) => void;
  /** "None of these" — a new person on a number somebody else already has. */
  declineMatches: () => void;
  /**
   * Register, if the sheet is ready and nobody is registered yet —
   * searching first when leaving the section is the first time this number
   * has been looked up at all (see the function's own comment).
   */
  registerIfReady: (sheet: QuickBillPatient) => void;
  /** Register past a duplicate refusal, which is somebody's judgement. */
  registerAnyway: (sheet: QuickBillPatient) => void;
  /** The number was edited: whatever was resolved is no longer about it. */
  reset: () => void;
}

/**
 * Finding the patient behind a mobile number, and registering them when
 * there is none.
 *
 * ## The search decides, the sheet acts
 *
 * The lookup answers one question — is this person already here? — and the
 * answer is a state, not a side effect. Nothing is written by searching.
 * Registration happens later, from `registerIfReady`, once the sheet holds
 * what `POST /patients` demands: the API requires a first name and a sex,
 * so a record created at the moment of search could only be a placeholder,
 * and a placeholder in the patient list is a real patient to everyone who
 * reads it afterwards. `registerIfReady` searches on the sheet's behalf too,
 * if leaving the section is the first time a ready, unsearched number is
 * ever asked about — see its own comment for why that is still safe.
 *
 * ## It never guesses `allowDuplicate`
 *
 * Choosing "none of these" against a number that already has patients on it
 * *is* the judgement the server refuses a registration to obtain, so that
 * gesture — and the one after a 409 — are the only two things that set it.
 * It is held in a ref rather than in the state because it survives the
 * transitions that follow it, and because it must never be reachable by
 * anything that merely re-renders.
 */
export function usePatientLookup({
  onIdentified,
}: {
  /** Fires when an already-registered patient is adopted, so the sheet fills. */
  onIdentified: (patient: Patient) => void;
}): PatientLookup {
  const [state, setState] = useState<LookupState>({ kind: "idle" });

  const inFlight = useRef<AbortController | null>(null);
  const allowDuplicate = useRef(false);
  /**
   * Guards the auto-registration against firing twice.
   *
   * A ref, not the state: focus can leave the section twice before a render
   * commits the `registering` state, and the second one would post a second
   * patient. Cleared only by `reset`, which is the number changing.
   */
  const registering = useRef(false);

  const reset = useCallback(() => {
    inFlight.current?.abort();
    inFlight.current = null;
    allowDuplicate.current = false;
    registering.current = false;
    setState({ kind: "idle" });
  }, []);

  const search = useCallback(
    /**
     * `onNew` fires the instant this search itself resolves to "nobody holds
     * it" — `registerIfReady` is the caller that needs that, for a number
     * leaving the section has never had looked up at all (see there).
     */
    (phone: string, onNew?: () => void) => {
      const tail = phoneTail(phone);
      if (tail === "") return;

      inFlight.current?.abort();
      const controller = new AbortController();
      inFlight.current = controller;
      allowDuplicate.current = false;
      registering.current = false;
      setState({ kind: "searching" });

      void (async () => {
        try {
          const found = await apiRequest<Patient[]>("/api/v1/patients", {
            query: { search: tail, pageSize: MATCH_LIMIT },
            signal: controller.signal,
          });
          if (controller.signal.aborted) return;

          // The server matched the digits as a substring; this is the same
          // number by the rule that actually refuses a duplicate.
          const matches = found.data.filter((candidate) => phoneTail(candidate.phone) === tail);

          if (matches.length === 0) {
            setState({ kind: "new" });
            onNew?.();
          } else if (matches.length === 1 && matches[0]) {
            setState({ kind: "existing", patient: matches[0] });
            onIdentified(matches[0]);
          } else setState({ kind: "choosing", matches });
        } catch (caught) {
          if (controller.signal.aborted) return;
          setState({
            kind: "failed",
            message:
              caught instanceof ApiError
                ? caught.message
                : "Could not look that number up. Check the connection and try again.",
          });
        }
      })();
    },
    [onIdentified],
  );

  const choose = useCallback(
    (patient: Patient) => {
      setState({ kind: "existing", patient });
      onIdentified(patient);
    },
    [onIdentified],
  );

  const declineMatches = useCallback(() => {
    // Somebody looked at the people on this number and said none of them is
    // the one at the counter. That is exactly what the server asks for.
    allowDuplicate.current = true;
    setState({ kind: "new" });
  }, []);

  const register = useCallback((sheet: QuickBillPatient) => {
    if (registering.current || !patientReady(sheet)) return;
    registering.current = true;
    setState({ kind: "registering" });

    void (async () => {
      try {
        const created = await apiData<Patient>("/api/v1/patients", {
          method: "POST",
          body: createPatientBody(sheet, { allowDuplicate: allowDuplicate.current }),
        });
        setState({ kind: "registered", patient: created });
      } catch (caught) {
        // Released so the decision the clerk is about to make can retry.
        registering.current = false;
        if (caught instanceof ApiError && caught.status === 409) {
          setState({ kind: "duplicate", message: caught.message });
        } else {
          setState({
            kind: "failed",
            message:
              caught instanceof ApiError
                ? caught.message
                : "Could not register this patient. Check the connection and try again.",
          });
        }
      }
    })();
  }, []);

  /**
   * Read from the render's own `state` rather than from a `setState`
   * updater: an updater is allowed to run twice, and the second run would
   * post a second patient. `registering` would catch that, but a guard is
   * not a licence to put a request inside a reducer.
   *
   * ## The other thing this closes: a number nobody ever looked up
   *
   * `state.kind` is `"new"` only once a search has actually resolved that
   * way — pressing Enter in the phone box, or tapping its icon. A clerk who
   * types the number and tabs straight on to the next field, without either,
   * leaves it `"idle"` forever, and this used to do nothing for it: nobody
   * was ever registered, `Create` had no patient id to send, and the sheet
   * gave no reason why.
   *
   * So an **idle, ready, unsearched** sheet is searched here instead of
   * left alone — this is still the one place a lookup is allowed to act on
   * its own, and it registers the moment that search itself says nobody
   * holds the number, same as the explicit path above. Anything the sheet
   * has already resolved to some other way — existing, choosing, mid-flight,
   * a duplicate awaiting a decision — is untouched: only the gap between
   * "never asked" and "asked and come back new" is being closed.
   */
  const registerIfReady = useCallback(
    (sheet: QuickBillPatient) => {
      if (state.kind === "new") {
        register(sheet);
        return;
      }
      if (state.kind === "idle" && patientReady(sheet)) {
        search(sheet.phone, () => register(sheet));
      }
    },
    [state.kind, register, search],
  );

  const registerAnyway = useCallback(
    (sheet: QuickBillPatient) => {
      allowDuplicate.current = true;
      register(sheet);
    },
    [register],
  );

  return { state, search, choose, declineMatches, registerIfReady, registerAnyway, reset };
}
