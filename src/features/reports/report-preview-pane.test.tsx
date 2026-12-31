// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

/**
 * The whole client is replaced rather than spread over the real one, for
 * the reason `delivery-panel.test.tsx` gives: importing it for real pulls
 * in `config/env`, which refuses to load without `NEXT_PUBLIC_API_URL`.
 * Nothing here is fetched anyway — the live document is drawn from the
 * model the page already holds.
 */
vi.mock("@/lib/api-client", () => ({
  ApiError: class extends Error {},
  apiBlob: () => Promise.reject(new Error("not fetched in this suite")),
}));

import { ReportPreviewPane } from "./report-preview-pane";
import type { ReportDocument } from "./document-model";
import type { Report, ReportVersion } from "./types";
import type { DocumentChrome } from "@/features/document-templates/types";

/**
 * One property of this pane that regresses silently: **the live document is
 * drawn in the laboratory's own template.**
 *
 * The pane rendered `ReportSheet` with no `chrome` until 2026-12-24, so the
 * report screen showed the unbranded fallback letterhead while the PDF and
 * this screen's own hidden print copy showed the configured template. Both
 * renderings look like a report, which is why nobody saw it: the only
 * visible difference is *whose* letterhead is on the page.
 *
 * So the fixture gives the chrome a different laboratory name from the
 * branch. Drop the prop again and the branch name appears instead, and this
 * fails.
 */

const CHROME_NAME = "Pramalis Pathology Lab";
const BRANCH_NAME = "Sunrise Diagnostics";

const chrome: DocumentChrome = {
  documentType: "REPORT",
  templateId: "11111111-1111-4111-8111-111111111111",
  theme: "CLASSIC",
  pageImage: null,
  page: { size: "A4", marginTopMm: 12, marginRightMm: 12, marginBottomMm: 12, marginLeftMm: 12 },
  palette: { primary: "#16181d", secondary: "#4a4f5a", text: "#16181d", accent: "#17b3a3" },
  fontStack: "Helvetica, Arial, sans-serif",
  header: {
    mode: "BUILT",
    theme: "CLASSIC",
    heightMm: 30,
    align: "CENTER",
    repeat: true,
    rule: true,
    fit: "CONTAIN",
    layout: "LOGO_LEFT",
    image: null,
    logo: null,
    secondaryLogo: null,
    name: CHROME_NAME,
    tagline: null,
    contact: [],
    address: null,
    registrationNumber: null,
  },
  footer: {
    mode: "BUILT",
    theme: "CLASSIC",
    heightMm: 18,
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
    showBarcode: false,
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
    showPaymentHistory: false,
    showAmountInWords: false,
    showBalanceDue: false,
    showReceivedBy: false,
    note: null,
    disclaimer: null,
  },
  title: null,
};

const document: ReportDocument = {
  branch: {
    name: BRANCH_NAME,
    address: null,
    phone: null,
    email: null,
    accreditationNumber: null,
    letterhead: null,
    footer: null,
  },
  patient: {
    name: "Diya Sharma",
    code: "P-2026-000004",
    gender: "FEMALE",
    age: "24 y",
    ageIsEstimated: false,
  },
  order: {
    number: "ORD-2026-000008",
    placedAt: "2026-12-20T05:30:00.000Z",
    priority: "ROUTINE",
    referringDoctor: null,
  },
  report: null,
  timeline: {
    registeredAt: "2026-12-20T05:30:00.000Z",
    collectedAt: null,
    receivedAt: null,
    reportedAt: null,
  },
  awaiting: [],
  sections: [],
  signatories: [],
  generatedAt: "2026-12-21T04:00:00.000Z",
  watermark: null,
  chrome,
};

const report: Report = {
  id: "22222222-2222-4222-8222-222222222222",
  reportNumber: "REP-2026-000001",
  branchId: "33333333-3333-4333-8333-333333333333",
  patientId: "44444444-4444-4444-8444-444444444444",
  orderId: "55555555-5555-4555-8555-555555555555",
  status: "GENERATED",
  currentVersionId: null,
  currentVersionNumber: null,
  releasedAt: null,
  createdAt: "2026-12-21T04:00:00.000Z",
  updatedAt: "2026-12-21T04:00:00.000Z",
};

const NO_PDF = { path: null, bytes: null, url: null, failure: null };
const version: ReportVersion = {
  id: "v1",
  reportId: report.id,
  versionNumber: 1,
  generatedAt: "2026-12-21T04:00:00.000Z",
  releasedAt: "2026-12-21T05:00:00.000Z",
  createdBy: null,
  releaseReason: null,
};

afterEach(cleanup);

describe("the report preview pane", () => {
  it("draws the live document in the template the laboratory prints in", () => {
    render(
      <ReportPreviewPane
        report={report}
        selected={null}
        pdf={NO_PDF}
        onSelect={() => undefined}
        document={document}
        documentError={null}
      />,
    );

    // The chrome's head, not the branch fallback. Both are plausible
    // letterheads; only the name says which renderer drew the page.
    expect(screen.getByText(CHROME_NAME)).toBeTruthy();
    expect(screen.queryByText(BRANCH_NAME)).toBeNull();
  });

  it("leaves the browser's own bar away, and leads back from an earlier version", () => {
    const onSelect = vi.fn();
    const pdf = { ...NO_PDF, url: "blob:one" };
    const pane = (currentVersionId: string) => (
      <ReportPreviewPane
        report={{ ...report, status: "RELEASED", currentVersionId }}
        selected={version}
        pdf={pdf}
        onSelect={onSelect}
        document={null}
        documentError={null}
      />
    );
    const { rerender } = render(pane("v1"));
    expect(screen.getByTitle("REP-2026-000001, version 1").getAttribute("src")).toContain(
      "blob:one#toolbar=0",
    );
    expect(screen.queryByRole("button", { name: "Show current report" })).toBeNull();

    rerender(pane("v2"));
    expect(screen.getByText(/an earlier one/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Show current report" }));
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it("offers the preview where the PDF cannot be made", () => {
    const onSelect = vi.fn();
    render(
      <ReportPreviewPane
        report={report}
        selected={version}
        pdf={{ ...NO_PDF, failure: { tone: "warning", title: "No PDF", message: "No Chromium." } }}
        onSelect={onSelect}
        document={null}
        documentError={null}
      />,
    );
    expect(screen.getByText("No Chromium.")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Show a preview" }));
    expect(onSelect).toHaveBeenCalledWith("live");
  });
});
