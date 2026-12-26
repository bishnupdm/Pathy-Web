// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { applyDraft } from "./apply-draft";
import { LetterheadControls, SetupChoice } from "./letterhead-controls";
import type { DraftResolution } from "./apply-draft";
import type { Branding, DocumentChrome, DocumentTemplate } from "./types";

/** The choice between a laboratory's own letterhead and a design made here. */

vi.mock("@/lib/api-client", () => ({ apiRequest: vi.fn(), ApiError: class extends Error {} }));

afterEach(cleanup);

const template = (over: Partial<DocumentTemplate>) =>
  ({
    documentType: "REPORT",
    pageSize: "A4",
    theme: "CURVE",
    headerMode: "BUILT",
    designHeaderMode: "BUILT",
    headerFileId: null,
    pageImageFileId: null,
    footerMode: "BUILT",
    footerFileId: null,
    headerHeightMm: 38,
    footerHeightMm: 26,
    marginTopMm: 12,
    marginBottomMm: 12,
    letterheadTopMm: 60,
    letterheadBottomMm: 30,
    footerShowPageNumbers: true,
    footerAccreditationText: null,
    footerCertificationText: null,
    footerRegistrationText: null,
    footerDisclaimerText: null,
    footerThankYouText: null,
    title: null,
    bodyNote: null,
    disclaimer: null,
    ...over,
  }) as DocumentTemplate;

function choose(from: DocumentTemplate, label: RegExp) {
  const onTemplate = vi.fn<(changes: Partial<DocumentTemplate>) => void>();
  render(<SetupChoice template={from} editable onTemplate={onTemplate} />);
  fireEvent.click(screen.getByRole("radio", { name: label }));
  return onTemplate;
}

describe("choosing how a document is set up", () => {
  it("remembers the header it covers", () => {
    const onTemplate = choose(template({ headerMode: "NONE" }), /my own letterhead/);
    expect(onTemplate).toHaveBeenCalledWith({
      headerMode: "FULL_PAGE",
      designHeaderMode: "NONE",
    });
  });

  it("goes back to that header", () => {
    const covered = template({
      headerMode: "FULL_PAGE",
      designHeaderMode: "UPLOAD",
      headerFileId: "h",
    });
    expect(choose(covered, /design it here/i)).toHaveBeenCalledWith({ headerMode: "UPLOAD" });
  });

  it("never leaves a missing image behind where it cannot be seen", () => {
    const covered = template({ headerMode: "FULL_PAGE", designHeaderMode: "UPLOAD" });
    expect(choose(covered, /design it here/i)).toHaveBeenCalledWith({ headerMode: "BUILT" });

    cleanup();
    const onTemplate = choose(template({ footerMode: "UPLOAD" }), /my own letterhead/);
    expect(onTemplate.mock.calls[0]?.[0]).toMatchObject({ footerMode: "BUILT" });
  });
});

describe("the letterhead's own space", () => {
  it("does not touch the design's heights", () => {
    const onTemplate = vi.fn();
    render(
      <LetterheadControls
        documentType="REPORT"
        template={template({ headerMode: "FULL_PAGE" })}
        editable
        scopeQuery=""
        onTemplate={onTemplate}
        prepareImage={() => Promise.resolve()}
        onImageChanged={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText(/space at the top/i), { target: { value: "95" } });
    expect(onTemplate).toHaveBeenCalledWith({ letterheadTopMm: 95 });
  });

  it("runs from the paper's edge, as the server resolves it", () => {
    const ink = { primary: "#000000", secondary: "#000000", text: "#000000", accent: "#000000" };
    const draft = (over: Partial<DocumentTemplate>) =>
      applyDraft(
        { pageImage: null, header: null, footer: null, body: {} } as unknown as DocumentChrome,
        {
          branch: {
            legalName: null,
            name: "Main",
            phone: null,
            email: null,
            address: null,
            accreditationNumber: null,
            footerText: null,
          },
          fallback: { CURVE: ink, CLASSIC: ink },
        } as DraftResolution,
        {
          name: "City Lab",
          tagline: null,
          phone: null,
          email: null,
          address: null,
          website: null,
          registrationNumber: null,
          primaryColor: null,
          secondaryColor: null,
          accentColor: null,
          textColor: null,
          fontFamily: "ARIAL",
        } as Branding,
        template(over),
      );

    const letterhead = draft({ headerMode: "FULL_PAGE", footerMode: "NONE" });
    expect(letterhead.page).toMatchObject({ marginTopMm: 0, marginBottomMm: 0 });
    expect(letterhead.header?.heightMm).toBe(60);
    expect(letterhead.footer?.heightMm).toBe(30);

    const design = draft({});
    expect(design.page).toMatchObject({ marginTopMm: 12, marginBottomMm: 12 });
    expect(design.header?.heightMm).toBe(38);
  });
});
