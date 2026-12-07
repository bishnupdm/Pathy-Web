"use client";

import Link from "next/link";

import { Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CatalogueScreen } from "@/features/master-data/catalogue-screen";
import { useCatalogueOptions } from "@/features/master-data/use-catalogue-options";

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
 * Whether a test needs a specimen — `tests.requires_specimen`.
 *
 * A select rather than a checkbox because `CatalogueScreen` posts a form of
 * strings and has no boolean control, and adding one to a primitive nine
 * routes depend on is a bigger change than this field warrants. Two named
 * options also read better than an unlabelled tick: the question is which
 * of two states the laboratory is asserting, and both deserve words.
 *
 * `required`, so there is no blank option. The laboratory has to say.
 */
const SPECIMEN_REQUIREMENT = [
  { value: "true", label: "Yes — a specimen is collected" },
  { value: "false", label: "No — this test needs no specimen" },
] as const;

/**
 * Tests.
 *
 * The name links through to the test's parameters and reference ranges —
 * the configuration that actually governs result entry — rather than opening
 * the edit drawer, which only covers the test's own fields.
 */
export default function TestsPage() {
  // The three catalogues a test references. Each is one request for a page
  // of a hundred, shared by the drawer and the table — not a second
  // implementation of any of them (`useCatalogueOptions`).
  const sampleTypes = useCatalogueOptions("sample-types");
  const containers = useCatalogueOptions("containers");
  const departments = useCatalogueOptions("departments");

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
        {
          name: "departmentId",
          label: "Department",
          type: "select",
          options: departments,
          clearable: true,
          hint: "Which discipline reports it. Groups the catalogue and the worklist.",
        },
        {
          name: "requiresSpecimen",
          label: "Needs a specimen",
          type: "select",
          required: true,
          options: SPECIMEN_REQUIREMENT,
          hint: "A test that needs one cannot be ordered until a specimen type is set below.",
        },
        {
          name: "sampleTypeId",
          label: "Specimen type",
          type: "select",
          options: sampleTypes,
          clearable: true,
          hint: "Which specimen is collected. Tests sharing a type share one tube on an order.",
        },
        {
          name: "containerId",
          label: "Container",
          type: "select",
          options: containers,
          clearable: true,
          hint: "The tube it is drawn into. Printed on the specimen label.",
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
          key: "specimen",
          header: "Specimen",
          width: "200px",
          render: (row) => {
            // The whole point of the column: an unconfigured test is called
            // what it is, in the business-status palette, wherever somebody
            // is looking at the catalogue. It cannot be ordered, and until
            // this said so the only way to find out was to try.
            if (row.requiresSpecimen === false) {
              return <span className="text-small text-ink-muted">None needed</span>;
            }

            const named = sampleTypes.find((option) => option.value === row.sampleTypeId);
            if (!named) {
              return (
                <span className="text-small text-status-rejected-fg">
                  <span aria-hidden="true">! </span>
                  Not configured
                </span>
              );
            }

            return <span className="text-small text-ink-secondary">{named.label}</span>;
          },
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
