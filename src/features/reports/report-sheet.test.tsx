// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

import { ReportSheet } from "./report-sheet";
import type { ReportDocument, ReportDocumentSection } from "./document-model";

/**
 * The properties of the drawn report that would regress silently.
 *
 * This component paints a document the laboratory hands to a patient, and
 * three of its rules are invisible in a screenshot: a department band is
 * printed once and in the same order the PDF prints it, a line nobody has
 * reported must read as *awaiting* rather than as a finding of nothing, and
 * an abnormal value must be labelled in words rather than by weight alone —
 * the paper gets photocopied in black and white.
 */

const SECTION = {
  testCode: "X",
  method: null,
  specimen: null,
  pending: false,
  verified: true,
  verifiedBy: null,
  verifiedAt: null,
} as const;

function documentWith(sections: readonly ReportDocumentSection[]): ReportDocument {
  return {
    branch: {
      name: "Sunrise Diagnostics",
      address: "12 Station Road",
      phone: "9122233344",
      email: "lab@example.test",
      accreditationNumber: "NABL MC-1234",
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
      collectedAt: "2026-12-20T06:10:00.000Z",
      receivedAt: null,
      reportedAt: null,
    },
    awaiting: [],
    sections,
    signatories: [],
    generatedAt: "2026-12-21T04:00:00.000Z",
    watermark: "PREVIEW",
  };
}

const haemoglobin: ReportDocumentSection = {
  ...SECTION,
  kind: "QUANTITATIVE",
  testName: "Complete Blood Count",
  testCode: "CBC",
  departmentName: "Hematology",
  rows: [
    {
      parameter: "Haemoglobin",
      value: "10.2000",
      unit: "g/dL",
      referenceRange: "12 – 15",
      flag: "LOW",
    },
  ],
};

const urea: ReportDocumentSection = {
  ...SECTION,
  kind: "QUANTITATIVE",
  testName: "Blood Urea",
  testCode: "UREA",
  departmentName: "Biochemistry",
  rows: [
    { parameter: "Urea", value: "22.0000", unit: "mg/dL", referenceRange: "15 – 40", flag: null },
  ],
};

afterEach(cleanup);

describe("the report sheet", () => {
  it("bands the tests by department, in the order the PDF prints them", () => {
    render(<ReportSheet document={documentWith([haemoglobin, urea])} />);

    const bands = screen.getAllByRole("heading", { level: 2 }).map((node) => node.textContent);

    // Sorted by department then test name — the same order
    // `ReportHtmlService` groups in, so printing what is on the screen
    // gives the same document.
    expect(bands).toEqual(["Biochemistry", "Hematology"]);
  });

  it("prints one band per department however many tests sit under it", () => {
    const second: ReportDocumentSection = {
      ...haemoglobin,
      testName: "Platelet Count",
      testCode: "PLT",
      rows: [],
    };

    render(<ReportSheet document={documentWith([haemoglobin, second])} />);

    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(2);
  });

  it("says a value is low in words, not by weight alone", () => {
    render(<ReportSheet document={documentWith([haemoglobin])} />);

    // Trailing zeros dropped as string work, and the flag spelled out: the
    // document is read on a monitor, on paper and in a photocopy.
    expect(screen.getByText("10.2")).toBeTruthy();
    expect(screen.getByText("Low")).toBeTruthy();
  });

  it("prints a pending line as the form the result will fill in", () => {
    const pending: ReportDocumentSection = {
      ...haemoglobin,
      pending: true,
      verified: false,
      rows: [
        {
          parameter: "Haemoglobin",
          value: "",
          unit: "g/dL",
          referenceRange: "12 – 15",
          flag: null,
        },
      ],
    };

    render(<ReportSheet document={documentWith([pending])} />);

    // "Awaiting result", never "not yet verified": nothing has been said,
    // so there is nothing to verify, and the stronger word would read as a
    // value being withheld.
    expect(screen.getByText("Awaiting result")).toBeTruthy();
    expect(screen.queryByText("Not yet verified")).toBeNull();

    // The unit and the range are still there — that is what makes it a
    // form rather than an empty table.
    const row = screen.getByText("Haemoglobin").closest("tr");
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText("g/dL")).toBeTruthy();
    expect(within(row as HTMLElement).getByText("12 – 15")).toBeTruthy();
  });

  it("carries the order number as a barcode and as readable digits", () => {
    render(<ReportSheet document={documentWith([urea])} />);

    // Both, always: a code with no number beside it is unusable the moment
    // a scanner is out of reach. Once each: the Order row is the number.
    expect(screen.getByRole("img", { name: "Order number ORD-2026-000008" })).toBeTruthy();
    expect(screen.getAllByText("ORD-2026-000008")).toHaveLength(1);
  });

  it("prints its times in India time, as the PDF does", () => {
    const document = documentWith([urea]);
    const timeline = { ...document.timeline, registeredAt: "2026-12-19T20:00:00.000Z" };
    render(<ReportSheet document={{ ...document, timeline }} />);
    // 01:30 the next morning: the hour and the date both move.
    expect(screen.getByText("20/12/2026 01:30")).toBeTruthy();
  });

  it("shows an em dash for a stamp that has not happened", () => {
    render(<ReportSheet document={documentWith([urea])} />);

    const received = screen.getByText("Received").parentElement;
    expect(received).not.toBeNull();
    expect(within(received as HTMLElement).getByText("—")).toBeTruthy();
  });

  it("names the tests still awaited, and says nothing on a complete report", () => {
    const { rerender } = render(<ReportSheet document={documentWith([urea])} />);
    expect(screen.queryByText(/Interim report/)).toBeNull();

    rerender(
      <ReportSheet document={{ ...documentWith([urea]), awaiting: ["Lipid Profile", "TSH"] }} />,
    );
    const notice = document.querySelector(".report-interim");
    expect(notice?.textContent).toContain("Interim report");
    expect(notice?.textContent).toContain("Lipid Profile, TSH");
  });

  it("prints a version on a corrected report only", () => {
    const numbered = (version: number) => ({
      ...documentWith([urea]),
      report: { number: "R2600456", version, releasedAt: null },
    });
    const { rerender } = render(<ReportSheet document={numbered(1)} />);
    expect(screen.getByText("R2600456")).toBeTruthy();
    expect(screen.queryByText("Version")).toBeNull();

    rerender(<ReportSheet document={numbered(2)} />);
    expect(screen.getByText("Version")).toBeTruthy();
  });

  it("says so plainly when nothing has been reported at all", () => {
    render(<ReportSheet document={documentWith([])} />);

    expect(screen.getByText(/No results have been reported/)).toBeTruthy();
    // No end marker either: there is no report to be at the end of.
    expect(screen.queryByText("~ End of report ~")).toBeNull();
  });
});
