"use client";

import { useEffect, useState } from "react";

import { apiData, apiRequest } from "@/lib/api-client";
import { recallData } from "@/lib/last-answers";
import { useAuth } from "@/lib/auth-context";
import type { Patient } from "@/features/patients/types";
import type { Order } from "@/features/orders/types";
import type { Sample } from "@/features/samples/types";
import type { Invoice } from "@/features/billing/types";
import type { Report } from "@/features/reports/types";

/**
 * Everything the case sidebar states, read by the sidebar itself —
 * docs/UI_IMPLEMENTATION_PLAN.md §AC.
 *
 * ## Why the rail fetches rather than being handed data
 *
 * Because it is **one rail for one case**, and a rail assembled from
 * whatever its host screen happened to have loaded is a rail that differs
 * per screen — which is the defect §AC exists to remove. The bill page had
 * a full patient record and the report page did not; the result sheet knew
 * its own tube and nothing about the money. Fed from the page, those gaps
 * reach the reader. Fed from here, every screen shows the same six sections
 * with the same contents, and the only thing that varies is **who is
 * reading** (below).
 *
 * The cost is up to five requests on mount, all small, all cached by
 * nothing. That is the price of the guarantee, and it is paid once per
 * screen rather than per section: the minimised strip states counts, so
 * these cannot be deferred until a section is opened.
 *
 * ## Permission, not page, decides what is absent
 *
 * Each read is gated on the grant it needs and is **not issued at all**
 * without it — `can()` is for rendering, and a request the server would
 * refuse is a 403 in the console rather than a feature. A reader without
 * `billing:read` has no billing section wherever they are; the same reader
 * has no billing section on the bill screen either, which they cannot open.
 *
 * ## Every failure is silent and leaves its section absent
 *
 * A rail is context beside a main column that reports its own failures. A
 * failed list is **not** "nothing to show": the state stays null, which the
 * sidebar renders as an absent section rather than an empty one, because
 * "this patient has no earlier bills" is a claim a failed request has not
 * established.
 */
export interface CaseData {
  patient: Patient | null;
  order: Order | null;
  samples: Sample[] | null;
  invoices: Invoice[] | null;
  reports: Report[] | null;
}

export function useCase(orderId: string, patientId: string | null): CaseData {
  const { can } = useAuth();

  const patient = useRecord<Patient>(
    can("patient:read") && patientId !== null ? `/api/v1/patients/${patientId}` : null,
  );
  const order = useRecord<Order>(can("order:read") ? `/api/v1/orders/${orderId}` : null);
  const samples = useList<Sample>(
    can("sample:read") ? `/api/v1/orders/${orderId}/samples` : null,
    undefined,
  );
  const invoices = useList<Invoice>(
    can("billing:read") && patientId !== null ? "/api/v1/invoices" : null,
    { patientId: patientId ?? "", status: "ALL", pageSize: 6 },
  );
  const reports = useList<Report>(
    can("report:read") && patientId !== null ? "/api/v1/reports" : null,
    { patientId: patientId ?? "", status: "ALL", pageSize: 6 },
  );

  return { patient, order, samples, invoices, reports };
}

/**
 * One record, or null — while it is in flight, where the reader may not
 * ask for it, and where the request failed.
 *
 * `path` null means "do not ask", which is how a permission gate keeps a
 * section absent without a refused request.
 *
 * **Keyed by the path it answers for**, which is the pattern `SheetTests`
 * already uses: moving from one case to another must not show the previous
 * patient's facts while the new read is in flight, and the alternative —
 * clearing the state at the top of the effect — is a `setState` in an
 * effect body, which cascades a render.
 */
function useRecord<T>(path: string | null): T | null {
  const [answered, setAnswered] = useState<{ path: string; value: T } | null>(null);

  useEffect(() => {
    if (path === null) return;
    const controller = new AbortController();

    apiData<T>(path, { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) setAnswered({ path, value });
      })
      .catch(() => {
        // Silent: the section stays absent. See the note above.
      });

    return () => controller.abort();
  }, [path]);

  if (answered !== null && answered.path === path) return answered.value;
  return path === null ? null : (recallData<T>(path) ?? null);
}

/**
 * One list, or null until it has answered.
 *
 * Null and `[]` are different: null is "not asked, in flight, or failed"
 * and `[]` is "this patient genuinely has none". The sidebar lists a
 * section only for a non-empty array, so both absences read the same to a
 * reader — but only one of them is a claim.
 */
function useList<T>(
  path: string | null,
  query: Record<string, string | number> | undefined,
): T[] | null {
  const [answered, setAnswered] = useState<{ key: string; rows: T[] } | null>(null);

  // Stringified so an object literal rebuilt on every render does not
  // re-run the effect — the query is small and flat, and this is cheaper
  // than asking every caller to memoise one. It also keys the answer, as
  // `useRecord` keys its own.
  const key = `${path ?? ""}|${query === undefined ? "" : JSON.stringify(query)}`;

  useEffect(() => {
    if (path === null) return;
    const controller = new AbortController();

    apiRequest<T[]>(path, { query, signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setAnswered({ key, rows: result.data });
      })
      .catch(() => {
        // Silent: the section stays absent. See the note above.
      });

    return () => controller.abort();
    // `query` is covered by `key`, which is its stringification.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, key]);

  if (answered !== null && answered.key === key) return answered.rows;
  return path === null ? null : (recallData<T[]>(path, query) ?? null);
}
