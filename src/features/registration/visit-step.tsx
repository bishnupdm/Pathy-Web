"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarCheck } from "lucide-react";

import { formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { DescriptionList, Fact } from "@/components/ui/description-list";
import { EmptyState } from "@/components/ui/data-table";
import { Surface } from "@/components/ui/surface";
import { StatusBadge } from "@/components/status-badge";
import { VISIT_LABEL, VISIT_TONE } from "@/features/patients/types";
import type { Patient, Visit } from "@/features/patients/types";
import { VisitForm } from "@/features/visits/visit-form";

/**
 * Step ② — the visit this work belongs to.
 *
 * `VisitForm` is composed **unchanged**: the same drawer, the same
 * `POST /api/v1/visits`, the same branch and referrer fields, the same
 * rule that a branch is offered only where there is a choice. The visit is
 * the parent of the order, so this step exists to make sure nothing is
 * created ahead of it (R-1).
 *
 * One visit per registration. A patient with two visits in a day is a real
 * thing, but it is two registrations — and `/visits` is still where every
 * other case is handled.
 */
export function VisitStep({
  patient,
  visit,
  onCreated,
}: {
  patient: Patient;
  visit: Visit | null;
  onCreated: (visit: Visit) => void;
}) {
  const [creating, setCreating] = useState(false);

  return (
    <div className="flex flex-col gap-lg">
      {visit ? (
        <Surface level="outline" padding="md">
          <DescriptionList>
            <Fact label="Visit" mono>
              {visit.visitNumber}
            </Fact>
            <Fact label="Status">
              <StatusBadge tone={VISIT_TONE[visit.status]} size="sm">
                {VISIT_LABEL[visit.status]}
              </StatusBadge>
            </Fact>
            <Fact label="Opened" numeric>
              {formatDateTime(visit.visitDate)}
            </Fact>
            <Fact label="Branch">{visit.branch?.name ?? "—"}</Fact>
            <Fact label="Referring doctor">{visit.doctor?.name ?? "Walk-in"}</Fact>
          </DescriptionList>
        </Surface>
      ) : (
        <Surface level="outline" className="px-xxl py-huge">
          <EmptyState
            icon={<CalendarCheck aria-hidden="true" className="size-5" />}
            title="No visit yet."
            description="A visit is what the order and its invoice belong to. One visit covers everything ordered at this counter now."
          />
        </Surface>
      )}

      {visit ? (
        <div className="flex flex-wrap items-center gap-md">
          <Link
            href={`/patients/${patient.id}`}
            className="text-small text-primary hover:underline"
          >
            Every visit for this patient
          </Link>
        </div>
      ) : (
        <div>
          <Button type="button" variant="primary" onClick={() => setCreating(true)}>
            Create the visit
          </Button>
        </div>
      )}

      <VisitForm
        open={creating}
        patient={patient}
        onClose={() => setCreating(false)}
        onCreated={(created) => {
          setCreating(false);
          onCreated(created);
        }}
      />
    </div>
  );
}
