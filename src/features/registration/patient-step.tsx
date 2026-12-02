"use client";

import { useState } from "react";
import Link from "next/link";
import { UserPlus } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { ageInYears } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { SearchInput } from "@/components/ui/search-input";
import { PatientForm } from "@/features/patients/patient-form";
import { PatientIdentityCard } from "@/features/patients/patient-identity-card";
import { genderLabel, patientName } from "@/features/patients/types";
import type { Patient } from "@/features/patients/types";

/**
 * Step ① — find the patient, or register them.
 *
 * Search-first, exactly as `/patients` is and for the same reason: a
 * duplicate patient is two clinical histories, so finding beats browsing
 * and registering is the secondary action (docs/DESIGN.md §28).
 *
 * `PatientForm` is composed **unchanged** — the same drawer, the same
 * `POST /api/v1/patients`, the same duplicate decision, the same
 * `allowDuplicate` re-submission. That is what makes the workspace's
 * request sequence identical to the standalone screen's (R-1), and it is
 * why the drawer is not inlined: an inlined copy would be a second
 * implementation of the one refusal in this product that only a person at
 * the desk can resolve.
 */
export function PatientStep({
  patient,
  onChosen,
  onCleared,
}: {
  patient: Patient | null;
  onChosen: (patient: Patient) => void;
  onCleared: () => void;
}) {
  const { can } = useAuth();
  const [registering, setRegistering] = useState(false);

  const list = usePaginatedList<Patient>("patients");

  if (patient) {
    return (
      <div className="flex flex-col gap-lg">
        <PatientIdentityCard patient={patient} />

        <div className="flex flex-wrap items-center gap-md">
          <Button type="button" onClick={onCleared}>
            Choose a different patient
          </Button>
          <Link
            href={`/patients/${patient.id}`}
            className="text-small text-primary hover:underline"
          >
            Open the full record
          </Link>
        </div>
      </div>
    );
  }

  const columns: Column<Patient>[] = [
    {
      key: "patientCode",
      header: "Patient ID",
      width: "150px",
      render: (row) => <span className="font-mono text-small text-ink">{row.patientCode}</span>,
    },
    { key: "name", header: "Name", render: (row) => patientName(row) },
    {
      key: "demographics",
      header: "Sex · Age",
      width: "160px",
      render: (row) => {
        const age = ageInYears(row.dateOfBirth);
        return (
          <span className="text-small text-ink-secondary">
            {genderLabel(row.gender)}
            {age === null ? "" : ` · ${row.dobIsEstimated ? "≈" : ""}${String(age)} years`}
          </span>
        );
      },
    },
    {
      key: "phone",
      header: "Phone",
      width: "170px",
      render: (row) => (
        <span className="text-small text-ink-secondary" data-numeric>
          {row.phone ?? "—"}
        </span>
      ),
    },
    {
      key: "choose",
      header: "",
      width: "120px",
      // The row is clickable for the mouse, and `DataTable` leaves a click
      // on a control to that control — but a clickable row is not reachable
      // from the keyboard, so the real action lives here as well. The whole
      // registration is meant to be possible without the mouse.
      render: (row) => (
        <Button type="button" size="sm" onClick={() => onChosen(row)}>
          Choose
        </Button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-lg">
      <div className="flex flex-wrap items-end justify-between gap-md">
        <div className="min-w-[280px] flex-1">
          <SearchInput
            label="Find the patient"
            placeholder="Patient ID, name, phone or email…"
            autoFocus
            value={list.search}
            onChange={(event) => list.setSearch(event.target.value)}
            onClear={() => list.setSearch("")}
          />
        </div>

        {can("patient:create") ? (
          <Button
            type="button"
            variant="primary"
            icon={<UserPlus aria-hidden="true" className="size-4" />}
            onClick={() => setRegistering(true)}
          >
            Register a new patient
          </Button>
        ) : null}
      </div>

      {list.error ? <Alert tone="error">{list.error}</Alert> : null}

      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(row) => row.id}
        caption="Patients matching the search"
        loading={list.loading}
        loadingLabel="Searching patients"
        density="compact"
        onRowClick={onChosen}
        emptyState={
          <EmptyState
            title={list.search === "" ? "Search for the patient." : "Nobody matches that."}
            description={
              list.search === ""
                ? "A patient ID, a name, a phone number or an email address."
                : "Check the spelling, or register them as a new patient."
            }
          />
        }
      />

      <PatientForm
        open={registering}
        patient={null}
        onClose={() => setRegistering(false)}
        onSaved={(saved) => {
          setRegistering(false);
          onChosen(saved);
        }}
      />
    </div>
  );
}
