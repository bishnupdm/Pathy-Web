"use client";

import { CatalogueScreen } from "@/features/master-data/catalogue-screen";

/**
 * Common classes, offered as suggestions rather than as the only choices.
 *
 * The real list is open-ended, and a laboratory reporting a class this
 * software had not anticipated must not be blocked by a dropdown.
 */
const CLASSES = [
  "Aminoglycoside",
  "Beta-lactam",
  "Carbapenem",
  "Cephalosporin",
  "Fluoroquinolone",
  "Glycopeptide",
  "Macrolide",
  "Oxazolidinone",
  "Polymyxin",
  "Sulfonamide",
  "Tetracycline",
] as const;

/**
 * The antibiotic master — docs/PHASES.md Phase 11.1.
 *
 * The other axis of Phase 11.3's susceptibility grid. The class groups the
 * rows of a printed report, and the order decides where each sits within
 * its group.
 */
export default function AntibioticsPage() {
  return (
    <CatalogueScreen
      resource="antibiotics"
      title="Antibiotics"
      description="The panel this laboratory tests susceptibility against."
      readPermission="masterdata:read"
      managePermission="masterdata:manage"
      extraFields={[
        {
          name: "antibioticClass",
          label: "Class",
          suggestions: CLASSES,
          hint: "Groups the rows of a susceptibility report. Anything may be typed.",
        },
        {
          name: "displayOrder",
          label: "Order within the class",
          type: "number",
        },
      ]}
      columns={[
        {
          key: "antibioticClass",
          header: "Class",
          width: "190px",
          render: (row) => (
            <span className="text-small text-ink-secondary">
              {(row.antibioticClass as string | null) ?? "—"}
            </span>
          ),
        },
      ]}
    />
  );
}
