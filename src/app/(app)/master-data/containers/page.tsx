"use client";

import { CatalogueScreen } from "@/features/master-data/catalogue-screen";

export default function ContainersPage() {
  return (
    <CatalogueScreen
      resource="containers"
      title="Containers"
      description="Tubes and vessels samples are collected into."
      readPermission="masterdata:read"
      managePermission="masterdata:manage"
    />
  );
}
