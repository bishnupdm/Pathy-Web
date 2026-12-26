import { describe, expect, it } from "vitest";

import { applyDraft } from "./apply-draft";
import type { DraftResolution } from "./apply-draft";
import type { Branding, DocumentChrome, DocumentTemplate } from "./types";

/**
 * Applying unsaved edits in the browser
 * (docs/UI_IMPLEMENTATION_PLAN.md §AE.7).
 *
 * ## What is pinned here
 *
 * 1. **Precedence is the server's, and is obeyed.** A branch that states
 *    its own legal name, address, phone or email beats whatever is typed
 *    into the laboratory's — typing into a field the branch overrides must
 *    visibly do nothing, because that is what will print.
 * 2. **Two orderings are contract** — the contact rows and the footer
 *    claim lines — because `use-editor.ts` writes an edit back to the
 *    column at each position. If either moves on the server it moves here.
 * 3. **An emptied field is unset, not blank.** The server's DTOs trim to
 *    null, so a cleared laboratory name must fall through to the branch
 *    rather than printing nothing.
 */

const resolution: DraftResolution = {
  branch: {
    legalName: null,
    name: "Main Branch",
    phone: null,
    email: null,
    address: null,
    accreditationNumber: null,
    footerText: null,
  },
  fallback: {
    CLASSIC: { primary: "#16181d", secondary: "#4a4f5a", text: "#16181d", accent: "#16181d" },
    CURVE: { primary: "#0f3c4c", secondary: "#4a4f5a", text: "#16181d", accent: "#17b3a3" },
    BOLD: { primary: "#1d3557", secondary: "#4a4f5a", text: "#16181d", accent: "#f2a03d" },
    ELEGANT: { primary: "#5a1e3c", secondary: "#4a4f5a", text: "#16181d", accent: "#b8935a" },
  },
};

const branding = (over: Partial<Branding> = {}): Branding =>
  ({
    name: null,
    tagline: null,
    logoFileId: null,
    secondaryLogoFileId: null,
    registrationNumber: null,
    phone: null,
    email: null,
    address: null,
    website: null,
    primaryColor: null,
    secondaryColor: null,
    textColor: null,
    accentColor: null,
    fontFamily: "HELVETICA",
    version: 1,
    ...over,
  }) as Branding;

const template = (over: Partial<DocumentTemplate> = {}): DocumentTemplate =>
  ({
    theme: "CURVE",
    pageSize: "A4",
    marginTopMm: 12,
    marginRightMm: 12,
    marginBottomMm: 12,
    marginLeftMm: 12,
    headerMode: "BUILT",
    letterheadTopMm: 50,
    letterheadBottomMm: 38,
    designHeaderMode: "BUILT",
    headerHeightMm: 38,
    headerFit: "CONTAIN",
    headerAlign: "CENTER",
    headerLayout: "LOGO_LEFT",
    headerShowLogo: true,
    headerShowTagline: true,
    headerShowContact: true,
    headerShowAddress: true,
    headerShowWebsite: true,
    headerRepeat: true,
    headerRule: true,
    footerMode: "BUILT",
    footerHeightMm: 26,
    footerFit: "CONTAIN",
    footerAlign: "CENTER",
    footerShowContact: false,
    footerShowPageNumbers: true,
    footerRepeat: true,
    footerRule: true,
    footerAccreditationText: null,
    footerCertificationText: null,
    footerRegistrationText: null,
    footerDisclaimerText: null,
    footerThankYouText: null,
    title: null,
    showBarcode: true,
    showBodyWatermark: false,
    showReferringDoctor: true,
    showPatientContact: false,
    showUnits: true,
    showReferenceRanges: true,
    showAbnormalFlags: true,
    showMethod: true,
    showSpecimen: true,
    showTimeline: true,
    showSignatures: true,
    signatureHeightMm: 26,
    showDepartmentTotals: true,
    showPaymentHistory: true,
    showAmountInWords: true,
    showBalanceDue: true,
    showReceivedBy: true,
    bodyNote: null,
    disclaimer: null,
    ...over,
  }) as DocumentTemplate;

const chrome = {
  theme: "CURVE",
  palette: resolution.fallback.CURVE,
  header: { logo: null, secondaryLogo: null, image: null },
  footer: {},
  body: {},
  page: {},
} as unknown as DocumentChrome;

const draw = (b: Partial<Branding> = {}, t: Partial<DocumentTemplate> = {}, r = resolution) =>
  applyDraft(chrome, r, branding(b), template(t));

describe("the name falls through three levels", () => {
  it("shows what is typed when the branch asserts nothing", () => {
    expect(draw({ name: "Pramalis Pathology Lab" }).header?.name).toBe("Pramalis Pathology Lab");
  });

  it("falls back to the branch's own name when nothing is typed", () => {
    expect(draw().header?.name).toBe("Main Branch");
  });

  it("lets a branch's legal name beat what is typed", () => {
    // The branch is what the document is accountable under, and this
    // screen cannot edit it. Typing must visibly do nothing, because that
    // is what will print.
    const branch = { ...resolution.branch, legalName: "Pramalis Diagnostics Pvt Ltd" };
    expect(draw({ name: "Typed Over" }, {}, { ...resolution, branch }).header?.name).toBe(
      "Pramalis Diagnostics Pvt Ltd",
    );
  });

  it("treats a cleared name as unset rather than blank", () => {
    expect(draw({ name: "   " }).header?.name).toBe("Main Branch");
  });
});

describe("the contact rows", () => {
  it("are built in print order, skipping what is unset", () => {
    expect(draw({ phone: "+91 1", website: "x.test" }).header?.contact).toEqual([
      "+91 1",
      "x.test",
    ]);
  });

  it("let a branch's own contact beat the laboratory's", () => {
    const branch = { ...resolution.branch, email: "branch@lab.test" };
    expect(
      draw({ email: "typed@lab.test" }, {}, { ...resolution, branch }).header?.contact,
    ).toEqual(["branch@lab.test"]);
  });

  it("drop the website when the template withholds it", () => {
    expect(draw({ website: "x.test" }, { headerShowWebsite: false }).header?.contact).toEqual([]);
  });
});

describe("the footer claims", () => {
  it("come back in badge-slot order", () => {
    // Accreditation, certification, motto, registration — the order the
    // strip draws and the order the editor writes back to.
    const lines = draw(
      {},
      {
        footerAccreditationText: "NABL Accredited Laboratory",
        footerCertificationText: "ISO 15189:2012 Certified",
        footerThankYouText: "Your Health Our Priority",
        footerRegistrationText: "Reg. 12345",
      },
    ).footer?.lines;

    expect(lines).toEqual([
      "NABL Accredited Laboratory",
      "ISO 15189:2012 Certified",
      "Your Health Our Priority",
      "Reg. 12345",
    ]);
  });

  it("claim nothing until something is typed", () => {
    expect(draw().footer?.lines).toEqual([]);
  });
});

describe("the rest of the draft", () => {
  it("takes the palette from the theme when no colour is chosen", () => {
    expect(draw().palette.accent).toBe("#17b3a3");
    expect(draw({}, { theme: "CLASSIC" }).palette.accent).toBe("#16181d");
  });

  it("takes a chosen colour whichever theme is on", () => {
    expect(draw({ accentColor: "#8b1e3f" }, { theme: "CLASSIC" }).palette.accent).toBe("#8b1e3f");
  });

  it("drops a band the template switched off", () => {
    expect(draw({}, { headerMode: "NONE" }).header).toBeNull();
    expect(draw({}, { footerMode: "NONE" }).footer).toBeNull();
  });

  it("prints the address once on the plain head", () => {
    const given = { address: "1 Road", phone: "+91 1" };
    expect(draw(given, { theme: "CLASSIC" }).header?.contact).toEqual(["+91 1"]);
    expect(draw(given, { theme: "CLASSIC" }).header?.address).toBe("1 Road");
    expect(draw(given).header?.contact).toEqual(["+91 1", "1 Road"]);
  });

  it("says what each contact row is", () => {
    expect(draw({ address: "1 Road", website: "x.test" }).header?.contactKinds).toEqual([
      "PLACE",
      "WEB",
    ]);
  });

  it("draws what the saved template was hiding", () => {
    const hidden = {
      ...resolution,
      fontStacks: { GEORGIA: "Georgia, serif" } as DraftResolution["fontStacks"],
      artwork: {
        logo: "data:logo",
        secondaryLogo: null,
        letterhead: null,
        header: "data:header",
        footer: null,
        page: null,
      },
    };
    const saved = { ...chrome, header: null } as DocumentChrome;
    const shown = applyDraft(saved, hidden, branding({ fontFamily: "GEORGIA" }), template());

    expect(shown.header?.logo).toBe("data:logo");
    expect(shown.header?.image).toBeNull();
    expect(shown.fontStack).toBe("Georgia, serif");
    expect(
      applyDraft(saved, hidden, branding(), template({ headerMode: "UPLOAD" })).header?.image,
    ).toBe("data:header");
  });

  it("keeps the images the server inlined", () => {
    // An edit cannot change bytes; a replaced image arrives through its
    // own upload response.
    const withLogo = { ...chrome, header: { ...chrome.header, logo: "data:image/png;base64,AA" } };
    expect(
      applyDraft(withLogo as DocumentChrome, resolution, branding(), template()).header?.logo,
    ).toBe("data:image/png;base64,AA");
  });
});
