"use client";

import { CatalogueScreen } from "@/features/master-data/catalogue-screen";

export default function SampleTypesPage() {
  return (
    <CatalogueScreen
      resource="sample-types"
      title="Sample types"
      description="The specimen a test is performed on — serum, plasma, urine."
      readPermission="masterdata:read"
      managePermission="masterdata:manage"
    />
  );
}
