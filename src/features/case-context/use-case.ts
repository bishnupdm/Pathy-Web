"use client";

import { useAuth } from "@/lib/auth-context";
import { useApi } from "@/lib/use-api";
import type { ApiQuery } from "@/lib/use-api";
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
 * The cost is up to five requests on mount, all small. One its host screen
 * is already making is shared rather than sent again (`useApi`). The
 * minimised strip states counts, so these cannot be deferred until a section
 * is opened.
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

  const patient = useRead<Patient>(
    can("patient:read") && patientId !== null ? `/api/v1/patients/${patientId}` : null,
  );
  const order = useRead<Order>(can("order:read") ? `/api/v1/orders/${orderId}` : null);
  const samples = useRead<Sample[]>(
    can("sample:read") ? `/api/v1/orders/${orderId}/samples` : null,
  );
  const recent = { patientId: patientId ?? "", status: "ALL", pageSize: 6 };
  const invoices = useRead<Invoice[]>(
    can("billing:read") && patientId !== null ? "/api/v1/invoices" : null,
    recent,
  );
  const reports = useRead<Report[]>(
    can("report:read") && patientId !== null ? "/api/v1/reports" : null,
    recent,
  );

  return { patient, order, samples, invoices, reports };
}

/**
 * One record or list, or null: while it is in flight, where the reader may not
 * ask for it (`path` null), and where it failed.
 *
 * Null and `[]` are different: `[]` is "this patient genuinely has none". The
 * sidebar lists a section only for a non-empty array, so both absences read the
 * same to a reader — but only one of them is a claim.
 */
function useRead<T>(path: string | null, query?: ApiQuery): T | null {
  return useApi<T>(path, { query }).data ?? null;
}
