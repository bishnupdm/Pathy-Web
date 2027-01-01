// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { applyDraft } from "@/features/document-templates/apply-draft";
import type { DraftResolution } from "@/features/document-templates/apply-draft";
import { ConfigPanel } from "@/features/document-templates/config-panel";
import { TEXT_BLOCK_MAX_PX, TEXT_SIZE_PX } from "@/features/document-templates/types";
import type {
  Branding,
  DocumentChrome,
  DocumentTemplate,
  DocumentType,
} from "@/features/document-templates/types";
import type { ReportDocument } from "./document-model";
import { ReportSheet } from "./report-sheet";

/**
 * How large a report's text is, and that the screen and the PDF agree
 * (docs/UI_IMPLEMENTATION_PLAN.md §BQ).
 *
 * The two are drawn from two stylesheets. A size changed in one of them would
 * look right on its own and print differently, so the pairs are compared here.
 */
vi.mock("@/lib/api-client", () => ({
  apiData: vi.fn(),
  apiBlob: vi.fn(() => new Promise(() => undefined)),
  ApiError: class extends Error {},
}));
vi.mock("@/features/document-templates/signatories-section", () => ({
  SignatoriesSection: () => null,
}));

const server = readFileSync("../labman-server/src/reports/report-html.service.ts", "utf8").replace(
  /\$\{text\(([\d.]+)\)\}/g,
  "calc($1pt * var(--report-text, 1))",
);
const types = readFileSync("../labman-server/src/documents/document-types.ts", "utf8");
const browser = readFileSync("src/app/globals.css", "utf8");

afterEach(cleanup);

/** One property of the first rule with exactly this selector. */
function valueOf(css: string, selector: string, property: string): string {
  const at = css.search(new RegExp(`^ *${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "m"));
  if (at === -1) expect.fail(`no rule for ${selector}`);
  const body = css.slice(css.indexOf("{", at), css.indexOf("}", at));
  return new RegExp(`[{; \\n]${property}: ([^;]+);`).exec(body)?.[1] ?? `no ${property}`;
}

describe("the text size, on the screen and in the PDF", () => {
  it.each([
    ["body {", ".report-sheet {"],
    [".parties {\n", ".report-identity {"],
    [".parties dt {", ".report-facts dt {"],
    [".parties .stamps dl {", ".report-stamps .report-facts {"],
    [".department {", ".report-department {"],
    [".test-head h3 {", ".report-test-head h3 {"],
    [".unverified {", ".report-awaiting,"],
    [".method, .specimen {", ".report-aside {"],
    ["table.values th {", ".report-values th {"],
    [".flag {", ".report-flag {"],
    [".isolate h4 {", ".report-isolate h4 {"],
    [".prose h4 {", ".report-prose h4 {"],
    [".attribution {", ".report-attribution {"],
    [".interim {", ".report-interim {"],
    [".end {", ".report-end {"],
    [".signature p {", ".report-signature p {"],
    [".signature .name {", ".report-signatory-name {"],
  ])("%s is as large as %s", (pdf, screenRule) => {
    const size = valueOf(server, pdf, "font-size");
    expect(size).toContain("var(--report-text, 1)");
    expect(valueOf(browser, screenRule, "font-size")).toBe(size);
  });

  it("keeps the rows level, the barcode two of them tall, and the head and foot as they are", () => {
    // One writes its `calc` inside another, which comes to the same.
    const height = (css: string, rule: string) =>
      valueOf(css, rule, "height").replace(/^calc\(calc\((.*?1\))\)/, "calc($1");
    expect(height(browser, ".report-barcode {")).toBe(height(server, ".barcode {"));
    expect(valueOf(browser, ".report-facts dt {", "margin")).toBe(
      valueOf(server, ".parties dt {", "margin"),
    );
    expect(valueOf(browser, ".report-sheet .doc-band {", "font-size")).toBe(
      valueOf(server, ".doc-band {", "font-size"),
    );
  });

  it.each(Object.entries({ TEXT_SIZE_PX, TEXT_BLOCK_MAX_PX }))(
    "has the server's %s",
    (name, ours) => {
      const theirs = new RegExp(`${name} = \\{([^}]*)\\}`).exec(types)?.[1] ?? "";
      const numbers = [...theirs.matchAll(/(\w+): ([\d.]+)/g)].map((m) => [m[1], Number(m[2])]);
      expect(Object.fromEntries(numbers)).toEqual(ours);
    },
  );
});

/** What a new laboratory starts with, and nothing written on it yet. */
const template = (over: Partial<DocumentTemplate> = {}) =>
  ({
    name: "Pathology report",
    documentType: "REPORT",
    theme: "CLASSIC",
    pageSize: "A4",
    marginTopMm: 12,
    marginRightMm: 12,
    marginBottomMm: 12,
    marginLeftMm: 12,
    headerMode: "NONE",
    designHeaderMode: "NONE",
    footerMode: "NONE",
    footerAccreditationText: null,
    footerCertificationText: null,
    footerRegistrationText: null,
    footerThankYouText: null,
    footerDisclaimerText: null,
    title: null,
    textSizePx: 12.7,
    bodyNote: null,
    disclaimer: null,
    ...over,
  }) as DocumentTemplate;

const branding = {
  name: "Lab",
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
} as Branding;
const inks = { primary: "#111111", secondary: "#222222", text: "#333333", accent: "#444444" };
const resolution = {
  branch: {
    legalName: null,
    phone: null,
    email: null,
    address: null,
    accreditationNumber: null,
    footerText: null,
  },
  fallback: { CLASSIC: inks, CURVE: inks, BOLD: inks, ELEGANT: inks },
} as unknown as DraftResolution;

const report = {
  branch: { name: "Lab", address: null, phone: null, email: null, letterhead: null, footer: null },
  patient: { name: "Ananya Sample", code: "P1", gender: "FEMALE", age: "34 y" },
  order: { number: "2600001", priority: "ROUTINE", referringDoctor: null },
  report: null,
  timeline: { registeredAt: null, collectedAt: null, receivedAt: null, reportedAt: null },
  awaiting: [],
  sections: [],
  signatories: [],
  watermark: null,
} as unknown as ReportDocument;

const stored = { header: null, footer: null, pageImage: null, body: {} };

/** The size of the results, and of the patient's block. */
function drawn(chrome: DocumentChrome) {
  const { container } = render(<ReportSheet document={report} chrome={chrome} />);
  return [".report-sheet", ".report-identity"].map((part) => {
    const scale = (container.querySelector(part) as HTMLElement).style.getPropertyValue(
      "--report-text",
    );
    return Number((Number(scale) * TEXT_SIZE_PX.usual).toFixed(1));
  });
}

describe("a report in a chosen size", () => {
  const drawnAs = (over: Partial<DocumentTemplate>) =>
    drawn(applyDraft(stored as DocumentChrome, resolution, branding, template(over)));

  it("shows a change before it is saved", () => {
    expect(drawnAs({ textSizePx: 14 })).toEqual([14, 14]);
  });

  it("stops the patient's block where its columns would meet", () => {
    expect(drawnAs({ textSizePx: 18 })).toEqual([18, 16]);
    expect(drawnAs({ textSizePx: 18, pageSize: "A5" })).toEqual([18, 12.7]);
    expect(drawnAs({ textSizePx: 11, pageSize: "A5" })).toEqual([11, 11]);
  });

  it("is what it always was for a template from before there was a choice", () => {
    const before = applyDraft(stored as DocumentChrome, resolution, branding, template());
    const chrome = { ...before, body: { ...before.body, textSizePx: undefined } };
    expect(drawn(chrome)).toEqual([12.7, 12.7]);
  });
});

describe("choosing it", () => {
  const panel = (documentType: DocumentType) => {
    const onTemplate = vi.fn();
    render(
      <ConfigPanel
        documentType={documentType}
        template={template()}
        branding={branding}
        editable
        scopeQuery=""
        signatoryBranchId={null}
        fallback={null}
        onTemplate={onTemplate}
        onBranding={vi.fn()}
        prepareImage={vi.fn()}
        onImageChanged={vi.fn()}
      />,
    );
    return onTemplate;
  };

  it("takes a number of pixels, and nothing outside the limits", () => {
    const onTemplate = panel("REPORT");
    const box = screen.getByLabelText<HTMLInputElement>("Text size");
    expect(box.value).toBe("12.7");

    // On the way to 14 it is a 1, which is not a size.
    fireEvent.change(box, { target: { value: "1" } });
    expect(onTemplate).not.toHaveBeenCalled();
    fireEvent.change(box, { target: { value: "14" } });
    expect(onTemplate).toHaveBeenLastCalledWith({ textSizePx: 14 });

    fireEvent.change(box, { target: { value: "40" } });
    fireEvent.blur(box);
    expect(onTemplate).toHaveBeenLastCalledWith({ textSizePx: TEXT_SIZE_PX.max });
  });

  it("goes to the next whole size with the buttons", () => {
    const onTemplate = panel("REPORT");
    fireEvent.click(screen.getByLabelText("Text size: larger"));
    expect(onTemplate).toHaveBeenLastCalledWith({ textSizePx: 13 });
    fireEvent.click(screen.getByLabelText("Text size: smaller"));
    expect(onTemplate).toHaveBeenLastCalledWith({ textSizePx: 12 });
  });

  it("keeps to a tenth, which is what the server takes", () => {
    const onTemplate = panel("REPORT");
    fireEvent.change(screen.getByLabelText("Text size"), { target: { value: "13.46" } });
    expect(onTemplate).toHaveBeenLastCalledWith({ textSizePx: 13.5 });
  });

  it.each(["INVOICE", "RECEIPT"] as const)("is not offered for the %s", (documentType) => {
    panel(documentType);
    expect(screen.queryByLabelText("Text size")).toBeNull();
  });
});
