"use client";

import { CatalogueScreen } from "@/features/master-data/catalogue-screen";

/**
 * Referring doctors.
 *
 * No `code` field: doctors are searched by name or registration number, not
 * by a code staff would have to memorise (docs/DATABASE.md §14).
 */
export default function DoctorsPage() {
  return (
    <CatalogueScreen
      resource="doctors"
      title="Doctors"
      description="Referring and consulting doctors recorded by this laboratory."
      readPermission="doctor:read"
      managePermission="doctor:manage"
      hasCode={false}
      extraFields={[
        { name: "registrationNumber", label: "Registration number" },
        { name: "specialization", label: "Specialisation" },
        { name: "phone", label: "Phone" },
        { name: "email", label: "Email" },
      ]}
      columns={[
        {
          key: "registrationNumber",
          header: "Registration",
          render: (row) => (
            <span className="text-small text-ink-secondary" data-numeric>
              {(row.registrationNumber as string | null) ?? "—"}
            </span>
          ),
        },
        {
          key: "specialization",
          header: "Specialisation",
          render: (row) => (
            <span className="text-small text-ink-secondary">
              {(row.specialization as string | null) ?? "—"}
            </span>
          ),
        },
      ]}
    />
  );
}
