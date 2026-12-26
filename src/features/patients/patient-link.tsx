import { HoverCardLink } from "@/components/ui/hover-card";
import { formatAge, formatDate } from "@/lib/format";
import { genderLabel, patientName } from "./types";
import type { Patient } from "./types";

/**
 * A patient's name in a list: the name alone, their details on hover, and
 * their page on click.
 *
 * It reads only the patient the list already loaded, so hovering costs no
 * request. A fact the record does not hold is left out rather than dashed.
 */
export function PatientLink({ patient }: { patient: Patient }) {
  const name = patientName(patient);

  const facts: { label: string; value: string | null }[] = [
    { label: "Phone", value: patient.phone },
    {
      label: "Date of birth",
      value:
        patient.dateOfBirth === null
          ? null
          : `${formatDate(patient.dateOfBirth)}${patient.dobIsEstimated ? " (estimated)" : ""}`,
    },
    { label: "Blood group", value: patient.bloodGroup },
    { label: "Email", value: patient.email },
    { label: "Address", value: patient.address },
  ];

  return (
    <HoverCardLink
      href={`/patients/${patient.id}`}
      card={
        <div className="flex flex-col gap-md">
          <div className="flex flex-col gap-xs">
            <span className="text-body font-semibold break-words text-ink">{name}</span>
            <span className="flex flex-wrap items-center gap-x-sm text-caption text-ink-muted">
              <span className="font-mono">{patient.patientCode}</span>
              <span aria-hidden="true">·</span>
              <span>
                {patient.dateOfBirth === null ? "" : `${formatAge(patient.dateOfBirth)}, `}
                {genderLabel(patient.gender)}
              </span>
            </span>
          </div>

          {facts.some((fact) => fact.value) ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-lg gap-y-xs border-t border-border pt-md text-small">
              {facts.map((fact) =>
                fact.value ? (
                  <div key={fact.label} className="contents">
                    <dt className="text-ink-muted">{fact.label}</dt>
                    <dd className="min-w-0 break-words text-ink">{fact.value}</dd>
                  </div>
                ) : null,
              )}
            </dl>
          ) : null}
        </div>
      }
    >
      {name}
    </HoverCardLink>
  );
}
