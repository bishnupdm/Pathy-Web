"use client";

import { CatalogueScreen } from "@/features/master-data/catalogue-screen";

export default function PackagesPage() {
  return (
    <CatalogueScreen
      resource="packages"
      title="Packages"
      description="Bundles of tests sold at a single price."
      readPermission="masterdata:read"
      managePermission="masterdata:manage"
      extraFields={[{ name: "price", label: "Price", hint: "Decimal amount, e.g. 900.00" }]}
      columns={[
        {
          key: "price",
          header: "Price",
          numeric: true,
          width: "120px",
          render: (row) => <span className="text-ink">{(row.price as string) ?? "0.00"}</span>,
        },
      ]}
    />
  );
}
