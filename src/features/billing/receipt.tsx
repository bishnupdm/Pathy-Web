"use client";

import { formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { patientName } from "@/features/patients/types";
import type { Patient } from "@/features/patients/types";
import { isPackageCharge, itemLabel } from "@/features/orders/types";
import type { Order } from "@/features/orders/types";
import { METHOD_LABEL } from "./types";
import type { Invoice, Payment } from "./types";

/**
 * A counter receipt — docs/UI_IMPLEMENTATION_PLAN.md §S.9 D-1, R-8,
 * Phase UI-13 acceptance 7.
 *
 * ## What it is, and what it is emphatically not
 *
 * It is a **browser print view** of an invoice the server returned: the
 * patient, what was charged, what was paid and what is still owed. It is
 * printed by the browser's own print pipeline, in its own `@media print`
 * block, from figures that are decimal strings PostgreSQL derived.
 *
 * It is **not a document the laboratory issues**. There is no letterhead
 * resolved through `FilesService`, no stored file, no number of its own, no
 * signature and no report content — because none of that exists for a
 * receipt, and a server-rendered receipt PDF is registered as **B-18**
 * rather than built here. Phase 12's report layout is untouched.
 *
 * ## Nothing here calculates money
 *
 * `total`, `paidAmount` and `balanceAmount` are a generated column, a SQL
 * sum, and a generated column. Every figure is formatted exactly as it
 * arrived (docs/DATABASE.md §2) — including the payment lines, which are
 * the server's own records rather than this component's arithmetic.
 *
 * ## Why it is hidden rather than conditional
 *
 * The receipt is always rendered and always invisible, and `@media print`
 * is what reveals it. A print-time-only mount would mean deciding what to
 * print from inside a print handler, which is the one moment the page
 * cannot be sure its data has arrived.
 */
export function Receipt({
  invoice,
  payments,
  order,
  patient,
  tenantName,
  branchName,
}: {
  invoice: Invoice;
  /** Completed payments. A voided one is not money received. */
  payments: readonly Payment[];
  /** The order's lines, where the caller may read them. */
  order: Order | null;
  patient: Patient | null;
  /** The laboratory, by the only name the browser has: the tenant code. */
  tenantName: string;
  branchName: string | null;
}) {
  const completed = payments.filter((payment) => payment.status === "COMPLETED");

  const charges = order?.items.filter(isPackageCharge) ?? [];
  const standalone =
    order?.items.filter((item) => item.testId !== null && item.packageId === null) ?? [];
  const lines = [...charges, ...standalone];

  return (
    <section className="receipt-sheet">
      <header className="receipt-head">
        <p className="receipt-lab">{tenantName}</p>
        {branchName ? <p className="receipt-branch">{branchName}</p> : null}
        {/* Named for what it is. It is not a report, not an invoice
            document, and not a tax document. */}
        <p className="receipt-title">Payment receipt</p>
      </header>

      <dl className="receipt-facts">
        <div>
          <dt>Invoice</dt>
          <dd>{invoice.invoiceNumber}</dd>
        </div>
        <div>
          <dt>Raised</dt>
          <dd>{formatDateTime(invoice.createdAt)}</dd>
        </div>
        <div>
          <dt>Patient</dt>
          <dd>
            {patient ? patientName(patient) : "—"}
            {patient ? ` · ${patient.patientCode}` : ""}
          </dd>
        </div>
        <div>
          <dt>Order</dt>
          <dd>{invoice.order?.orderNumber ?? "—"}</dd>
        </div>
      </dl>

      {lines.length > 0 ? (
        <table className="receipt-lines">
          <caption>What was charged</caption>
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col">Amount</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((item) => (
              <tr key={item.id}>
                <td>{itemLabel(item)}</td>
                <td className="receipt-amount">{formatMoney(item.netAmount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <table className="receipt-lines">
        <caption>Settlement</caption>
        <tbody>
          <tr>
            <td>Invoice total</td>
            <td className="receipt-amount">{formatMoney(invoice.total)}</td>
          </tr>
          {completed.map((payment) => (
            <tr key={payment.id}>
              <td>
                {METHOD_LABEL[payment.method]} · {payment.paymentNumber}
                {payment.reference ? ` · ${payment.reference}` : ""}
              </td>
              <td className="receipt-amount">{formatMoney(payment.amount)}</td>
            </tr>
          ))}
          <tr className="receipt-total">
            <td>Paid</td>
            <td className="receipt-amount">{formatMoney(invoice.paidAmount)}</td>
          </tr>
          <tr className="receipt-total">
            <td>Balance</td>
            <td className="receipt-amount">{formatMoney(invoice.balanceAmount)}</td>
          </tr>
        </tbody>
      </table>

      <footer className="receipt-foot">
        <p>
          {completed.length === 0
            ? "No payment has been recorded against this invoice."
            : "Thank you. This receipt records payment only."}
        </p>
        <p>Results are issued separately as a laboratory report.</p>
      </footer>
    </section>
  );
}
