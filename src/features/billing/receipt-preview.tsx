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
import { documentStamp } from "@/lib/document-time";
import { formatMoney } from "@/lib/money";
import type { ReceiptDocument } from "./receipt-document";
import { ageAndSex, Barcode, Fact, SheetNote } from "./sheet-parts";

/**
 * The receipt, as the patient gets it
 * (docs/UI_IMPLEMENTATION_PLAN.md §AD.6).
 *
 * The same arrangement as `BillPreview`, deliberately: visible on screen,
 * the same component that prints, and a mirror of the server's
 * `ReceiptHtmlService` rather than a second composition of the same
 * document. Nothing here is composed — the amount in words, the method
 * label and both ledger figures all arrive resolved.
 *
 * It is laid out around **one number**, because that is what a receipt is
 * read for. Everything else on it is the context that makes the number
 * mean something: which bill, which patient, and what is left.
 */
export function ReceiptPreview({
  document,
  chrome,
  edit,
}: {
  document: ReceiptDocument;
  chrome?: DocumentChrome;
  /**
   * Editing, when this is the template workspace rather than a live
   * screen. Absent everywhere else, so a real document can never become
   * accidentally editable.
   */
  edit?: ChromeEdit;
}) {
  const { branch, patient, payment, invoice, order } = document;
  const body = chrome?.body;

  return (
    <article
      className="receipt-sheet"
      aria-label={`Receipt ${payment.number}`}
      style={chrome === undefined ? undefined : chromeStyle(chrome)}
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
            <div className="bill-typed">
              <p className="bill-lab">{branch.name}</p>
              {branch.address === null ? null : <p className="bill-contact">{branch.address}</p>}
              {branch.phone === null && branch.email === null ? null : (
                <p className="bill-contact">
                  {[branch.phone, branch.email].filter(Boolean).join(" · ")}
                </p>
              )}
            </div>
          </header>
        ) : (
          <ChromeHead chrome={chrome} edit={edit} />
        )}

        <h2 className="receipt-title">{chrome?.title ?? "Payment receipt"}</h2>

        <section className="bill-identity">
          {body?.showBarcode === false ? null : (
            <Barcode value={payment.number} label={`Receipt number ${payment.number}`} />
          )}
          <dl className="bill-stamp">
            <Fact label="Receipt no." value={payment.number} />
            <Fact label="Date" value={documentStamp(payment.paidAt)} />
            <Fact label="Against bill" value={invoice.number} />
          </dl>
        </section>

        <dl className="bill-facts">
          <Fact label="Received from" value={patient.name} />
          <Fact label="Age / Sex" value={ageAndSex(patient)} />
          <Fact label="Patient ID" value={patient.code} />
          {body?.showReferringDoctor === false ? null : (
            <Fact label="Referred by" value={order.referringDoctor ?? "Self"} />
          )}
          <Fact label="Order" value={order.number} />
          {patient.phone === null || body?.showPatientContact === false ? null : (
            <Fact label="Phone" value={patient.phone} />
          )}
        </dl>

        {/* The figure the document exists to state, set large and boxed. */}
        <section className="receipt-amount">
          <div>
            <p className="receipt-amount-label">Amount received</p>
            <p className="receipt-amount-value" data-numeric>
              {formatMoney(payment.amount)}
            </p>
            {body?.showAmountInWords === false ? null : (
              <p className="receipt-amount-words">{document.amountInWords}</p>
            )}
          </div>
          <dl className="receipt-details">
            <Fact label="Mode" value={payment.method} />
            {payment.reference === null ? null : (
              <Fact label="Reference" value={payment.reference} />
            )}
            {payment.receivedBy === null || body?.showReceivedBy === false ? null : (
              <Fact label="Received by" value={payment.receivedBy} />
            )}
          </dl>
        </section>

        {body?.showBalanceDue === false ? null : (
          <table className="receipt-ledger">
            <caption className="sr-only-label">Where this payment leaves the bill</caption>
            <tbody>
              <LedgerRow label="Bill total" value={invoice.total} />
              <LedgerRow label="Paid earlier" value={invoice.previouslyPaid} />
              <LedgerRow label="This payment" value={payment.amount} />
              <LedgerRow label="Balance due" value={invoice.balanceAfter} strong />
            </tbody>
          </table>
        )}

        {chrome === undefined ? (
          <footer className="bill-foot">
            {branch.footer === null ? null : <p>{branch.footer}</p>}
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

function LedgerRow({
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
        {formatMoney(value)}
      </td>
    </tr>
  );
}
