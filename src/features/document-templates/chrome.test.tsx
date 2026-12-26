// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { BillPreview } from "@/features/billing/bill-preview";
import type { BillDocument } from "@/features/billing/bill-document";
import { ReceiptPreview } from "@/features/billing/receipt-preview";
import type { ReceiptDocument } from "@/features/billing/receipt-document";
import { ChromeFoot, ChromeFrame, ChromeHead, chromeStyle } from "./chrome-bands";
import type { DocumentChrome } from "./types";

/**
 * The template chrome, and the receipt that is drawn inside it
 * (docs/UI_IMPLEMENTATION_PLAN.md §AD.5, §AD.6).
 *
 * ## What is pinned here
 *
 * 1. **Nothing is inferred into the footer.** A laboratory that has
 *    configured no claims gets a footer with none. A default accreditation
 *    line would be a regulatory statement made on its behalf, and a test
 *    that allowed one would let it ship.
 * 2. **An uploaded band is the whole band.** A laboratory that supplied
 *    artwork has decided what its paper says there, so the typeset identity
 *    must not print underneath it.
 * 3. **The band heights become the page's padding.** A header that reserves
 *    30mm on paper and renders 24mm on screen is a preview that lies, and
 *    this is the arithmetic the server performs independently in
 *    `pageMargins`.
 * 4. **A receipt is not a bill.** It states one payment and the balance as
 *    it stood *after* that payment — never the invoice's current balance.
 */

const chrome: DocumentChrome = {
  documentType: "REPORT",
  templateId: "11111111-1111-4111-8111-111111111111",
  // The fixture stays on CLASSIC: these cases are about the chrome
  // contract every theme shares — band heights becoming page padding,
  // uploaded artwork owning its band, and nothing being inferred into a
  // footer. `curve.test.tsx` is where the designed theme is pinned.
  theme: "CLASSIC",
  pageImage: null,
  page: {
    size: "A4",
    marginTopMm: 12,
    marginRightMm: 12,
    marginBottomMm: 12,
    marginLeftMm: 12,
  },
  palette: { primary: "#16181d", secondary: "#4a4f5a", text: "#16181d", accent: "#17b3a3" },
  fontStack: '"Helvetica Neue", Helvetica, Arial, sans-serif',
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
    name: "Pramalis Pathology Lab",
    tagline: "Accurate results. Better care.",
    contact: ["+91 12345 67890", "info@pramalis.test"],
    address: "123 Health Care Avenue\nBhubaneswar 751001",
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

const receipt: ReceiptDocument = {
  branch: {
    name: "Pramalis Pathology Lab",
    address: "123 Health Care Avenue",
    phone: "+91 12345 67890",
    email: null,
    letterhead: null,
    footer: null,
  },
  patient: {
    name: "Ananya Sample",
    code: "PAT-000123",
    gender: "FEMALE",
    age: "34 y",
    ageIsEstimated: false,
    phone: "+91 90000 00000",
  },
  payment: {
    number: "PAY-000654",
    amount: "1000.00",
    method: "UPI",
    reference: "UPI-SAMPLE-REF",
    paidAt: "2026-03-04T03:55:00.000Z",
    receivedBy: "Front desk",
    voided: false,
  },
  invoice: {
    number: "INV-000321",
    raisedAt: "2026-03-04T03:50:00.000Z",
    status: "PARTIALLY_PAID",
    total: "1500.00",
    previouslyPaid: "0.00",
    balanceAfter: "500.00",
  },
  order: {
    number: "ORD-000456",
    placedAt: "2026-03-04T03:45:00.000Z",
    visitNumber: "VIS-000210",
    referringDoctor: "Dr. R. Example",
  },
  amountInWords: "One thousand rupees only",
  generatedAt: "2026-03-04T04:00:00.000Z",
  watermark: null,
};

afterEach(cleanup);

describe("document chrome", () => {
  it("reserves the band heights as the page's padding", () => {
    const style = chromeStyle(chrome);

    // 12mm of author margin plus a 30mm header band, and 12 + 18 at the
    // foot. The server computes the same two sums in `pageMargins`; a
    // preview that disagreed would break its lines somewhere the printed
    // page does not.
    expect(style.paddingTop).toBe("42.0mm");
    expect(style.paddingBottom).toBe("30.0mm");
    expect(style.width).toBe("210mm");
  });

  it("adds the page-number strip to the bottom padding only when asked", () => {
    const withNumbers = chromeStyle({
      ...chrome,
      footer: { ...chrome.footer!, showPageNumbers: true },
    });

    expect(withNumbers.paddingBottom).toBe("37.0mm");
  });

  it("hands the reservation to the frame once there is page artwork", () => {
    const whole = { ...chrome, pageImage: "data:image/png;base64,iVBORw0KGgo=" };
    const style = chromeStyle(whole);

    // Padding makes room once, at the ends of one box, and a printing
    // engine repeats nothing about it. So under a full-page letterhead
    // the sheet carries none and `ChromeFrame`'s spacer rows reserve the
    // zones on every page instead (§AF.4).
    //
    // **Zero, stated** — not omitted. Omitting it leaves
    // `.report-sheet { padding: 14mm 12mm }` standing on screen while
    // `@media print` zeroes it, which is how the same template came to
    // reserve 45mm on screen and 31mm on paper (§AF.7).
    expect(style.padding).toBe(0);
    expect(style.paddingTop).toBeUndefined();
    expect(style.paddingBottom).toBeUndefined();

    const { container } = render(
      <ChromeFrame chrome={whole}>
        <p>body</p>
      </ChromeFrame>,
    );

    const head = container.querySelector<HTMLElement>("thead td");
    const foot = container.querySelector<HTMLElement>("tfoot td");

    // The very sums `chromeStyle` was emitting as padding, and the ones
    // the server's `pageMargins` computes — a frame that reserved less
    // would print the report through the laboratory's own foot.
    expect(head?.style.height).toBe("42mm");
    expect(foot?.style.height).toBe("30mm");
    expect(container.querySelector(".doc-frame-body")?.textContent).toBe("body");
  });

  it("is not a frame at all without page artwork", () => {
    const { container } = render(
      <ChromeFrame chrome={chrome}>
        <p>body</p>
      </ChromeFrame>,
    );

    // Every suite written before full-page letterheads has to keep
    // meaning what it meant: with nothing to bleed, the page keeps its
    // margins and this adds no markup.
    expect(container.querySelector("table")).toBeNull();
  });

  it("typesets the identity when there is no artwork", () => {
    render(<ChromeHead chrome={chrome} />);

    expect(screen.getByText("Pramalis Pathology Lab")).toBeTruthy();
    expect(screen.getByText("Accurate results. Better care.")).toBeTruthy();
    // A multi-line address is narrowed to one line: the band's height is
    // fixed, and a second line would push the contact row out of it.
    expect(screen.getByText("123 Health Care Avenue, Bhubaneswar 751001")).toBeTruthy();
  });

  it("lets uploaded artwork be the whole header", () => {
    const { container } = render(
      <ChromeHead
        chrome={{
          ...chrome,
          header: { ...chrome.header!, mode: "UPLOAD", image: "data:image/png;base64,AAAA" },
        }}
      />,
    );

    expect(container.querySelectorAll("img")).toHaveLength(1);
    // The laboratory has decided what its paper says at the top; printing
    // our own name underneath would contradict it.
    expect(screen.queryByText("Pramalis Pathology Lab")).toBeNull();
  });

  it("prints no footer at all when the laboratory has claimed nothing", () => {
    const { container } = render(<ChromeFoot chrome={chrome} />);
    expect(container.querySelector("footer")).toBeNull();
  });

  it("prints only the lines the laboratory wrote", () => {
    render(
      <ChromeFoot
        chrome={{
          ...chrome,
          footer: { ...chrome.footer!, lines: ["NABL accredited, M-0001"] },
        }}
      />,
    );

    expect(screen.getByText("NABL accredited, M-0001")).toBeTruthy();
    expect(screen.queryByText(/ISO/)).toBeNull();
  });
});

describe("the bill", () => {
  const bill: BillDocument = {
    branch: receipt.branch,
    patient: receipt.patient,
    bill: { number: "INV-000321", raisedAt: "2026-03-04T03:50:00.000Z", status: "PARTIALLY_PAID" },
    order: receipt.order,
    lines: [],
    departments: [],
    totals: {
      subtotal: "1500.00",
      discount: "0.00",
      tax: "0.00",
      total: "1500.00",
      paid: "1000.00",
      balance: "500.00",
      totalInWords: "One thousand five hundred rupees only",
      paidInWords: "One thousand rupees only",
    },
    payments: [receipt.payment],
    generatedAt: "2026-03-04T04:00:00.000Z",
    watermark: null,
  };

  it("withholds what the template withholds, and never its own number", () => {
    const show = (body: Partial<DocumentChrome["body"]>) => (
      <BillPreview
        document={bill}
        chrome={{ ...chrome, documentType: "INVOICE", body: { ...chrome.body, ...body } }}
      />
    );
    const { rerender } = render(show({ disclaimer: "Not a medical report." }));

    expect(screen.getByRole("heading", { name: "Bill" })).toBeTruthy();
    expect(screen.getByText("34 y · Female")).toBeTruthy();
    expect(screen.getByText("Not a medical report.")).toBeTruthy();
    expect(screen.getByText("Balance due")).toBeTruthy();
    expect(screen.getByText("Front desk")).toBeTruthy();

    rerender(show({ showReceivedBy: false }));
    expect(screen.queryByText("Front desk")).toBeNull();
    expect(screen.getByText("Payments received")).toBeTruthy();

    rerender(
      show({
        showBarcode: false,
        showBalanceDue: false,
        showAmountInWords: false,
        showPaymentHistory: false,
      }),
    );
    expect(screen.queryByRole("img", { name: /Bill number/ })).toBeNull();
    expect(screen.getByText("INV-000321")).toBeTruthy();
    expect(screen.queryByText("Balance due")).toBeNull();
    expect(screen.queryByText("One thousand rupees only")).toBeNull();
    expect(screen.queryByText("Payments received")).toBeNull();
  });
});

describe("the payment receipt", () => {
  it("states one payment, and the balance as it stood after it", () => {
    render(<ReceiptPreview document={receipt} chrome={{ ...chrome, documentType: "RECEIPT" }} />);

    // Twice: once as the figure the document exists to state, and once in
    // the ledger beneath it as "this payment". Both are the same string
    // formatted by the same `Intl` options the server uses — two
    // renderings that disagreed about how money looks would be two
    // documents (§T.7 note 2).
    expect(screen.getAllByText("₹1,000.00")).toHaveLength(2);
    expect(screen.getByText("One thousand rupees only")).toBeTruthy();

    // The invoice's balance *after* this payment — not its balance today,
    // which a second instalment would have moved. A receipt that reported
    // today's figure would tell a patient their own receipt was wrong.
    expect(screen.getByText("₹500.00")).toBeTruthy();
    expect(screen.getByText("Against bill")).toBeTruthy();
    expect(screen.getByText("INV-000321")).toBeTruthy();
  });

  it("names who took the money, and the reference they recorded", () => {
    render(<ReceiptPreview document={receipt} chrome={{ ...chrome, documentType: "RECEIPT" }} />);

    expect(screen.getByText("Front desk")).toBeTruthy();
    expect(screen.getByText("UPI-SAMPLE-REF")).toBeTruthy();
  });

  it("withholds what the template withholds", () => {
    render(
      <ReceiptPreview
        document={receipt}
        chrome={{
          ...chrome,
          documentType: "RECEIPT",
          body: { ...chrome.body, showAmountInWords: false, showBalanceDue: false },
        }}
      />,
    );

    expect(screen.queryByText("One thousand rupees only")).toBeNull();
    expect(screen.queryByText("Balance due")).toBeNull();
    // The figure the document exists to state is never withheld — and with
    // the ledger gone it now appears exactly once.
    expect(screen.getAllByText("₹1,000.00")).toHaveLength(1);
  });

  it("says its number once, its time in India, and its disclaimer", () => {
    render(
      <ReceiptPreview
        document={receipt}
        chrome={{
          ...chrome,
          documentType: "RECEIPT",
          body: { ...chrome.body, disclaimer: "Not a medical report." },
        }}
      />,
    );

    expect(screen.getAllByText("PAY-000654")).toHaveLength(1);
    expect(screen.getByText("04/03/2026 09:25")).toBeTruthy();
    expect(screen.getByText("Not a medical report.")).toBeTruthy();
  });

  it("stamps a reversed payment rather than hiding it", () => {
    render(
      <ReceiptPreview
        document={{ ...receipt, watermark: "VOID" }}
        chrome={{ ...chrome, documentType: "RECEIPT" }}
      />,
    );

    expect(screen.getByText("VOID")).toBeTruthy();
  });
});
