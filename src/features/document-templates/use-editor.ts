"use client";

import { useCallback, useMemo, useState } from "react";

import { CONTACT_FIELDS, claimEntries, contactEntries } from "./apply-draft";
import type { DraftResolution } from "./apply-draft";
import type { ChromeEdit } from "./editable";
import type { Branding, ContactGlyph, DocumentTemplate } from "./types";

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
 * ## Rows are named, not counted
 *
 * `ChromeHeader.contact` arrives already filtered: a laboratory with no
 * email has three rows, not four with a gap. So a contact row is named by
 * its kind, and a claim by the list it was drawn from. `contactEntries` and `claimEntries` in
 * `apply-draft.ts` build the rows on the page and say which field each came
 * from, so an edit writes to the field actually under it.
 * Do not rebuild either list here: a second copy is how an edit lands in
 * the wrong column.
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
  resolution,
  onBranding,
  onTemplate,
  onOpen,
}: {
  branding: Branding | null;
  template: DocumentTemplate | null;
  /** Which values the branch supplies. Null until the preview arrives. */
  resolution: DraftResolution | null;
  onBranding: (changes: Partial<Branding>) => void;
  onTemplate: (changes: Partial<DocumentTemplate>) => void;
  /** A band's settings were opened. */
  onOpen: () => void;
}): DocumentEditor {
  const [selected, setSelected] = useState<string | null>(null);
  /** The band whose settings are open. */
  const [band, setBand] = useState<string | null>(null);

  /** The contact rows printed, each saying whether the branch owns it. */
  const contacts = useMemo(
    () =>
      branding === null || template === null || resolution === null
        ? []
        : contactEntries(resolution, branding, template),
    [branding, resolution, template],
  );

  /** Contact rows the template shows and nobody has filled in. */
  const emptyContacts = useMemo<ContactGlyph[]>(() => {
    if (template === null || resolution === null || !template.headerShowContact) return [];

    return CONTACT_KINDS.filter(
      (kind) =>
        !contacts.some((row) => row.kind === kind) &&
        (kind !== "PLACE" || template.headerShowAddress) &&
        (kind !== "WEB" || template.headerShowWebsite),
    );
  }, [contacts, resolution, template]);

  /** What each claim writes to: those printed, then the empty badge slots. */
  const badgeFields = useMemo<(keyof DocumentTemplate | null)[]>(() => {
    if (template === null || resolution === null) return [];

    const printed = claimEntries(resolution, template).map((entry) => entry.field);
    if (printed.length >= BADGE_COLUMNS.length) return printed;
    return [...printed, ...BADGE_COLUMNS.filter((column) => !printed.includes(column))];
  }, [resolution, template]);

  /**
   * Whether the branch supplied what is printed there.
   *
   * Such a value is not this screen's to change. Letting it be typed over
   * wrote one branch's telephone number into the whole laboratory's
   * branding, and changed nothing on the page.
   */
  const locked = useCallback(
    (field: string) => {
      if (field === "branding.name") return (resolution?.branch.legalName ?? null) !== null;
      if (field.startsWith(CONTACT)) {
        return contacts.some((row) => row.field === null && `${CONTACT}${row.kind}` === field);
      }
      if (field.startsWith(BADGE)) return badgeFields[indexOf(field, BADGE)] === null;
      return false;
    },
    [badgeFields, contacts, resolution],
  );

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

      if (field.startsWith(CONTACT)) {
        const kind = CONTACT_KINDS.find((each) => `${CONTACT}${each}` === field);
        if (kind !== undefined && !locked(field)) {
          onBranding({ [CONTACT_FIELDS[kind]]: next } as Partial<Branding>);
        }
        return;
      }

      if (field.startsWith(BADGE)) {
        const column = badgeFields[indexOf(field, BADGE)] ?? null;
        if (column !== null) onTemplate({ [column]: next } as Partial<DocumentTemplate>);
        return;
      }

      if (field === "footer.disclaimer") {
        onTemplate({ footerDisclaimerText: next });
      }
    },
    [badgeFields, locked, onBranding, onTemplate],
  );

  /*
   * Clicking a band opens its settings. Clicking text inside one does not
   * open them, and does not close them either: the panel coming and going
   * moves the page sideways under the pointer.
   */
  const select = useCallback(
    (field: string | null) => {
      setSelected(field);
      if (field === null) {
        setBand(null);
      } else if (field in INSPECTORS) {
        setBand(field);
        onOpen();
      } else {
        const owner = field.startsWith("footer.") ? "footer" : "header";
        setBand((open) => (open === null ? null : owner));
      }
    },
    [onOpen],
  );

  return {
    selected,
    select,
    setText,
    locked,
    emptyContacts,
    target: band === null ? null : (INSPECTORS[band] ?? null),
  };
}

const CONTACT = "branding.contact.";
const CONTACT_KINDS: ContactGlyph[] = ["PHONE", "EMAIL", "PLACE", "WEB"];
const BADGE = "footer.badge.";

function indexOf(field: string, prefix: string): number {
  return Number(field.slice(prefix.length));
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
