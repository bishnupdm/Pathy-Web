"use client";

import { useCallback, useRef, useState } from "react";

import { ApiError, apiData, apiRequest } from "@/lib/api-client";
import type { Sample } from "./types";

/**
 * Resolving a scanned or typed barcode — docs/UI_IMPLEMENTATION_PLAN.md
 * §S.3 S-2, §S.10 (UI-17, criteria 1–2).
 *
 * ## The defect this exists to fix
 *
 * `/samples` used to resolve a scan by looking for the typed code among
 * **the rows already rendered**, while the search box debounced its query
 * by 250 ms. A handheld scanner types a barcode and presses Enter inside
 * about a tenth of a second, so the match was attempted against the
 * previous page, found nothing, and did nothing — silently. The scanner
 * appeared to be broken.
 *
 * So a scan is resolved by a **request of its own**, which is the only way
 * it can be right regardless of what the list happens to be showing, what
 * page it is on, or which filter is in force.
 *
 * ## An exact barcode, or nothing
 *
 * `GET /samples?search=` is a case-insensitive substring over barcode,
 * order number, patient code and patient name. **A substring hit is never a
 * scan.** A scan is accepted only when exactly one returned row's
 * `barcode` *equals* the typed code, case-insensitively. Anything else is
 * reported — "not known here", or "ambiguous, and here are the candidates".
 * Three outcomes, none of them silent.
 *
 * A small page is enough to decide this, and the reason is worth writing
 * down because it depends on the barcode format: barcodes come from
 * `NumberingService`'s `SAMPLE` scope and are fixed-width, so a **complete**
 * barcode cannot be a strict substring of a different one. A complete code
 * therefore matches at most one row, and a partial code has no exact match
 * at all — in which case the only useful answer is the candidate list.
 * `meta.total` says how many there really are, so the count reported is
 * never the page size.
 *
 * ## The branch selector does not narrow a scan
 *
 * Every list on this screen is narrowed by the shell's branch. A scan is
 * not, deliberately: the question is "what is this tube in my hand", and a
 * filter that answered "not known here" about a specimen the operator is
 * physically holding would be worse than useless. Isolation is unaffected —
 * the server confines every read to the membership's authorised branches
 * whatever the client sends (docs/MULTI_TENANCY.md §11) — and the resolved
 * panel states the specimen's branch so there is nothing to misread.
 *
 * ## Rapid consecutive scans
 *
 * A tray is scanned tube after tube with no pause. Two guards, and both are
 * needed:
 *
 * - **The previous request is aborted** when a new scan starts, so a slow
 *   first response cannot arrive after a fast second one.
 * - **Each scan carries a sequence number** and a response is dropped
 *   unless it belongs to the newest one. Abort alone is not enough: a
 *   response already in flight when `abort()` is called can still settle.
 *
 * `resolve` also **returns** its outcome, so a caller can act on it
 * immediately rather than waiting for a re-render to read it out of state.
 */

/** Everything a scan can come to. */
export type ScanOutcome =
  | { kind: "idle" }
  | { kind: "searching"; code: string }
  /** Exactly one specimen whose barcode equals the typed code. */
  | { kind: "resolved"; sample: Sample }
  /** Nothing here carries that code. The code stays in the box. */
  | { kind: "unknown"; code: string }
  /**
   * The code matched more than one thing, or matched something as a
   * substring without being any specimen's barcode.
   */
  | { kind: "ambiguous"; code: string; candidates: readonly Sample[]; total: number }
  /** The lookup itself did not complete. Distinct from "not found". */
  | { kind: "failed"; code: string; message: string };

/**
 * Enough rows to name the candidates when a code is ambiguous, and still a
 * trivially small request. The plan sketched `pageSize=2`, which is enough
 * to *detect* ambiguity but not enough to satisfy the acceptance criterion
 * that the candidates be listed rather than guessed at.
 */
const CANDIDATE_LIMIT = 5;

export interface Scanner {
  outcome: ScanOutcome;
  /** Resolve a code. Returns the outcome as well as setting it. */
  resolve: (code: string) => Promise<ScanOutcome>;
  /** Back to idle — after accepting a specimen, or on an explicit clear. */
  reset: () => void;
}

export function useScan(): Scanner {
  const [outcome, setOutcome] = useState<ScanOutcome>({ kind: "idle" });

  const inFlight = useRef<AbortController | null>(null);
  const sequence = useRef(0);

  const reset = useCallback(() => {
    inFlight.current?.abort();
    inFlight.current = null;
    // Still bumped: a response from the scan being abandoned must not be
    // able to repopulate the panel after it was cleared.
    sequence.current += 1;
    setOutcome({ kind: "idle" });
  }, []);

  const resolve = useCallback(async (code: string): Promise<ScanOutcome> => {
    const typed = code.trim();
    if (typed === "") return { kind: "idle" };

    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;

    sequence.current += 1;
    const mine = sequence.current;

    /** Only the newest scan may write to state. */
    const settle = (next: ScanOutcome): ScanOutcome => {
      if (sequence.current === mine) setOutcome(next);
      return next;
    };

    settle({ kind: "searching", code: typed });

    try {
      const found = await apiRequest<Sample[]>("/api/v1/samples", {
        query: {
          search: typed,
          // Every status: a scan answers "what is this tube", and a tube
          // that has already been received or rejected is exactly the one
          // somebody needs told about.
          status: "ALL",
          page: 1,
          pageSize: CANDIDATE_LIMIT,
        },
        signal: controller.signal,
      });

      const wanted = typed.toUpperCase();
      const exact = found.data.filter((row) => row.barcode.toUpperCase() === wanted);
      const only = exact.length === 1 ? exact[0] : undefined;

      if (only !== undefined) {
        // The list row carries the specimen type, container, branch, order
        // and patient but not `items`, so the tests on the tube come from
        // the detail route — which is the only way to get them for one
        // specimen without asking the list endpoint for a field it does
        // not serve (§S.9 R-4).
        const detail = await apiData<Sample>(`/api/v1/samples/${only.id}`, {
          signal: controller.signal,
        });
        return settle({ kind: "resolved", sample: detail });
      }

      const total = found.meta?.total ?? found.data.length;
      if (total === 0) return settle({ kind: "unknown", code: typed });

      return settle({ kind: "ambiguous", code: typed, candidates: found.data, total });
    } catch (caught) {
      // An abort is a newer scan superseding this one, not a failure to
      // report. It must never overwrite the newer scan's outcome.
      if (controller.signal.aborted) return { kind: "idle" };

      return settle({
        kind: "failed",
        code: typed,
        message:
          caught instanceof ApiError
            ? caught.message
            : "Could not look that code up. Check the connection and try again.",
      });
    } finally {
      if (inFlight.current === controller) inFlight.current = null;
    }
  }, []);

  return { outcome, resolve, reset };
}
