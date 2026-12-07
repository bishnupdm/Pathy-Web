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
          // Mandatory exactly when the test says it needs a specimen, which
          // is the sibling field above. The server refuses the incomplete
          // pair (`assertSpecimenStated`); this is what says so before the
          // save rather than after it.
          requiredWhen: (form) => form.requiresSpecimen !== "false",
          requiredMessage:
            "This test needs a specimen, so it has to name which one. " +
            "Choose a specimen type, or set “Needs a specimen” to no.",
          hint:
            sampleTypes.length === 0
              ? "No specimen types exist yet. Add them under Master data → Specimen types first — until one does, no test can be configured and none can be ordered."
              : "Which specimen is collected. Tests sharing a specimen type and a container share one tube on an order.",
        },
        {
          name: "containerId",
          label: "Container",
          type: "select",
          options: containers,
          clearable: true,
          // Optional, deliberately: a laboratory may draw a specimen type
          // without naming a tube, and a null is read as "unspecified"
          // rather than as a reason to plan a second draw. It is not
          // decoration, though — two tests sharing a specimen type and
          // naming *different* containers are drawn into different tubes.
          hint: "The tube it is drawn into, printed on the label. Two tests sharing a specimen type are drawn together only if their containers agree.",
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
          width: "240px",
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

            // The container too, because it is half of what decides which
            // tube this test is drawn into — two tests can agree on the
            // specimen type and still need separate draws.
            const tube = containers.find((option) => option.value === row.containerId);

            return (
              <span className="text-small text-ink-secondary">
                {named.label}
                <span className="block text-caption text-ink-muted">
                  {tube ? tube.label : "no container named"}
                </span>
              </span>
            );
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
