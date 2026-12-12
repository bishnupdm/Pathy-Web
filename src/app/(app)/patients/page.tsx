"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useUrlFilter } from "@/lib/use-url-filter";
import { useToast } from "@/lib/use-toast";
import { ageInYears, formatDate } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { FILTER_CONTROL, FilterBar, FilterChip, FilterField } from "@/components/ui/filter-bar";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { SearchInput } from "@/components/ui/search-input";
import { PatientForm } from "@/features/patients/patient-form";
import { genderLabel, patientName } from "@/features/patients/types";
import type { Patient } from "@/features/patients/types";

/**
 * Patient search and registration — docs/DESIGN.md §28, docs/PHASES.md §13.
 *
 * Search-first by design, because that is the workflow: find the patient,
 * and register only if they are genuinely new. The search box is therefore
 * the first thing on the page and holds focus, and registration is the
 * secondary action beside it rather than the thing the screen opens on.
 *
 * One box covers code, name, phone and email — a receptionist has whatever
 * the patient just said, not a field name. Date of birth is a separate
 * filter because it is what separates two people with a common name.
 *
 * ## The row is the target
 *
 * There used to be an "Actions" column whose only content was a "View" link
 * to the page the patient code and the name already linked to — three ways
 * to the same place, costing a column on a dense table. The whole row now
 * navigates, and the two real links remain for the keyboard
 * (docs/UI_IMPLEMENTATION_PLAN.md §F.2).
 */
/** No date chosen is the default, so absence is how it is written. */
const dateParam = (raw: string | null): string => raw ?? "";

export default function PatientsPage() {
  const { can } = useAuth();
  const router = useRouter();
  const toast = useToast();

  const [dateOfBirth, setDateOfBirth] = useUrlFilter("dateOfBirth", dateParam);
  const list = usePaginatedList<Patient>(
    "patients",
    { dateOfBirth: dateOfBirth === "" ? undefined : dateOfBirth },
    { urlState: true },
  );

  const [registering, setRegistering] = useState(false);

  const canRegister = can("patient:create");

  if (!can("patient:read")) {
    return (
      <Alert tone="info" title="No access to patient records">
        You do not have permission to view patient records. An administrator can grant it.
      </Alert>
    );
  }

  const columns: Column<Patient>[] = [
    {
      key: "patientCode",
      header: "Patient ID",
      width: "150px",
      render: (row) => (
        <Link
          href={`/patients/${row.id}`}
          className="font-mono text-small text-primary hover:underline"
        >
          {row.patientCode}
        </Link>
      ),
    },
    {
      key: "name",
      header: "Name",
      render: (row) => (
        <Link href={`/patients/${row.id}`} className="text-ink hover:underline">
          {patientName(row)}
        </Link>
      ),
    },
    {
      key: "demographics",
      header: "Sex · Age",
      width: "160px",
      render: (row) => {
        const age = ageInYears(row.dateOfBirth);
        return (
          <span className="text-small text-ink-secondary">
            {genderLabel(row.gender)}
            {/* "≈" on an estimate: an age derived from what someone said is
                not the same fact as one derived from a birth certificate. */}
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
      key: "dateOfBirth",
      header: "Date of birth",
      width: "150px",
      render: (row) => (
        <span className="text-small text-ink-secondary" data-numeric>
          {row.dobIsEstimated ? "Estimated" : formatDate(row.dateOfBirth)}
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Patients"
        description="Search before registering — the same person registered twice is two histories that never meet."
        action={
          canRegister ? (
            <Button
              type="button"
              variant="primary"
              icon={<UserPlus aria-hidden="true" className="size-4" />}
              onClick={() => setRegistering(true)}
            >
              Register patient
            </Button>
          ) : undefined
        }
      />

      <FilterBar
        search={
          <SearchInput
            label="Search patients"
            placeholder="Patient ID, name, phone or email…"
            autoFocus
            value={list.search}
            onChange={(event) => list.setSearch(event.target.value)}
            onClear={() => list.setSearch("")}
          />
        }
        chips={
          dateOfBirth ? (
            <FilterChip
              label="Date of birth"
              value={formatDate(dateOfBirth)}
              onRemove={() => setDateOfBirth("")}
            />
          ) : null
        }
      >
        <FilterField label="Date of birth">
          <input
            type="date"
            aria-label="Date of birth"
            value={dateOfBirth}
            onChange={(event) => setDateOfBirth(event.target.value)}
            className={FILTER_CONTROL}
          />
        </FilterField>
      </FilterBar>

      {list.error ? <Alert tone="error">{list.error}</Alert> : null}

      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(row) => row.id}
        rowHref={(row) => `/patients/${row.id}`}
        caption="Patients registered at this laboratory"
        loading={list.loading}
        loadingLabel="Loading patients"
        emptyState={
          <EmptyState
            title={
              list.search || dateOfBirth
                ? "No patient matches that search."
                : "No patients registered yet."
            }
            description={
              list.search || dateOfBirth
                ? "Check the spelling, or register them if they are genuinely new."
                : undefined
            }
            action={
              canRegister ? (
                <Button type="button" variant="primary" onClick={() => setRegistering(true)}>
                  {list.search || dateOfBirth ? "Register a new patient" : "Register the first one"}
                </Button>
              ) : undefined
            }
          />
        }
      />

      <Pagination
        page={list.meta.page ?? 1}
        pageSize={list.meta.pageSize ?? 25}
        total={list.meta.total ?? 0}
        onPageChange={list.setPage}
      />

      <PatientForm
        open={registering}
        patient={null}
        onClose={() => setRegistering(false)}
        onSaved={(patient) => {
          setRegistering(false);
          toast.success("Patient registered", `${patientName(patient)} · ${patient.patientCode}`);
          // Straight to the new patient: registration is almost always the
          // first step of creating their visit (docs/DESIGN.md §78).
          router.push(`/patients/${patient.id}`);
        }}
      />
    </div>
  );
}
