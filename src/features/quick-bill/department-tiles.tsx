"use client";

import {
  Activity,
  Bone,
  Brain,
  Building2,
  FlaskConical,
  HeartPulse,
  Microscope,
  Radiation,
  Scan,
  ScanLine,
  Stethoscope,
  Waves,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import type { CatalogueOption } from "@/features/master-data/use-catalogue-options";

/**
 * An icon per modality, matched on words rather than on a code.
 *
 * Departments are a laboratory's own master data — this cannot know that a
 * given tenant spells ultrasound "USG", "Ultrasound" or "SONOGRAPHY". So
 * the table is keyed on the words that appear in a name, longest match
 * first, and anything unrecognised gets the generic mark rather than a
 * wrong one. An icon is decoration here: the tile's own label is what says
 * what it is (docs/DESIGN.md §6), so a fallback costs nothing.
 */
const BY_KEYWORD: readonly (readonly [string, LucideIcon])[] = [
  ["OUTSOURCE", Building2],
  ["MAMMO", Radiation],
  ["CARDIO", HeartPulse],
  ["DIGITAL XRAY", Bone],
  ["XRAY", Bone],
  ["X-RAY", Bone],
  ["CT", ScanLine],
  ["MRI", Brain],
  ["EEG", Brain],
  ["EPS", Activity],
  ["ECG", HeartPulse],
  ["ECHO", HeartPulse],
  ["USG", Waves],
  ["ULTRA", Waves],
  ["SONO", Waves],
  ["OPG", Scan],
  ["DENTAL", Scan],
  ["PATH", Microscope],
  ["LAB", FlaskConical],
];

export function iconForDepartment(label: string): LucideIcon {
  const upper = label.toUpperCase();
  for (const [keyword, icon] of BY_KEYWORD) {
    if (upper.includes(keyword)) return icon;
  }
  return Stethoscope;
}

/**
 * The modality strip — one tile per department, each adding its own
 * investigation group to the bill.
 *
 * A tile is a **toggle**, not a navigation: pressing it opens that
 * department's group and pressing it again takes it away, which is the same
 * thing the group's own ✕ does. `aria-pressed` is what carries that, so the
 * strip announces which departments are on the bill rather than relying on
 * the border colour (docs/DESIGN.md §6).
 *
 * It lists every active department rather than a fixed list of modalities.
 * A laboratory that does no radiology has no radiology tiles, and one that
 * adds a department gets a tile for it without a code change — which is the
 * whole reason `departments` is master data.
 */
export function DepartmentTiles({
  departments,
  openIds,
  onToggle,
  loading,
}: {
  departments: readonly CatalogueOption[];
  /** Department ids with a group on the bill. */
  openIds: readonly string[];
  onToggle: (department: CatalogueOption) => void;
  loading: boolean;
}) {
  if (departments.length === 0) {
    return (
      <p className="text-small text-ink-muted">
        {loading
          ? "Loading departments…"
          : "No departments are configured, so there is nothing to bill for yet. An administrator can add them under Master data → Departments."}
      </p>
    );
  }

  return (
    <div className="flex flex-wrap gap-sm">
      {departments.map((department) => {
        const Icon = iconForDepartment(department.label);
        const open = openIds.includes(department.value);

        return (
          <button
            key={department.value}
            type="button"
            aria-pressed={open}
            onClick={() => onToggle(department)}
            className={
              "flex min-w-[88px] flex-col items-center gap-xs rounded-md border px-md py-sm " +
              "text-small transition-colors duration-fast " +
              (open
                ? "border-primary bg-primary-soft font-semibold text-primary"
                : "border-border bg-surface text-ink-secondary hover:border-ink-muted hover:bg-surface-subtle hover:text-ink")
            }
          >
            <Icon aria-hidden="true" className="size-5 shrink-0" />
            <span className="max-w-[10rem] truncate">{department.label}</span>
          </button>
        );
      })}
    </div>
  );
}
