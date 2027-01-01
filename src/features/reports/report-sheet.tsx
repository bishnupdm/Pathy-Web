"use client";

import type { CSSProperties } from "react";

import {
  ChromeFoot,
  ChromeFrame,
  ChromeHead,
  ChromeMarginGuides,
  ChromePageImage,
  ChromeWatermark,
  chromeStyle,
} from "@/features/document-templates/chrome-bands";
import type { ChromeEdit } from "@/features/document-templates/editable";
import { TEXT_BLOCK_MAX_PX, TEXT_SIZE_PX } from "@/features/document-templates/types";
import type { ChromeBody, DocumentChrome } from "@/features/document-templates/types";
import { documentStamp } from "@/lib/document-time";
import { code128bBars, code128bModuleCount } from "@/lib/barcode";
import type {
  CultureBlock,
  IsolateBlock,
  NarrativeBlock,
  QuantitativeFlag,
  QuantitativeRow,
  ReportDocument,
  ReportDocumentSection,
  ReportSignatory,
} from "./document-model";

/**
 * The report, as the patient gets it, drawn in the browser.
 *
 * ## Why this exists
 *
 * The screen used to embed the server's PDF and nothing else, so a report
 * could not be read at all without Chromium, and an order with no results
 * yet showed a document that said "no results have been reported" where a
 * laboratory expects to see the form the result will fill in. Drawing it
 * here was **asked for directly on 2026-12-21** and this is that component.
 *
 * ## One model, two paintings — what keeps them honest
 *
 * `ReportHtmlService` renders the same `ReportDocument` server-side for the
 * PDF. Two renderings of one model can disagree, and the only defence is
 * that **neither composes anything**: every string on this page — the
 * wording, the ranges, the attribution, the age, the department a test
 * belongs to — arrives resolved in the model. What this file decides is
 * paint: type sizes, rules, column widths.
 *
 * Two things here mirror the server deliberately and must move with it:
 * the **grouping by department** (sorted by department, then test name,
 * with the band printed once) and the **flag wording**. If either changes
 * in `report-html.service.ts`, change it here in the same commit.
 *
 * ## A released version is not drawn here
 *
 * This draws the *live* document — the preview of an order as it stands. A
 * version is the PDF the server makes from what that version holds, and
 * `ReportPreviewPane` shows that. Drawing one from current data would show a
 * document nobody was ever given.
 */
/**
 * The report, drawn in the browser.
 *
 * `chrome` is the laboratory's document template, resolved
 * (docs/UI_IMPLEMENTATION_PLAN.md §AD). **Optional**, and absent this draws
 * exactly what it drew before templates existed — which is what lets
 * `report-sheet.test.tsx` keep asserting the sheet it was written against,
 * and what every screen that renders a real report still gets.
 *
 * With chrome the head, the foot, the page size, the margins, the palette
 * and the typeface are the template's, and the body below is still this
 * file's. The same split the server makes, mirrored — see `chrome-bands`.
 */
export function ReportSheet({
  document,
  chrome,
  edit,
}: {
  document: ReportDocument;
  chrome?: DocumentChrome;
  /**
   * Editing, when this is the template workspace rather than a live
   * screen. Absent everywhere else, so a real document can never become
   * accidentally editable.
   */
  edit?: ChromeEdit;
}) {
  const { branch, patient, order, timeline } = document;
  const body = chrome?.body;

  return (
    <article
      className="report-sheet"
      aria-label={`Report for ${patient.name}`}
      style={chrome === undefined ? undefined : sheetStyle(chrome)}
    >
      {document.watermark === null ? null : (
        <p className="report-watermark" aria-hidden="true">
          {document.watermark}
        </p>
      )}

      {chrome === undefined ? null : <ChromePageImage chrome={chrome} />}
      {chrome === undefined ? null : <ChromeMarginGuides chrome={chrome} edit={edit} />}
      {chrome === undefined ? null : <ChromeWatermark chrome={chrome} />}

      {/* Opened where `chromeFrameOpen` is emitted on the server — around
          the bands as well as the body, because with page artwork neither
          band draws and the zones they would have filled are what the
          frame reserves. */}
      <ChromeFrame chrome={chrome}>
        {chrome === undefined ? (
          <header className="report-head">
            {branch.letterhead === null ? (
              <div className="report-typed">
                <p className="report-lab">{branch.name}</p>
                {branch.address === null ? null : (
                  <p className="report-contact">{branch.address}</p>
                )}
                {branch.phone === null && branch.email === null ? null : (
                  <p className="report-contact">
                    {[branch.phone, branch.email].filter(Boolean).join(" · ")}
                  </p>
                )}
                {branch.accreditationNumber === null ? null : (
                  <p className="report-contact">Accreditation {branch.accreditationNumber}</p>
                )}
              </div>
            ) : (
              /* A bare `<img>`, not `next/image`: the source is a data URI the
               server already inlined, so there is nothing to fetch or resize,
               and this element also renders into the print copy where a
               lazily-loaded image is an image that is not on the paper. */
              // eslint-disable-next-line @next/next/no-img-element
              <img src={branch.letterhead} alt="" className="report-letterhead" />
            )}
          </header>
        ) : (
          <ChromeHead chrome={chrome} edit={edit} />
        )}

        {/* Who, what, and when — the three blocks a clinician's eye goes to
          before reading a single value. The barcode is for the scanner and
          the Order row below it for the person holding the paper. It is two
          rows tall, so Order and Report sit level with the last two rows
          beside them. */}
        <section
          className="report-identity"
          style={chrome === undefined ? undefined : identityStyle(chrome)}
        >
          {/* Field for field, in the order `ReportHtmlService.patientBlock`
            prints them — the separator, the sentence case of the sex and
            the fallback for a visit with no doctor included. The two
            renderings are one document (§Y.4), and a screen that said
            `0 m / MALE` beside a PDF saying `0 m · Male`
            is two. */}
          <dl className="report-facts">
            <Fact label="Patient" value={patient.name} />
            <Fact label="Patient ID" value={patient.code} />
            <Fact label="Age / Sex" value={`${patient.age} · ${titleCase(patient.gender)}`} />
            {body?.showReferringDoctor === false ? null : (
              <Fact label="Referred by" value={order.referringDoctor ?? "Self"} />
            )}
          </dl>

          <div className="report-stamps">
            {body?.showTimeline === false ? null : (
              <dl className="report-facts">
                <Fact label="Registered" value={documentStamp(timeline.registeredAt)} numeric />
                <Fact label="Collected" value={documentStamp(timeline.collectedAt)} numeric />
                <Fact label="Received" value={documentStamp(timeline.receivedAt)} numeric />
                <Fact label="Reported" value={documentStamp(timeline.reportedAt)} numeric />
              </dl>
            )}
          </div>
          <div className="report-ordered">
            {body?.showBarcode === false ? null : <Barcode value={order.number} />}
            <dl className="report-facts">
              <Fact label="Order" value={order.number} />
              {order.priority === "ROUTINE" ? null : (
                <Fact label="Priority" value={titleCase(order.priority)} />
              )}
              {/* The version prints only on a corrected report: both copies
              carry one number, and this is what tells them apart. Null only
              where nothing has been generated — an order that already
              carries a report names it. */}
              {document.report === null ? null : (
                <div className="report-issue">
                  <Fact label="Report" value={document.report.number} />
                  {document.report.version > 1 ? (
                    <Fact label="Version" value={String(document.report.version)} />
                  ) : null}
                </div>
              )}
            </dl>
          </div>
        </section>

        {/* Mirrors `ReportHtmlService.interim`, wording included. */}
        {document.awaiting.length === 0 ? null : (
          <p className="report-interim">
            <strong>Interim report.</strong> Result awaited for: {document.awaiting.join(", ")}.
          </p>
        )}

        <main className="report-body">
          {document.sections.length === 0 ? (
            <p className="report-empty">No results have been reported against this order yet.</p>
          ) : (
            groupByDepartment(document.sections).map((group) => (
              <section key={group.department ?? "—"} className="report-group">
                {group.department === null ? null : (
                  <h2 className="report-department">{group.department}</h2>
                )}
                {group.sections.map((section) => (
                  <Section
                    key={section.testCode + section.testName}
                    section={section}
                    body={body}
                  />
                ))}
              </section>
            ))
          )}
        </main>

        {document.sections.length === 0 ? null : <p className="report-end">~ End of report ~</p>}

        {document.signatories.length === 0 || body?.showSignatures === false ? null : (
          <section className="report-signatures">
            {document.signatories.map((signatory) => (
              <Signature key={signatory.name} signatory={signatory} />
            ))}
          </section>
        )}

        {chrome === undefined ? (
          branch.footer === null ? null : (
            <footer className="report-foot">
              <p>{branch.footer}</p>
            </footer>
          )
        ) : (
          <ChromeFoot chrome={chrome} edit={edit} />
        )}
      </ChromeFrame>
    </article>
  );
}

/** The page, and how large its text is (docs/UI_IMPLEMENTATION_PLAN.md §BQ). */
function sheetStyle(chrome: DocumentChrome): CSSProperties {
  return {
    ...chromeStyle(chrome),
    "--report-text": textSize(chrome) / TEXT_SIZE_PX.usual,
  } as CSSProperties;
}

/** The patient's block stops growing where its columns would meet, as in `textSizeCss`. */
function identityStyle(chrome: DocumentChrome): CSSProperties {
  const block = Math.min(textSize(chrome), TEXT_BLOCK_MAX_PX[chrome.page.size]);
  return { "--report-text": block / TEXT_SIZE_PX.usual } as CSSProperties;
}

function textSize(chrome: DocumentChrome): number {
  return chrome.body.textSizePx ?? TEXT_SIZE_PX.usual;
}

/** One ordered test, in whichever of the three layouts it reports in. */
function Section({ section, body }: { section: ReportDocumentSection; body?: ChromeBody }) {
  return (
    <section className="report-test">
      <div className="report-test-head">
        <h3>{section.testName}</h3>
        {/* Three states, and the wrong word on any of them misleads.
            Pending is not "unverified": nothing has been said yet, so
            there is nothing to verify, and a clinician reading "not yet
            verified" over an empty table would think a value was being
            withheld. */}
        {section.pending ? (
          <span className="report-awaiting">Awaiting result</span>
        ) : section.verified ? null : (
          <span className="report-unverified">Not yet verified</span>
        )}
      </div>

      {section.method === null || body?.showMethod === false ? null : (
        <p className="report-aside">Method: {section.method}</p>
      )}

      {section.specimen === null || body?.showSpecimen === false ? null : (
        <p className="report-aside">
          Specimen {section.specimen.barcode ?? "—"}
          {section.specimen.collectedAt === null
            ? null
            : ` · collected ${documentStamp(section.specimen.collectedAt)}`}
        </p>
      )}

      {section.kind === "QUANTITATIVE" ? (
        <Quantitative rows={section.rows} body={body} />
      ) : section.kind === "MICROBIOLOGY" ? (
        <Culture culture={section.culture} />
      ) : (
        <Narrative narrative={section.narrative} />
      )}

      {section.verifiedBy === null ? null : (
        <p className="report-attribution">
          Verified by {section.verifiedBy.name}
          {credentials(section.verifiedBy) === "" ? null : ` (${credentials(section.verifiedBy)})`}
          {section.verifiedAt === null ? null : ` on ${documentStamp(section.verifiedAt)}`}
        </p>
      )}
    </section>
  );
}

function Quantitative({ rows, body }: { rows: readonly QuantitativeRow[]; body?: ChromeBody }) {
  // Three columns a template may withhold. The header and every row read
  // the same three flags, so a hidden column cannot leave an orphaned
  // heading above values that moved left — the same arrangement
  // `ReportHtmlService.quantitative` makes.
  const units = body?.showUnits !== false;
  const ranges = body?.showReferenceRanges !== false;
  const flags = body?.showAbnormalFlags !== false;

  return (
    <table className="report-values">
      <thead>
        <tr>
          <th scope="col">Test</th>
          <th scope="col" className="report-value">
            Value
          </th>
          {units ? <th scope="col">Unit</th> : null}
          {ranges ? <th scope="col">Reference</th> : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.parameter}>
            <td>{row.parameter}</td>
            {/* An abnormal value is bold *and* labelled, never colour
                alone (docs/DESIGN.md §6) — and this document is also
                photocopied in black and white. */}
            <td
              className={`report-value${flags && abnormal(row.flag) ? " report-abnormal" : ""}`}
              data-numeric
            >
              {trimDecimal(row.value)}
              {!flags || flagLabel(row.flag) === "" ? null : (
                <span className="report-flag"> {flagLabel(row.flag)}</span>
              )}
            </td>
            {units ? <td>{row.unit ?? "—"}</td> : null}
            {ranges ? <td>{row.referenceRange ?? "—"}</td> : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Culture({ culture }: { culture: CultureBlock }) {
  return (
    <>
      <table className="report-values">
        <tbody>
          <tr>
            <td>Culture</td>
            <td className="report-value">
              {CULTURE_LABEL[culture.result ?? ""] ?? "Not reported"}
            </td>
          </tr>
          {culture.colonyCount === null ? null : (
            <tr>
              <td>Colony count</td>
              <td className="report-value">{culture.colonyCount}</td>
            </tr>
          )}
        </tbody>
      </table>

      {culture.isolates.map((isolate) => (
        <Isolate key={isolate.organism} isolate={isolate} />
      ))}

      {culture.note === null ? null : <p className="report-aside">{culture.note}</p>}
    </>
  );
}

function Isolate({ isolate }: { isolate: IsolateBlock }) {
  return (
    <div className="report-isolate">
      <h4>
        <em>{isolate.organism}</em>
        {isolate.colonyCount === null ? null : ` — ${isolate.colonyCount}`}
      </h4>

      {isolate.susceptibilities.length === 0 ? null : (
        <table className="report-values">
          <thead>
            <tr>
              <th scope="col">Antibiotic</th>
              <th scope="col">Interpretation</th>
              <th scope="col">MIC</th>
            </tr>
          </thead>
          <tbody>
            {isolate.susceptibilities.map((cell) => (
              <tr key={cell.antibiotic}>
                <td>{cell.antibiotic}</td>
                <td>
                  {/* The letter and the word. A grid of bare S/I/R is
                      unreadable to anybody who does not already know it. */}
                  {SUSCEPTIBILITY_LETTER[cell.interpretation]} ·{" "}
                  {SUSCEPTIBILITY_LABEL[cell.interpretation]}
                </td>
                <td>{cell.mic ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {isolate.note === null ? null : <p className="report-aside">{isolate.note}</p>}
    </div>
  );
}

function Narrative({ narrative }: { narrative: NarrativeBlock }) {
  const blocks: [string, string | null][] = [
    ["Gross description", narrative.grossDescription],
    ["Microscopy", narrative.microscopy],
    ["Impression", narrative.impression],
    ["Note", narrative.note],
  ];

  return (
    <>
      {blocks
        .filter(([, text]) => text !== null && text.trim() !== "")
        .map(([heading, text]) => (
          <div key={heading} className="report-prose">
            <h4>{heading}</h4>
            {(text ?? "").split(/\n{2,}/).map((paragraph, index) => (
              <p key={`${heading}-${String(index)}`}>{paragraph}</p>
            ))}
          </div>
        ))}
    </>
  );
}

function Signature({ signatory }: { signatory: ReportSignatory }) {
  return (
    <div className="report-signature">
      {signatory.signature === null ? (
        <div className="report-rule" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={signatory.signature} alt="" />
      )}
      <p className="report-signatory-name">{signatory.name}</p>
      {signatory.designation === null ? null : <p>{signatory.designation}</p>}
      {signatory.registrationNumber === null ? null : <p>{signatory.registrationNumber}</p>}
    </div>
  );
}

function Fact({
  label,
  value,
  numeric = false,
}: {
  label: string;
  value: string;
  numeric?: boolean;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd data-numeric={numeric ? "" : undefined}>{value}</dd>
    </div>
  );
}

/**
 * The order number as Code 128-B.
 *
 * The same encoder the sample labels and the bill use (`lib/barcode.ts`),
 * and the same rendering: one rectangle per bar, so a device can snap each
 * to its own pixel grid — which is what stops thin bars vanishing at low
 * print resolution.
 */
function Barcode({ value }: { value: string }) {
  let modules: number;
  let bars: { offset: number; width: number }[];

  try {
    modules = code128bModuleCount(value);
    bars = code128bBars(value);
  } catch {
    return null;
  }

  return (
    <svg
      className="report-barcode"
      viewBox={`0 0 ${String(modules)} 100`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      role="img"
      aria-label={`Order number ${value}`}
    >
      {/* An explicit white ground: the quiet zones have to be white on
          paper, and a transparent SVG over a tinted element is not. */}
      <rect x={0} y={0} width={modules} height={100} fill="#ffffff" />
      {bars.map((bar) => (
        <rect key={bar.offset} x={bar.offset} y={0} width={bar.width} height={100} fill="#000000" />
      ))}
    </svg>
  );
}

/**
 * The tests, under the department that ran them.
 *
 * **A mirror of `ReportHtmlService.sections`** — sorted by department, then
 * by test name, with the band printed once per department and an
 * unassigned test last under no band. The two have to agree: a reader who
 * prints what is on the screen must get the same document in the same
 * order.
 */
function groupByDepartment(
  sections: readonly ReportDocumentSection[],
): { department: string | null; sections: ReportDocumentSection[] }[] {
  const ordered = [...sections].sort(
    (left, right) =>
      (left.departmentName ?? "￿").localeCompare(right.departmentName ?? "￿") ||
      left.testName.localeCompare(right.testName),
  );

  const groups: { department: string | null; sections: ReportDocumentSection[] }[] = [];

  for (const section of ordered) {
    const last = groups[groups.length - 1];

    if (last !== undefined && last.department === section.departmentName) {
      last.sections.push(section);
      continue;
    }

    groups.push({ department: section.departmentName, sections: [section] });
  }

  return groups;
}

/** Mirrors `FLAG_LABEL` in `report-html.service.ts`. */
const FLAG_LABEL: Record<QuantitativeFlag, string> = {
  NORMAL: "",
  LOW: "Low",
  HIGH: "High",
  CRITICAL_LOW: "Critically low",
  CRITICAL_HIGH: "Critically high",
};

const CULTURE_LABEL: Record<string, string> = {
  NO_GROWTH: "No growth",
  GROWTH: "Growth",
  MIXED_GROWTH: "Mixed growth",
};

const SUSCEPTIBILITY_LETTER: Record<string, string> = {
  SUSCEPTIBLE: "S",
  INTERMEDIATE: "I",
  RESISTANT: "R",
};

const SUSCEPTIBILITY_LABEL: Record<string, string> = {
  SUSCEPTIBLE: "Susceptible",
  INTERMEDIATE: "Intermediate",
  RESISTANT: "Resistant",
};

function flagLabel(flag: QuantitativeFlag | null): string {
  return flag === null ? "" : FLAG_LABEL[flag];
}

function abnormal(flag: QuantitativeFlag | null): boolean {
  return flag !== null && flag !== "NORMAL";
}

function credentials(attribution: {
  designation: string | null;
  registrationNumber: string | null;
}): string {
  return [attribution.designation, attribution.registrationNumber].filter(Boolean).join(", ");
}

/**
 * Trailing zeros dropped as string work.
 *
 * `"9.1000"` prints as `"9.1"` and never becomes a `number` on the way —
 * these are NUMERIC values and a double is not what the database stored
 * (docs/DATABASE.md §2).
 */
function trimDecimal(value: string): string {
  if (!value.includes(".")) return value;
  return value.replace(/\.?0+$/, "");
}

function titleCase(value: string): string {
  return value.charAt(0) + value.slice(1).toLowerCase();
}
