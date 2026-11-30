import { Surface } from "@/components/ui/surface";
import { ageInYears, formatDate } from "@/lib/format";
import { genderLabel, patientName } from "./types";
import type { Patient } from "./types";

/**
 * Who this record is — docs/DESIGN.md §27, §65.
 *
 * ## Why it is its own component, and why it sticks
 *
 * The worst outcome any screen in this product can produce is correct work
 * filed against the wrong person. The result sheets already state patient,
 * order and test above the grid for exactly that reason (§33), and the
 * profile deserves the same treatment: identity stays on screen while the
 * history below it scrolls, so there is never a moment where somebody is
 * reading one patient's visits having arrived from another's.
 *
 * ## It shows less than it could
 *
 * Address and email are deliberately absent. §65: a profile left open on a
 * reception desk should not display more than the work requires, and the
 * work here is confirming identity and starting a visit. Both remain in the
 * edit drawer for whoever needs them.
 *
 * ## An estimated age is marked
 *
 * `patients.dob_is_estimated` records that an age was **stated** rather
 * than derived from a birth date, and the two are not the same fact. The
 * `≈` is the whole of that distinction on screen — and reference-range
 * selection still reads `date_of_birth` only, which is the server's
 * business and not this component's.
 */
export function PatientIdentityCard({ patient }: { patient: Patient }) {
  const age = ageInYears(patient.dateOfBirth);

  return (
    <Surface level="band" className="flex flex-wrap items-center gap-x-xxl gap-y-md px-xl py-lg">
      <Fact label="Patient ID" mono>
        {patient.patientCode}
      </Fact>
      <Fact label="Name">{patientName(patient)}</Fact>
      <Fact label="Sex">{genderLabel(patient.gender)}</Fact>
      <Fact label={patient.dobIsEstimated ? "Age (estimated)" : "Age"}>
        {age === null ? "—" : `${patient.dobIsEstimated ? "≈" : ""}${String(age)} years`}
      </Fact>
      <Fact label={patient.dobIsEstimated ? "Date of birth (estimated)" : "Date of birth"} numeric>
        {formatDate(patient.dateOfBirth)}
      </Fact>
      <Fact label="Phone" numeric>
        {patient.phone ?? "—"}
      </Fact>
      <Fact label="Blood group">{patient.bloodGroup ?? "Not known"}</Fact>
    </Surface>
  );
}

function Fact({
  label,
  children,
  mono,
  numeric,
}: {
  label: string;
  children: React.ReactNode;
  mono?: boolean;
  numeric?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col">
      <span className="text-caption text-ink-muted">{label}</span>
      <span
        data-numeric={numeric ? "" : undefined}
        className={"text-body text-ink " + (mono ? "font-mono" : "")}
      >
        {children}
      </span>
    </div>
  );
}
