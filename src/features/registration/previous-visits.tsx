"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { apiRequest } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/status-badge";
import { VISIT_LABEL, VISIT_TONE } from "@/features/patients/types";
import type { Patient, Visit } from "@/features/patients/types";

/** How many of the patient's recent visits are worth showing at a counter. */
const SHOWN = 3;

/** The shape `GET /api/v1/patients/:id/history` returns (docs/API.md §3). */
interface History {
  patient: Patient;
  visits: Visit[];
}

/**
 * What happened to this patient before today — the second half of "find the
 * patient" (Phase UI-13.1, brief §2).
 *
 * A receptionist arrives at this screen to do one of two things: start work,
 * or check what happened last time. The workspace could answer only the
 * first, so confirming "you were here in October, Dr Shah referred you" meant
 * leaving the registration for `/patients/[patientId]` and coming back.
 *
 * ## It reads the endpoint that already exists
 *
 * `GET /patients/:id/history` — the same request the patient profile makes.
 * No new endpoint, no second query: `patient:read` **and** `visit:read`, both
 * of which `@RequirePermissions` demands together, which is why the caller
 * gates this on `visit:read` rather than this component discovering a 403.
 *
 * ## It is supplementary, and fails quietly
 *
 * The registration does not depend on it. A history that cannot be read says
 * so in one line and leaves the stage entirely usable — the alternative is a
 * patient at the counter waiting on an optional panel.
 *
 * ## The answer is keyed by the patient it answers
 *
 * The same rule as `use-record.ts`, for the same reason: while a **new**
 * patient's history is in flight this renders the skeleton, never the
 * previous patient's visits. One person's history beside another person's
 * name is the failure this product must not produce (docs/DESIGN.md §27).
 */
export function PreviousVisits({
  patientId,
  /**
   * The visit this registration just opened, so it is not listed as a
   * previous one. Null before there is one.
   */
  exclude,
}: {
  patientId: string;
  exclude: string | null;
}) {
  const [answer, setAnswer] = useState<{
    key: string;
    visits: Visit[] | null;
    total: number;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    apiRequest<History>(`/api/v1/patients/${patientId}/history`, {
      // One page, the newest first (`VisitsService.list` orders by
      // `visitDate DESC`). One more than is shown, so the count below is not
      // the only thing that knows there are others.
      query: { page: 1, pageSize: SHOWN + 1 },
      signal: controller.signal,
    })
      .then((result) => {
        if (controller.signal.aborted) return;
        // Guarded rather than trusted: this panel is supplementary, and a
        // body that is not the shape this expects must degrade to the line
        // below rather than take the stage down with it. The registration
        // does not depend on a history.
        const visits = Array.isArray(result.data?.visits) ? result.data.visits : null;
        setAnswer({
          key: patientId,
          visits,
          total: visits === null ? 0 : (result.meta?.total ?? visits.length),
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) setAnswer({ key: patientId, visits: null, total: 0 });
      });

    return () => controller.abort();
  }, [patientId]);

  const current = answer?.key === patientId ? answer : null;

  if (current === null) {
    return (
      <SkeletonRegion label="Reading the patient's history" className="flex flex-col gap-sm">
        <Skeleton className="h-3 w-[140px]" />
        <Skeleton className="h-3 w-[260px]" />
      </SkeletonRegion>
    );
  }

  if (current.visits === null) {
    return (
      <p className="text-caption text-ink-muted">
        This patient&rsquo;s earlier visits could not be read. Nothing about this registration
        depends on them.
      </p>
    );
  }

  const earlier = current.visits.filter((visit) => visit.id !== exclude);
  /**
   * Visits before this one.
   *
   * `meta.total` counts every visit the patient has, including the one this
   * registration may have just opened — which is the newest and therefore on
   * the page just read, so subtracting it when it was found keeps the count
   * and the rows telling the same story.
   */
  const total = Math.max(0, current.total - (current.visits.length - earlier.length));

  if (total === 0) {
    return <p className="text-caption text-ink-muted">No earlier visit — this is their first.</p>;
  }

  return (
    <div className="flex flex-col gap-sm">
      <p className="text-caption text-ink-muted">
        {total === 1 ? "1 earlier visit" : `${String(total)} earlier visits`}
      </p>

      <ul className="flex flex-col gap-xs">
        {earlier.slice(0, SHOWN).map((visit) => (
          <li key={visit.id} className="flex flex-wrap items-baseline gap-x-md gap-y-xs">
            <span className="font-mono text-small text-ink">{visit.visitNumber}</span>
            <span className="text-small text-ink-secondary" data-numeric>
              {formatDateTime(visit.visitDate)}
            </span>
            <span className="text-caption text-ink-muted">{visit.branch?.name ?? "—"}</span>
            {/* A referrer is the fact most often checked at the counter, and
                "Walk-in" is a real answer rather than a missing one. */}
            <span className="text-caption text-ink-muted">{visit.doctor?.name ?? "Walk-in"}</span>
            <StatusBadge tone={VISIT_TONE[visit.status]} variant="dot">
              {VISIT_LABEL[visit.status]}
            </StatusBadge>
          </li>
        ))}
      </ul>

      {total > earlier.slice(0, SHOWN).length ? (
        <Link
          href={`/patients/${patientId}`}
          className="self-start text-caption text-primary hover:underline"
        >
          Every visit for this patient
        </Link>
      ) : null}
    </div>
  );
}
