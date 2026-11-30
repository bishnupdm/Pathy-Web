"use client";

import { CatalogueScreen } from "@/features/master-data/catalogue-screen";
import { useCatalogueOptions } from "@/features/master-data/use-catalogue-options";

/**
 * Narrative templates for histopathology and cytology — docs/PHASES.md
 * Phase 11.1, §11.4.
 *
 * Keyed on the specimen type rather than the test, because that is how a
 * pathologist reaches for one: the template for a gastric biopsy is the
 * same whatever the test was ordered as. Leaving the specimen blank makes
 * a template that suits any of them.
 *
 * The four prose fields are the four sections a narrative result carries,
 * so a template drops into a report with no mapping step. They are plain
 * text — a released report has to render identically years later, and an
 * editor's markup is not a stable format to promise that against.
 */
export default function NarrativeTemplatesPage() {
  const sampleTypes = useCatalogueOptions("sample-types");

  return (
    <CatalogueScreen
      resource="narrative-templates"
      title="Narrative templates"
      description="Starting points for histopathology and cytology reporting."
      readPermission="masterdata:read"
      managePermission="masterdata:manage"
      extraFields={[
        {
          name: "sampleTypeId",
          label: "Specimen type",
          type: "select",
          options: sampleTypes,
          clearable: true,
          hint: "Leave blank for a template that suits any specimen.",
        },
        { name: "grossDescription", label: "Gross description", type: "textarea", rows: 4 },
        { name: "microscopy", label: "Microscopy", type: "textarea", rows: 5 },
        { name: "impression", label: "Impression", type: "textarea", rows: 3 },
        { name: "note", label: "Note", type: "textarea", rows: 3 },
      ]}
      columns={[
        {
          key: "sampleTypeId",
          header: "Specimen",
          width: "220px",
          render: (row) => (
            <span className="text-small text-ink-secondary">
              {sampleTypes.find((option) => option.value === row.sampleTypeId)?.label ??
                "Any specimen"}
            </span>
          ),
        },
      ]}
    />
  );
}
