"use client";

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
import type { DocumentChrome } from "@/features/document-templates/types";
import { code128bBars, code128bModuleCount } from "@/lib/barcode";
import { formatMoney } from "@/lib/money";
import type { BillDocument, BillLine, BillPaymentLine } from "./bill-document";

/**
 * The bill, as the patient gets it
 * (docs/UI_IMPLEMENTATION_PLAN.md §T.5, §T.7).
 *
 * ## It is visible, and that is the point
 *
 * The component it replaces — `receipt.tsx` — rendered the same artifact and
 * was `display: none` until somebody pressed Print, so the operator at the
 * counter and the patient holding the paper were looking at two different
 * things and only one of them was on the monitor. §T.2 names that inversion
 * as the whole of what made the competitor's screen look more finished.
 *
 * So this shows on screen, in a paper frame, **and** is what prints. One
 * component, one rendering. A screen-only copy of it would re-create the
 * defect this exists to remove (§T.7 note 1).
 *
 * ## Nothing here composes the document
 *
 * Every string on this page came from `GET /invoices/:id/bill`, which
 * resolved it in `BillDocumentService`. The browser chooses no wording, no
 * grouping, no serial number and no total — including the amount in words,
 * which arrives written out. The PDF route renders the same model through
 * `BillHtmlService`, so the two cannot disagree about what the bill says;
 * they differ only in how it is painted.
 *
 * ## Nothing here calculates money
 *
 * Every figure is a server decimal string handed to `Intl` by
 * `formatMoney`, which formats its digits exactly (docs/DATABASE.md §2).
 * There is no arithmetic on this screen at all, which is why §P's three
 * sanctioned exceptions are not joined by a fourth.
 *
 * ## The paper is not the accessible copy
 *
 * This is an image of a document, laid out for print. The page it sits on
 * carries the same figures as ordinary dense UI — the charges table, the
 * money summary, the payment table — because a reader using a screen
 * reader, or one who simply needs the balance, should not have to parse a
 * facsimile of A5 to get it (§T.7 note 2).
 */
export function BillPreview({
  document,
  chrome,
  edit,
  pageSize,
}: {
  document: BillDocument;
  chrome?: DocumentChrome;
  /**
   * Editing, when this is the template workspace rather than a live
   * screen. Absent everywhere else, so a real document can never become
   * accidentally editable.
   */
  edit?: ChromeEdit;
  /**
   * The stock this is being shown on, where the reader has chosen one.
   *
   * It beats the template's page size for the same reason it beats it on
   * paper: it is the tray at the counter that asked (`BillRenderQueryDto`).
   * Omitted — in the template workspace — the template decides.
   */
  pageSize?: DocumentChrome["page"]["size"];
}) {
  const { branch, patient, bill, order, totals } = document;
  const body = chrome?.body;

  return (
    <article
      className="bill-sheet"
      aria-label={`Bill ${bill.number}`}
      style={chrome === undefined ? undefined : chromeStyle(chrome, pageSize)}
    >
      {document.watermark === null ? null : (
        <p className="bill-watermark" aria-hidden="true">
          {document.watermark}
        </p>
      )}

      {chrome === undefined ? null : <ChromePageImage chrome={chrome} />}
      {chrome === undefined ? null : <ChromeMarginGuides chrome={chrome} edit={edit} />}
      {chrome === undefined ? null : <ChromeWatermark chrome={chrome} />}

      {/* Opened where `chromeFrameOpen` is emitted on the server. Without
          page artwork it is not a frame at all and nothing changes; with
          it, these spacer rows are what reserve the zones that
          `chromeStyle`'s padding can no longer repeat. */}
      <ChromeFrame chrome={chrome}>
        {chrome === undefined ? (
          <header className="bill-head">
            {branch.letterhead === null ? (
              <div className="bill-typed">
                <p className="bill-lab">{branch.name}</p>
                {branch.address === null ? null : <p className="bill-contact">{branch.address}</p>}
                {branch.phone === null && branch.email === null ? null : (
                  <p className="bill-contact">
                    {[branch.phone, branch.email].filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>
            ) : (
              /* A laboratory that has uploaded a letterhead has already decided
               what its paper says at the top; printing our own name under it
               would contradict that.

               A bare `<img>`, not `next/image`: the source is a data URI the
               server already inlined, so there is nothing for an optimiser to
               fetch, resize or cache — and this element is also rendered into
               a print view, where a lazily-loaded image is an image that is
               not on the paper. */
              // eslint-disable-next-line @next/next/no-img-element
              <img src={branch.letterhead} alt="" className="bill-letterhead" />
            )}
          </header>
        ) : (
          <ChromeHead chrome={chrome} edit={edit} />
        )}

        {/* The number, as a barcode for the scanner and as digits for the
          person holding the paper. Both, always — a code with no readable
          number under it is unusable the moment a scanner is out of reach. */}
        <section className="bill-identity">
          <div>
            {body?.showBarcode === false ? null : (
              <>
                <Barcode value={bill.number} />
                <p className="bill-number">Bill No. {bill.number}</p>
              </>
            )}
          </div>
          <dl className="bill-stamp">
            <div>
              <dt>Date</dt>
              <dd data-numeric>{formatSheetDate(bill.raisedAt)}</dd>
            </div>
            <div>
              <dt>Order</dt>
              <dd>{order.number}</dd>
            </div>
          </dl>
        </section>

        <dl className="bill-facts">
          <Fact label="Name" value={patient.name} />
          <Fact
            label="Age / Sex"
            value={`${patient.ageIsEstimated ? `${patient.age} (stated)` : patient.age} / ${patient.gender}`}
          />
          <Fact label="Patient ID" value={patient.code} />
          {/* "Self" is a real answer the visit may carry; an unreadable visit
            is a different thing and shows as an em dash rather than being
            quietly reported as self-referred. */}
          {body?.showReferringDoctor === false ? null : (
            <Fact label="Referred by" value={order.referringDoctor ?? "—"} />
          )}
          {patient.phone === null || body?.showPatientContact === false ? null : (
            <Fact label="Mobile" value={patient.phone} />
          )}
        </dl>

        <table className="bill-lines">
          <caption>Investigations</caption>
          <thead>
            <tr>
              <th scope="col" className="bill-serial">
                #
              </th>
              <th scope="col">Investigation</th>
              <th scope="col" className="bill-amount">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {document.lines.map((line, index) => (
              <LineRow key={`${String(line.serial)}-${String(index)}`} line={line} />
            ))}
          </tbody>
        </table>

        <table className="bill-totals">
          <caption className="sr-only-label">Bill totals</caption>
          <tbody>
            {/* A zero discount and a zero tax are omitted rather than printed:
              a bill is read by somebody checking one number, and rows of
              nothing between them and it are noise. The total, the paid and
              the balance always show, zero included — those three are what
              the document is for. */}
            {isZero(totals.discount) ? null : (
              <TotalRow label="Subtotal" value={formatMoney(totals.subtotal)} />
            )}
            {isZero(totals.discount) ? null : (
              <TotalRow label="Discount" value={`− ${formatMoney(totals.discount)}`} />
            )}
            {isZero(totals.tax) ? null : <TotalRow label="Tax" value={formatMoney(totals.tax)} />}
            <TotalRow label="Total amount" value={formatMoney(totals.total)} />
            <TotalRow label="Amount paid" value={formatMoney(totals.paid)} />
            <TotalRow label="Balance due" value={formatMoney(totals.balance)} strong />
            <tr className="bill-words">
              <th scope="row">Amount paid (in words)</th>
              <td>{totals.paidInWords}</td>
            </tr>
          </tbody>
        </table>

        {document.payments.length === 0 ? null : (
          <table className="bill-lines bill-payments">
            <caption>Payments received</caption>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Receipt</th>
                <th scope="col">Mode</th>
                <th scope="col">Received by</th>
                <th scope="col" className="bill-amount">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {document.payments.map((payment) => (
                <PaymentRow key={payment.number} payment={payment} />
              ))}
            </tbody>
          </table>
        )}

        {chrome === undefined ? (
          <footer className="bill-foot">
            {branch.footer === null ? null : <p>{branch.footer}</p>}
            {/* A bill is not a report, and a patient who has paid has not
              thereby been given a result. Saying so on the paper is cheaper
              than the phone call that follows when it is left unsaid. */}
            <p>Results are issued separately as a laboratory report.</p>
          </footer>
        ) : (
          <>
            {body?.note === null || body === undefined ? null : (
              <p className="bill-note">{body.note}</p>
            )}
            <ChromeFoot chrome={chrome} edit={edit} />
          </>
        )}
      </ChromeFrame>
    </article>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function LineRow({ line }: { line: BillLine }) {
  if (line.included) {
    // Printed because the patient is entitled to know what the package
    // bought them, and carrying no amount because it carries no money.
    return (
      <tr className="bill-included">
        <td />
        <td>{line.label}</td>
        <td className="bill-amount bill-quiet">included</td>
      </tr>
    );
  }

  return (
    <tr className={line.cancelled ? "bill-cancelled" : undefined}>
      <td className="bill-serial">{line.serial}.</td>
      <td>
        {line.label}
        {line.isPackage ? <span className="bill-quiet"> package</span> : null}
        {line.cancelled ? <span className="bill-quiet"> cancelled</span> : null}
      </td>
      <td className="bill-amount" data-numeric>
        {formatMoney(line.netAmount)}
      </td>
    </tr>
  );
}

function PaymentRow({ payment }: { payment: BillPaymentLine }) {
  return (
    <tr>
      <td data-numeric>{formatSheetDate(payment.paidAt)}</td>
      <td>{payment.number}</td>
      <td>
        {payment.method}
        {payment.reference === null ? null : (
          <span className="bill-quiet"> {payment.reference}</span>
        )}
      </td>
      {/* Who took it — register item B-21. An em dash where the row
          predates the column, never a guess. */}
      <td>{payment.receivedBy ?? "—"}</td>
      <td className="bill-amount" data-numeric>
        {formatMoney(payment.amount)}
      </td>
    </tr>
  );
}

function TotalRow({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <tr className={strong ? "bill-strong" : undefined}>
      <th scope="row">{label}</th>
      <td className="bill-amount" data-numeric>
        {value}
      </td>
    </tr>
  );
}

/**
 * The bill number as Code 128-B.
 *
 * The same encoder the sample labels use (`lib/barcode.ts`) and the same
 * rendering: one rectangle per bar, so a device can snap each to its pixel
 * grid independently — which is what stops thin bars vanishing at low print
 * resolution.
 *
 * A number subset B cannot encode renders as nothing rather than as a wrong
 * barcode. The digits beneath are always there, and a bill that scans as
 * somebody else's is worse than one that does not scan.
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
      className="bill-barcode"
      viewBox={`0 0 ${String(modules)} 100`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      role="img"
      aria-label={`Bill number ${value}`}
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
 * `19/12/2026` — a fixed format, never locale-dependent on a financial
 * record.
 *
 * Deliberately not `lib/format.ts`'s `formatDate`: this is the bill's own
 * convention and has to match what `BillHtmlService` prints on the PDF, so
 * it is stated here beside the layout that uses it.
 */
function formatSheetDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${String(date.getFullYear())}`;
}

/**
 * Whether a decimal string is zero.
 *
 * String work on the digits, not a parse: `"0.00"`, `"0"` and `"0.000"` are
 * all zero and none of them becomes a `number` on the way to that answer.
 */
function isZero(amount: string): boolean {
  return /^-?0*(\.0*)?$/.test(amount);
}
