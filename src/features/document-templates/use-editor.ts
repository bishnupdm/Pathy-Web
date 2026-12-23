"use client";

import { useCallback, useMemo, useState } from "react";

import type { ChromeEdit } from "./editable";
import type { Branding, DocumentTemplate } from "./types";

/**
 * Turning a click on the document into a change to the model
 * (docs/UI_IMPLEMENTATION_PLAN.md §AE.3).
 *
 * ## Why the mapping lives here and not in the bands
 *
 * `curve-bands.tsx` knows it is drawing a laboratory's name; it does not
 * know that the name is `branding.name` rather than a template field, and
 * it should not. So the bands emit a **field key** and this decides what
 * that key writes to. One table, in one place — which is also what makes
 * the inspector and the inline editor agree about what a click selects.
 *
 * ## The contact rows are resolved, not indexed
 *
 * `ChromeHeader.contact` arrives already filtered: a laboratory with no
 * email has three rows, not four with a gap. So row 1 is not "email" — it
 * is whatever survived the filter. Rebuilding the same order from the
 * branding and the template's toggles is what lets a click on the second
 * row write to the field actually under it. Reading the index as a fixed
 * position is the bug this exists to avoid, and it would silently move a
 * laboratory's address into its email.
 */

/** A field the inspector knows how to describe. */
export interface InspectorTarget {
  field: string;
  title: string;
  description: string;
}

const INSPECTORS: Record<string, InspectorTarget> = {
  header: {
    field: "header",
    title: "Header band",
    description: "What prints across the top of every page.",
  },
  footer: {
    field: "footer",
    title: "Footer band",
    description: "The accreditation strip and the base beneath it.",
  },
};

export interface DocumentEditor extends ChromeEdit {
  /** The inspector to show beside the document, if anything is selected. */
  target: InspectorTarget | null;
}

export function useEditor({
  branding,
  template,
  onBranding,
  onTemplate,
}: {
  branding: Branding | null;
  template: DocumentTemplate | null;
  onBranding: (changes: Partial<Branding>) => void;
  onTemplate: (changes: Partial<DocumentTemplate>) => void;
}): DocumentEditor {
  const [selected, setSelected] = useState<string | null>(null);

  /**
   * The branding fields behind the header's contact rows, in print order.
   *
   * Exactly the order and the filtering `DocumentTemplatesService.snapshotOf`
   * applies, because the rows on screen came from it. If that order changes
   * there, it changes here — the two are a pair, and a comment at each end
   * is cheaper than a defect that moves one laboratory's address into
   * another field.
   */
  const contactFields = useMemo<(keyof Branding)[]>(() => {
    if (branding === null || template === null) return [];

    const candidates: [keyof Branding, boolean][] = [
      ["phone", branding.phone !== null && branding.phone !== ""],
      ["email", branding.email !== null && branding.email !== ""],
      ["address", branding.address !== null && branding.address !== ""],
      [
        "website",
        template.headerShowWebsite && branding.website !== null && branding.website !== "",
      ],
    ];

    return candidates.filter(([, present]) => present).map(([field]) => field);
  }, [branding, template]);

  const setText = useCallback(
    (field: string, value: string) => {
      const next = value === "" ? null : value;

      if (field === "branding.name") {
        onBranding({ name: next });
        return;
      }
      if (field === "branding.tagline") {
        onBranding({ tagline: next });
        return;
      }

      if (field.startsWith("branding.contact.")) {
        const index = Number(field.slice("branding.contact.".length));
        const target = contactFields[index];
        // A row whose field cannot be resolved is left alone rather than
        // written to a guess. It can only happen if the chrome and the
        // branding are momentarily out of step — mid-save, say — and
        // writing the wrong column would be far worse than dropping an edit.
        if (target !== undefined) onBranding({ [target]: next } as Partial<Branding>);
        return;
      }

      if (field.startsWith("footer.badge.")) {
        const index = Number(field.slice("footer.badge.".length));
        const column = BADGE_COLUMNS[index];
        if (column !== undefined) onTemplate({ [column]: next } as Partial<DocumentTemplate>);
        return;
      }

      if (field === "footer.disclaimer") {
        onTemplate({ footerDisclaimerText: next });
      }
    },
    [contactFields, onBranding, onTemplate],
  );

  const select = useCallback((field: string | null) => {
    setSelected(field);
  }, []);

  return {
    selected,
    select,
    setText,
    target: selected === null ? null : (INSPECTORS[selected] ?? null),
  };
}

/**
 * The three badge slots, in the order the strip prints them.
 *
 * They reuse the three claim columns §AD already defined rather than
 * minting badge-shaped ones: a laboratory's accreditation is the same fact
 * whether the theme draws it as a badge or sets it as a line, and a second
 * set of columns would mean switching theme silently emptied the footer.
 */
const BADGE_COLUMNS: (keyof DocumentTemplate)[] = [
  "footerAccreditationText",
  "footerCertificationText",
  "footerThankYouText",
];
