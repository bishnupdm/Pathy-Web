/**
 * The report document model — `GET /api/v1/orders/:id/report/preview`.
 *
 * The same flat, fully-resolved structure the PDF is rendered from
 * (`ReportDocument` on the server), as JSON. Phase 12.1 built it so that a
 * screen could say what a report *will* say without waiting for a browser
 * to lay it out, and so a failure in rendering could be told apart from a
 * failure in assembling.
 *
 * ## What this is read for, and what it is not
 *
 * It is read for **context** — who the patient is, who referred them, when
 * the order was placed, and which sections are signed and by whom. All of
 * that is a property of the order and does not change between versions of
 * the document.
 *
 * It is **not** read in order to draw the report. `ReportPreviewPane`
 * embeds the real PDF for the reason §T.1 gives: two renderings of one
 * model are free to disagree, and this one is rendered server-side.
 *
 * Only the fields this application actually uses are declared. The server's
 * model carries more — the letterhead data URI, the footer, the full
 * section bodies, and each section's specimen — and a browser that declared
 * them would invite somebody to lay the document out from here after all.
 *
 * `sections[].specimen` is the clearest case: it is on the server's model
 * and printed into the PDF, and the rail that read it here was removed by
 * explicit instruction (register item **B-24**, §U.5). Re-declaring it
 * before that item is taken up would be re-opening the panel by the back
 * door.
 */
export interface ReportDocumentContext {
  branch: {
    name: string;
    address: string | null;
    phone: string | null;
    accreditationNumber: string | null;
  };
  patient: {
    name: string;
    code: string;
    gender: string;
    /** Already computed — "45 y", "7 m", "—". Never arithmetic in a browser. */
    age: string;
    /** The age was derived from a stated age rather than a birth date. */
    ageIsEstimated: boolean;
  };
  order: {
    number: string;
    placedAt: string;
    priority: string;
    referringDoctor: string | null;
  };
  report: { number: string; version: number; releasedAt: string | null } | null;
  sections: readonly ReportDocumentSection[];
  generatedAt: string;
}

export interface ReportDocumentSection {
  testName: string;
  testCode: string;
  method: string | null;
  departmentName: string | null;
  verified: boolean;
  attribution: {
    name: string;
    designation: string | null;
    registrationNumber: string | null;
  } | null;
  verifiedAt?: string | null;
}
