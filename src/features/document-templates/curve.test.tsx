// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { ChromeFoot, ChromeHead } from "./chrome-bands";
import type { ChromeEdit } from "./editable";
import type { DocumentChrome } from "./types";

/**
 * The designed theme, and editing it in place
 * (docs/UI_IMPLEMENTATION_PLAN.md §AE).
 *
 * ## What is pinned here
 *
 * 1. **Nothing is claimed on a laboratory's behalf.** A document with no
 *    configured claims draws no badges at all. While *editing* the three
 *    slots appear so somebody can see where they go — and that difference
 *    is the point: the placeholders live behind the editing controller,
 *    never in the model, so they can never reach a printed page.
 * 2. **Editing is opt-in.** Without a controller the bands render with no
 *    caret, no ring and no handlers — which is what lets the same
 *    components draw live reports on three other screens.
 * 3. **The model receives text, never markup.** A paste is flattened
 *    before it is read, because whatever lands here is handed to a PDF
 *    renderer.
 * 4. **Uploaded artwork still beats the theme**, because a laboratory that
 *    supplied its own head has already decided what its paper says.
 */

const chrome: DocumentChrome = {
  documentType: "REPORT",
  templateId: "11111111-1111-4111-8111-111111111111",
  theme: "CURVE",
  pageImage: null,
  page: { size: "A4", marginTopMm: 12, marginRightMm: 12, marginBottomMm: 12, marginLeftMm: 12 },
  palette: { primary: "#0f3c4c", secondary: "#4a4f5a", text: "#16181d", accent: "#17b3a3" },
  fontStack: '"Helvetica Neue", Helvetica, Arial, sans-serif',
  header: {
    mode: "BUILT",
    theme: "CURVE",
    heightMm: 38,
    align: "CENTER",
    repeat: true,
    rule: true,
    fit: "CONTAIN",
    layout: "LOGO_LEFT",
    image: null,
    logo: null,
    secondaryLogo: null,
    name: "Pramalis Pathology Lab",
    tagline: "Accurate Results. Better Care.",
    contact: ["+91 12345 67890", "info@pramalis.com", "123 Health Care Avenue", "www.pramalis.com"],
    address: null,
    registrationNumber: null,
  },
  footer: {
    mode: "BUILT",
    theme: "CURVE",
    heightMm: 20,
    align: "CENTER",
    repeat: true,
    rule: true,
    fit: "CONTAIN",
    image: null,
    contact: [],
    showPageNumbers: false,
    lines: [],
    disclaimer: null,
  },
  body: {
    showBarcode: true,
    showWatermark: false,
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
    note: null,
    disclaimer: null,
  },
  title: null,
};

const controller = (): ChromeEdit => ({
  selected: null,
  select: vi.fn(),
  setText: vi.fn(),
});

afterEach(cleanup);

describe("the designed header", () => {
  it("draws the laboratory's identity and every configured contact row", () => {
    render(<ChromeHead chrome={chrome} />);

    expect(screen.getByText("Pramalis Pathology Lab")).toBeTruthy();
    expect(screen.getByText("Accurate Results. Better Care.")).toBeTruthy();
    expect(screen.getByText("www.pramalis.com")).toBeTruthy();
  });

  it("renders nothing editable without a controller", () => {
    const { container } = render(<ChromeHead chrome={chrome} />);

    expect(container.querySelectorAll("[contenteditable]")).toHaveLength(0);
    expect(container.querySelectorAll(".doc-selectable")).toHaveLength(0);
  });

  it("lets uploaded artwork beat the theme", () => {
    const { container } = render(
      <ChromeHead
        chrome={{
          ...chrome,
          header: { ...chrome.header!, image: "data:image/png;base64,AAAA" },
        }}
      />,
    );

    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(screen.queryByText("Pramalis Pathology Lab")).toBeNull();
  });
});

describe("editing in place", () => {
  it("commits the typed text on blur, not on every keystroke", () => {
    const edit = controller();
    render(<ChromeHead chrome={chrome} edit={edit} />);

    const name = screen.getByText("Pramalis Pathology Lab");
    fireEvent.focus(name);
    expect(edit.select).toHaveBeenCalledWith("branding.name");

    name.textContent = "Sunrise Diagnostics";
    fireEvent.blur(name);
    expect(edit.setText).toHaveBeenCalledWith("branding.name", "Sunrise Diagnostics");
  });

  it("hands the model a string even when a heading is pasted in", () => {
    const edit = controller();
    render(<ChromeHead chrome={chrome} edit={edit} />);

    const name = screen.getByText("Pramalis Pathology Lab");
    const paste = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(paste, "clipboardData", {
      value: { getData: () => "Sunrise\n\nDiagnostics" },
    });

    // The default is prevented, so the browser never inserts the markup it
    // would otherwise build from the clipboard.
    name.dispatchEvent(paste);
    expect(paste.defaultPrevented).toBe(true);
  });

  it("refuses Enter rather than inserting a block into a fixed band", () => {
    const edit = controller();
    render(<ChromeHead chrome={chrome} edit={edit} />);

    const name = screen.getByText("Pramalis Pathology Lab");
    const blur = vi.spyOn(name, "blur");

    // The band is a fixed number of millimetres. A browser's default here
    // is to insert a block element, which would push the contact column
    // out of the band it was sized for — so Enter commits instead.
    const prevented = !fireEvent.keyDown(name, { key: "Enter" });

    expect(prevented).toBe(true);
    expect(blur).toHaveBeenCalled();
  });
});

describe("the accreditation strip", () => {
  it("draws nothing on a document where nothing was claimed", () => {
    const { container } = render(<ChromeFoot chrome={chrome} />);
    expect(container.querySelectorAll("li")).toHaveLength(0);
    expect(screen.queryByText(/NABL/)).toBeNull();
  });

  it("offers three empty slots while editing, and prints none of them", () => {
    const edit = controller();
    render(<ChromeFoot chrome={chrome} edit={edit} />);

    // Visible as somewhere to type — and behind the controller, so a
    // document rendered without one still claims nothing.
    const slots = screen.getAllByText("", { selector: "[data-doc-placeholder]" });
    expect(slots.length).toBeGreaterThanOrEqual(3);
  });

  it("writes a typed claim back to its own slot", () => {
    const edit = controller();
    render(<ChromeFoot chrome={chrome} edit={edit} />);

    const slots = screen.getAllByText("", { selector: "[data-doc-field^='footer.badge.']" });
    const second = slots[1];
    if (second === undefined) throw new Error("expected a second badge slot");

    second.textContent = "ISO 15189:2012 Certified";
    fireEvent.blur(second);

    expect(edit.setText).toHaveBeenCalledWith("footer.badge.1", "ISO 15189:2012 Certified");
  });

  it("draws only the claims the laboratory wrote", () => {
    render(
      <ChromeFoot
        chrome={{
          ...chrome,
          footer: { ...chrome.footer!, lines: ["NABL Accredited Laboratory"] },
        }}
      />,
    );

    expect(screen.getByText("NABL Accredited Laboratory")).toBeTruthy();
    expect(screen.queryByText(/ISO/)).toBeNull();
  });
});
