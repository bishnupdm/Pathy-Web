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
import { documentDate } from "@/lib/document-time";
import { formatMoney } from "@/lib/money";
import type { BillDocument, BillLine, BillPaymentLine } from "./bill-document";
import { ageAndSex, Barcode, Fact, SheetNote } from "./sheet-parts";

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

        {chrome === undefined ? null : <h2 className="receipt-title">{chrome.title ?? "Bill"}</h2>}

        {/* The barcode is for the scanner and may be turned off. The number is
          for the person holding the paper and may not. */}
        <section className="bill-identity">
          {body?.showBarcode === false ? null : (
            <Barcode value={bill.number} label={`Bill number ${bill.number}`} />
          )}
          <dl className="bill-stamp">
            <Fact label="Bill no." value={bill.number} />
            <Fact label="Date" value={documentDate(bill.raisedAt)} />
            <Fact label="Order" value={order.number} />
          </dl>
        </section>

        <dl className="bill-facts">
          <Fact label="Patient" value={patient.name} />
          <Fact label="Age / Sex" value={ageAndSex(patient)} />
          <Fact label="Patient ID" value={patient.code} />
          {/* "Self" is a real answer the visit may carry; an unreadable visit
            is a different thing and shows as an em dash rather than being
            quietly reported as self-referred. */}
          {body?.showReferringDoctor === false ? null : (
            <Fact label="Referred by" value={order.referringDoctor ?? "—"} />
          )}
          {patient.phone === null || body?.showPatientContact === false ? null : (
            <Fact label="Phone" value={patient.phone} />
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
            {body?.showBalanceDue === false ? null : (
              <TotalRow label="Balance due" value={formatMoney(totals.balance)} strong />
            )}
            {body?.showAmountInWords === false ? null : (
              <tr className="bill-words">
                <th scope="row">Amount paid (in words)</th>
                <td>{totals.paidInWords}</td>
              </tr>
            )}
          </tbody>
        </table>

        {document.payments.length === 0 || body?.showPaymentHistory === false ? null : (
          <table className="bill-lines bill-payments">
            <caption>Payments received</caption>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Receipt</th>
                <th scope="col">Mode</th>
                {body?.showReceivedBy === false ? null : <th scope="col">Received by</th>}
                <th scope="col" className="bill-amount">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {document.payments.map((payment) => (
                <PaymentRow
                  key={payment.number}
                  payment={payment}
                  receivedBy={body?.showReceivedBy !== false}
                />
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
            <SheetNote body={chrome.body} />
            <ChromeFoot chrome={chrome} edit={edit} />
          </>
        )}
      </ChromeFrame>
    </article>
  );
}

/**
 * At full price, so the list adds up to the subtotal under it and the discount
 * comes off once, below — as `BillHtmlService.lines` prints it.
 */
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
        {formatMoney(line.price)}
      </td>
    </tr>
  );
}

function PaymentRow({ payment, receivedBy }: { payment: BillPaymentLine; receivedBy: boolean }) {
  return (
    <tr>
      <td data-numeric>{documentDate(payment.paidAt)}</td>
      <td>{payment.number}</td>
      <td>
        {payment.method}
        {payment.reference === null ? null : (
          <span className="bill-quiet"> {payment.reference}</span>
        )}
      </td>
      {/* Who took it — register item B-21. An em dash where the row
          predates the column, never a guess. */}
      {receivedBy ? <td>{payment.receivedBy ?? "—"}</td> : null}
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
 * Whether a decimal string is zero.
 *
 * String work on the digits, not a parse: `"0.00"`, `"0"` and `"0.000"` are
 * all zero and none of them becomes a `number` on the way to that answer.
 */
function isZero(amount: string): boolean {
  return /^-?0*(\.0*)?$/.test(amount);
}
