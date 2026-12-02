"use client";

import Link from "next/link";

import { Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CatalogueScreen } from "@/features/master-data/catalogue-screen";

/**
 * The three result shapes a test can produce (docs/PHASES.md Phase 11.1).
 *
 * This is the field the whole of Phase 11 branches on — it decides the
 * entry screen, the result table and the report layout — so it is offered
 * on the test itself rather than inferred from whether parameters exist.
 */
const RESULT_TYPES = [
  { value: "QUANTITATIVE", label: "Quantitative" },
  { value: "MICROBIOLOGY", label: "Microbiology" },
  { value: "NARRATIVE", label: "Narrative" },
] as const;

const RESULT_LABEL = new Map<string, string>(RESULT_TYPES.map((type) => [type.value, type.label]));

/**
 * Tests.
 *
 * The name links through to the test's parameters and reference ranges —
 * the configuration that actually governs result entry — rather than opening
 * the edit drawer, which only covers the test's own fields.
 */
export default function TestsPage() {
  return (
    <CatalogueScreen
      resource="tests"
      title="Tests"
      description="Diagnostic tests this laboratory offers, and what they measure."
      readPermission="masterdata:read"
      managePermission="masterdata:manage"
      secondaryAction={
        <Link href="/master-data/tests/import">
          <Button type="button" icon={<Upload aria-hidden="true" className="size-4" />}>
            Bulk import
          </Button>
        </Link>
      }
      extraFields={[
        {
          name: "resultType",
          label: "Result type",
          type: "select",
          required: true,
          options: RESULT_TYPES,
          hint: "Decides the entry screen and the report layout. Effectively fixed once results exist.",
        },
        { name: "method", label: "Method", hint: "Printed on the report — “CLIA”, “Enzymatic”." },
        { name: "price", label: "Price", hint: "Decimal amount, e.g. 250.00" },
        { name: "turnaroundTime", label: "Turnaround (minutes)", type: "number" },
      ]}
      columns={[
        {
          key: "detail",
          header: "Parameters",
          width: "140px",
          render: (row) => (
            <Link
              href={`/master-data/tests/${row.id}`}
              className="text-small text-primary hover:underline"
            >
              Configure →
            </Link>
          ),
        },
        {
          key: "resultType",
          header: "Result",
          width: "140px",
          render: (row) => (
            <span className="text-small text-ink-secondary">
              {RESULT_LABEL.get(row.resultType as string) ?? "Quantitative"}
            </span>
          ),
        },
        {
          key: "price",
          header: "Price",
          numeric: true,
          width: "110px",
          render: (row) => <span className="text-ink">{(row.price as string) ?? "0.00"}</span>,
        },
        {
          key: "turnaroundTime",
          header: "TAT",
          numeric: true,
          width: "90px",
          render: (row) => (
            <span className="text-small text-ink-secondary">
              {row.turnaroundTime ? `${String(row.turnaroundTime)}m` : "—"}
            </span>
          ),
        },
      ]}
    />
  );
}
