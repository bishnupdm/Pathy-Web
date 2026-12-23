import type {
  Branding,
  ChromePalette,
  DocumentChrome,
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

  // Phone, email, address, website — the order the server filters them in,
  // with the branch beating the laboratory on the first three and the
  // website being the laboratory's alone.
  const contact = [
    branch.phone ?? emptyToNull(branding.phone),
    branch.email ?? emptyToNull(branding.email),
    template.headerShowAddress ? (branch.address ?? emptyToNull(branding.address)) : null,
    template.headerShowWebsite ? emptyToNull(branding.website) : null,
  ].filter((part): part is string => part !== null);

  // Accreditation, certification, motto, registration, the branch's
  // standing note. **This order is contract** — the badge strip draws the
  // first three and the editor writes back to the column at each position.
  const lines = [
    emptyToNull(template.footerAccreditationText),
    emptyToNull(template.footerCertificationText),
    emptyToNull(template.footerThankYouText),
    emptyToNull(template.footerRegistrationText) ??
      (branch.accreditationNumber === null ? null : `Accreditation ${branch.accreditationNumber}`),
    template.footerMode === "BUILT" ? branch.footerText : null,
  ].filter((line): line is string => line !== null);

  // A whole-page letterhead is bytes, which an edit cannot change — it
  // arrives through its own upload response. What an edit *can* do is
  // switch the mode away from it, and then the bands come back.
  const pageImage = template.headerMode === "FULL_PAGE" ? chrome.pageImage : null;

  return {
    ...chrome,
    pageImage,
    theme: template.theme,
    page: {
      size: template.pageSize,
      marginTopMm: template.marginTopMm,
      marginRightMm: template.marginRightMm,
      marginBottomMm: template.marginBottomMm,
      marginLeftMm: template.marginLeftMm,
    },
    palette,
    title: emptyToNull(template.title),
    header:
      template.headerMode === "NONE" || chrome.header === null
        ? null
        : {
            ...chrome.header,
            mode: template.headerMode,
            theme: template.theme,
            heightMm: template.headerHeightMm,
            align: template.headerAlign,
            layout: template.headerLayout,
            fit: template.headerFit,
            repeat: template.headerRepeat,
            rule: template.headerRule,
            name,
            tagline: template.headerShowTagline ? emptyToNull(branding.tagline) : null,
            contact: template.headerShowContact ? contact : [],
            // The images stay as the server inlined them: an edit cannot
            // change bytes, and a replaced one arrives through its own
            // upload response.
            logo: template.headerShowLogo ? chrome.header.logo : null,
            secondaryLogo: template.headerShowLogo ? chrome.header.secondaryLogo : null,
            registrationNumber: emptyToNull(branding.registrationNumber),
          },
    footer:
      template.footerMode === "NONE" || chrome.footer === null
        ? null
        : {
            ...chrome.footer,
            mode: template.footerMode,
            theme: template.theme,
            heightMm: template.footerHeightMm,
            align: template.footerAlign,
            fit: template.footerFit,
            repeat: template.footerRepeat,
            rule: template.footerRule,
            showPageNumbers: template.footerShowPageNumbers,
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
