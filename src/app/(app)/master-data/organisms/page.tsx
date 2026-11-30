"use client";

import { CatalogueScreen } from "@/features/master-data/catalogue-screen";

const GRAM_STAINS = [
  { value: "POSITIVE", label: "Gram positive" },
  { value: "NEGATIVE", label: "Gram negative" },
  { value: "VARIABLE", label: "Gram variable" },
  { value: "NOT_APPLICABLE", label: "Not applicable" },
] as const;

const LABEL = new Map<string, string>(GRAM_STAINS.map((stain) => [stain.value, stain.label]));

/**
 * The organism master — docs/PHASES.md Phase 11.1.
 *
 * One axis of the susceptibility grid Phase 11.3 builds. Organisms are
 * retired rather than deleted: an isolate reported last year still names
 * the organism it grew.
 */
export default function OrganismsPage() {
  return (
    <CatalogueScreen
      resource="organisms"
      title="Organisms"
      description="What a culture can grow, and how each is reported."
      readPermission="masterdata:read"
      managePermission="masterdata:manage"
      extraFields={[
        {
          name: "gramStain",
          label: "Gram reaction",
          type: "select",
          required: true,
          options: GRAM_STAINS,
          hint: "Not applicable covers yeasts, moulds and parasites.",
        },
      ]}
      columns={[
        {
          key: "gramStain",
          header: "Gram",
          width: "160px",
          render: (row) => (
            <span className="text-small text-ink-secondary">
              {LABEL.get(row.gramStain as string) ?? "—"}
            </span>
          ),
        },
      ]}
    />
  );
}
