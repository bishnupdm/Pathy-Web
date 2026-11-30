"use client";

import { CatalogueScreen } from "@/features/master-data/catalogue-screen";

export default function DepartmentsPage() {
  return (
    <CatalogueScreen
      resource="departments"
      title="Departments"
      description="Sections of the laboratory that tests belong to."
      readPermission="masterdata:read"
      managePermission="masterdata:manage"
    />
  );
}
