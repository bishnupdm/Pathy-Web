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
import type { ReceiptDocument } from "./receipt-document";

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
  const age = patient.ageIsEstimated ? `${patient.age} (stated)` : patient.age;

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
          <div>
            {body?.showBarcode === false ? null : (
              <>
                <Barcode value={payment.number} />
                <p className="bill-number">{payment.number}</p>
              </>
            )}
          </div>
          <dl className="bill-stamp">
            <Fact label="Receipt no." value={payment.number} />
            <Fact label="Date" value={formatStamp(payment.paidAt)} numeric />
            <Fact label="Against bill" value={invoice.number} />
          </dl>
        </section>

        <dl className="bill-facts">
          <Fact label="Received from" value={patient.name} />
          <Fact label="Patient ID" value={patient.code} />
          <Fact label="Age / Sex" value={`${age} / ${titleCase(patient.gender)}`} />
          <Fact label="Registration" value={order.number} />
          {patient.phone === null || body?.showPatientContact === false ? null : (
            <Fact label="Phone" value={patient.phone} />
          )}
          {body?.showReferringDoctor === false ? null : (
            <Fact label="Referred by" value={order.referringDoctor ?? "Self"} />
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
          <table className="bill-totals">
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
            {body?.note == null ? null : <p className="bill-note">{body.note}</p>}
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
    <tr className={strong ? "bill-total-strong" : undefined}>
      <th scope="row">{label}</th>
      <td className="bill-amount" data-numeric>
        {formatMoney(value)}
      </td>
    </tr>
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
      <dd {...(numeric ? { "data-numeric": true } : {})}>{value}</dd>
    </div>
  );
}

/**
 * The barcode, from the one encoder this project has in the browser.
 *
 * `lib/barcode.ts` is mirrored verbatim by the server's
 * `billing/document/code128.ts` under test; a third transcription would
 * scan as a different number while looking correct.
 */
function Barcode({ value }: { value: string }) {
  const bars = code128bBars(value);
  const modules = code128bModuleCount(value);

  return (
    <svg
      className="bill-barcode"
      viewBox={`0 0 ${String(modules)} 24`}
      preserveAspectRatio="none"
      role="img"
      aria-label={value}
    >
      {bars.map((bar) => (
        <rect key={bar.offset} x={bar.offset} y={0} width={bar.width} height={24} fill="#000" />
      ))}
    </svg>
  );
}

function formatStamp(value: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
}

function titleCase(value: string): string {
  return value.charAt(0) + value.slice(1).toLowerCase();
}
