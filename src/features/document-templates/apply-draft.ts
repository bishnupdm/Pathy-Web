import type {
  Branding,
  ChromePalette,
  ContactGlyph,
  DocumentChrome,
  DocumentFont,
  DocumentTemplate,
  DocumentTheme,
} from "./types";

/**
 * What the server stated once, so the editor need not ask again.
 *
 * Mirrors `DraftResolution` on the server.
 */
export interface DraftResolution {
  branch: {
    legalName: string | null;
    name: string;
    phone: string | null;
    email: string | null;
    address: string | null;
    accreditationNumber: string | null;
    footerText: string | null;
  };
  fallback: Record<DocumentTheme, ChromePalette>;
  /** What each typeface is drawn in. */
  fontStacks?: Record<DocumentFont, string>;
  /** Images the laboratory has and the saved template is not printing. */
  artwork?: Artwork;
}

interface Artwork {
  logo: string | null;
  secondaryLogo: string | null;
  /** A branch's own letterhead, which a built header still honours. */
  letterhead: string | null;
  header: string | null;
  footer: string | null;
  page: string | null;
}

/** Every image there is: those in the saved chrome, and those it left out. */
function artworkOf(chrome: DocumentChrome, spare: Artwork | undefined): Artwork {
  const { header, footer } = chrome;
  const uploaded = header?.mode === "UPLOAD";

  return {
    logo: header?.logo ?? spare?.logo ?? null,
    secondaryLogo: header?.secondaryLogo ?? spare?.secondaryLogo ?? null,
    letterhead: (uploaded ? null : header?.image) ?? spare?.letterhead ?? null,
    header: (uploaded ? header.image : null) ?? spare?.header ?? null,
    footer: footer?.image ?? spare?.footer ?? null,
    page: chrome.pageImage ?? spare?.page ?? null,
  };
}

/**
 * Apply unsaved edits to a resolved chrome, in the browser
 * (docs/UI_IMPLEMENTATION_PLAN.md §AE.7).
 *
 * ## Why this is not a second resolver
 *
 * The thing a resolver decides is **precedence** — whose value wins when a
 * branch and a laboratory both have one. That is still the server's: it
 * states the branch side once in `DraftResolution`, and this reads it
 * rather than re-deriving it. What is here is the arithmetic that follows
 * from it, on values the editor itself is holding.
 *
 * The alternative was a round trip per keystroke, which meant two database
 * reads and a base64 of every image — the logo re-encoded on each
 * character — and a preview always a beat behind the typing.
 *
 * ## The server remains the authority
 *
 * A save re-resolves through `snapshotOf` and the editor reloads from it,
 * so anything this got wrong is corrected the moment it is saved. Nothing
 * here can reach a document: a document is only ever rendered from
 * `snapshotOf`.
 *
 * ## Two orderings are mirrored, and must move together
 *
 * The contact rows and the footer claim lines are built in the same order
 * the server builds them. `use-editor.ts` already depends on both to write
 * an edit back to the right column — this is the read half of the same
 * pair, and `apply-draft.test.ts` pins them.
 */
export function applyDraft(
  chrome: DocumentChrome,
  resolution: DraftResolution,
  branding: Branding,
  template: DocumentTemplate,
): DocumentChrome {
  const { branch } = resolution;
  const fallback = resolution.fallback[template.theme];

  // Branch first, laboratory second, the building's name last — the
  // three-deep fallback stated in `BrandingService.resolve`.
  const name = branch.legalName ?? emptyToNull(branding.name) ?? branch.name;

  const palette: ChromePalette = {
    primary: emptyToNull(branding.primaryColor) ?? fallback.primary,
    secondary: emptyToNull(branding.secondaryColor) ?? fallback.secondary,
    text: emptyToNull(branding.textColor) ?? fallback.text,
    accent: emptyToNull(branding.accentColor) ?? fallback.accent,
  };

  const artwork = artworkOf(chrome, resolution.artwork);
  const rows = contactEntries(resolution, branding, template);
  const contact = rows.map((entry) => entry.value);
  // The plain head sets the address on a line of its own.
  const headerRows = template.headerShowContact
    ? rows.filter((row) => template.theme !== "CLASSIC" || row.kind !== "PLACE")
    : [];
  const lines = claimEntries(resolution, template).map((entry) => entry.value);

  // A letterhead's space runs from the paper's edge, so it takes the place of
  // the top and bottom margins as well as the bands.
  const letterhead = template.headerMode === "FULL_PAGE";
  const pageImage = letterhead ? artwork.page : null;

  return {
    ...chrome,
    pageImage,
    theme: template.theme,
    page: {
      size: template.pageSize,
      marginTopMm: letterhead ? 0 : template.marginTopMm,
      marginRightMm: template.marginRightMm,
      marginBottomMm: letterhead ? 0 : template.marginBottomMm,
      marginLeftMm: template.marginLeftMm,
    },
    palette,
    fontStack: resolution.fontStacks?.[branding.fontFamily] ?? chrome.fontStack,
    title: emptyToNull(template.title),
    header:
      template.headerMode === "NONE"
        ? null
        : {
            mode: template.headerMode,
            theme: template.theme,
            heightMm: letterhead ? template.letterheadTopMm : template.headerHeightMm,
            align: template.headerAlign,
            layout: template.headerLayout,
            fit: template.headerFit,
            repeat: template.headerRepeat,
            rule: template.headerRule,
            name,
            tagline: template.headerShowTagline ? emptyToNull(branding.tagline) : null,
            contact: headerRows.map((row) => row.value),
            contactKinds: headerRows.map((row) => row.kind),
            address: template.headerShowAddress
              ? (branch.address ?? emptyToNull(branding.address))
              : null,
            // An edit cannot change an image, only choose which one shows. A
            // replaced one arrives through its own upload response.
            image: template.headerMode === "UPLOAD" ? artwork.header : artwork.letterhead,
            logo: template.headerShowLogo ? artwork.logo : null,
            secondaryLogo: template.headerShowLogo ? artwork.secondaryLogo : null,
            registrationNumber: emptyToNull(branding.registrationNumber),
          },
    footer:
      template.footerMode === "NONE" && !letterhead
        ? null
        : {
            image: template.footerMode === "UPLOAD" ? artwork.footer : null,
            mode: template.footerMode,
            theme: template.theme,
            heightMm: letterhead ? template.letterheadBottomMm : template.footerHeightMm,
            align: template.footerAlign,
            fit: template.footerFit,
            repeat: template.footerRepeat,
            rule: template.footerRule,
            showPageNumbers: template.footerShowPageNumbers,
            numbersOnLetterhead: letterhead,
            contact: template.footerShowContact ? contact : [],
            lines,
            disclaimer: emptyToNull(template.footerDisclaimerText),
          },
    body: {
      ...chrome.body,
      showBarcode: template.showBarcode,
      showWatermark: template.showBodyWatermark,
      showReferringDoctor: template.showReferringDoctor,
      showPatientContact: template.showPatientContact,
      textSizePx: template.textSizePx,
      showUnits: template.showUnits,
      showReferenceRanges: template.showReferenceRanges,
      showAbnormalFlags: template.showAbnormalFlags,
      showMethod: template.showMethod,
      showSpecimen: template.showSpecimen,
      showTimeline: template.showTimeline,
      showSignatures: template.showSignatures,
      signatureHeightMm: template.signatureHeightMm,
      showDepartmentTotals: template.showDepartmentTotals,
      showPaymentHistory: template.showPaymentHistory,
      showAmountInWords: template.showAmountInWords,
      showBalanceDue: template.showBalanceDue,
      showReceivedBy: template.showReceivedBy,
      note: emptyToNull(template.bodyNote),
      disclaimer: emptyToNull(template.disclaimer),
    },
  };
}

/**
 * One printed string, and the field an edit to it writes to.
 *
 * `field` is null when the **branch** supplied the value: this screen edits
 * the laboratory's, so there is nothing here for that edit to write to.
 */
export interface DraftEntry<Row> {
  field: keyof Row | null;
  value: string;
}

/**
 * Phone, email, address, website — the order the server filters them in,
 * with the branch beating the laboratory on the first three and the website
 * being the laboratory's alone.
 *
 * `use-editor.ts` reads the same list to decide which rows the branch
 * owns. Rows are named by kind, never by position: position once let typing
 * over a website change the address.
 */
export function contactEntries(
  { branch }: DraftResolution,
  branding: Branding,
  template: DocumentTemplate,
): ContactEntry[] {
  const offered: { kind: ContactGlyph; branch: string | null; shown: boolean }[] = [
    { kind: "PHONE", branch: branch.phone, shown: true },
    { kind: "EMAIL", branch: branch.email, shown: true },
    { kind: "PLACE", branch: branch.address, shown: template.headerShowAddress },
    { kind: "WEB", branch: null, shown: template.headerShowWebsite },
  ];

  return offered.flatMap((row): ContactEntry[] => {
    if (!row.shown) return [];
    if (row.branch !== null) return [{ kind: row.kind, field: null, value: row.branch }];

    const field = CONTACT_FIELDS[row.kind];
    const value = emptyToNull(branding[field]);
    return value === null ? [] : [{ kind: row.kind, field, value }];
  });
}

/** The branding column behind each kind of contact row. */
export const CONTACT_FIELDS = {
  PHONE: "phone",
  EMAIL: "email",
  PLACE: "address",
  WEB: "website",
} as const satisfies Record<ContactGlyph, keyof Branding>;

export interface ContactEntry extends DraftEntry<Branding> {
  kind: ContactGlyph;
}

/**
 * Accreditation, certification, motto, registration, the branch's standing
 * note. **This order is contract** — the badge strip draws the first three
 * that are present, and the editor writes back through `field`.
 */
export function claimEntries(
  { branch }: DraftResolution,
  template: DocumentTemplate,
): DraftEntry<DocumentTemplate>[] {
  return present<DocumentTemplate>([
    { field: "footerAccreditationText", value: emptyToNull(template.footerAccreditationText) },
    { field: "footerCertificationText", value: emptyToNull(template.footerCertificationText) },
    { field: "footerThankYouText", value: emptyToNull(template.footerThankYouText) },
    emptyToNull(template.footerRegistrationText) === null && branch.accreditationNumber !== null
      ? { field: null, value: `Accreditation ${branch.accreditationNumber}` }
      : { field: "footerRegistrationText", value: emptyToNull(template.footerRegistrationText) },
    { field: null, value: template.footerMode === "BUILT" ? branch.footerText : null },
  ]);
}

interface Candidate<Row> {
  field: keyof Row | null;
  value: string | null;
}

function present<Row>(candidates: Candidate<Row>[]): DraftEntry<Row>[] {
  return candidates.filter((entry): entry is DraftEntry<Row> => entry.value !== null);
}

/**
 * An emptied field is unset, not an empty string.
 *
 * The server's DTOs trim to null on the way in, so a field someone cleared
 * must read as absent here too — otherwise an empty laboratory name would
 * win over the branch's instead of falling through to it.
 */
function emptyToNull(value: string | null): string | null {
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}
