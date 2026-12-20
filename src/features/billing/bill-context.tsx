"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { Surface } from "@/components/ui/surface";
import { StatusBadge } from "@/components/status-badge";
import { patientName } from "@/features/patients/types";
import type { Patient } from "@/features/patients/types";
import type { Order } from "@/features/orders/types";
import { REPORT_LABEL, REPORT_TONE } from "@/features/reports/types";
import type { Report } from "@/features/reports/types";
import { INVOICE_LABEL, INVOICE_TONE, isOutstanding } from "./types";
import type { Invoice } from "./types";

/**
 * Who this bill is about, and what else exists for them
 * (docs/UI_IMPLEMENTATION_PLAN.md §T.2, §T.6).
 *
 * ## What it is for
 *
 * The question a cashier is actually asked at the counter is rarely about
 * the bill. It is "is this the right person", "who sent them", and "is the
 * report ready". Each of those was previously a navigation away and back,
 * and the answer to all three is already reachable from what this page has
 * loaded.
 *
 * ## Every panel is gated, and an absent one is absent
 *
 * `report:read` is a separate grant, and a laboratory may well give a
 * cashier none of it. A reader without it sees **no reports panel**, not an
 * empty one — a section that renders a heading and nothing underneath
 * states that this patient has no reports, which is a different and false
 * claim (§P's honesty rule, and the rule `DashboardService` follows: a
 * figure the caller cannot see is omitted, never zeroed).
 *
 * Nothing here authorises anything. `can()` hides what the server would
 * refuse anyway (AGENTS.md, Frontend).
 */
export function BillContext({
  invoice,
  order,
  patient,
}: {
  invoice: Invoice;
  /** The order behind the bill, where the reader may see it. */
  order: Order | null;
  patient: Patient | null;
}) {
  const { can } = useAuth();

  return (
    <aside aria-label="About this bill" className="flex flex-col gap-lg">
      {patient ? <PatientPanel patient={patient} /> : null}
      <DoctorPanel invoice={invoice} order={order} />
      {patient ? <HistoryPanel patientId={patient.id} currentInvoiceId={invoice.id} /> : null}
      {can("report:read") && patient ? (
        <ReportsPanel patientId={patient.id} orderId={invoice.orderId} />
      ) : null}
    </aside>
  );
}

function Panel({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Surface level="outline" className="overflow-hidden">
      <div className="flex items-center justify-between gap-sm border-b border-border px-lg py-sm">
        <h3 className="text-caption font-semibold tracking-wide text-ink-secondary uppercase">
          {title}
        </h3>
        {action}
      </div>
      <div className="px-lg py-md">{children}</div>
    </Surface>
  );
}

function PatientPanel({ patient }: { patient: Patient }) {
  return (
    <Panel
      title="Patient"
      action={
        <Link
          href={`/patients/${patient.id}`}
          className="text-caption text-primary hover:underline"
        >
          Open
        </Link>
      }
    >
      <p className="text-body font-medium text-ink">{patientName(patient)}</p>
      <p className="font-mono text-caption text-ink-muted">{patient.patientCode}</p>
      <dl className="mt-sm flex flex-col gap-xs text-small">
        <Row label="Sex" value={patient.gender} />
        {patient.phone ? <Row label="Mobile" value={patient.phone} /> : null}
      </dl>
    </Panel>
  );
}

/**
 * Who referred the patient.
 *
 * Read from the **visit**, which is where the referrer lives — never from
 * the order or the invoice (`docs/DATABASE.md`'s inheritance chain). The
 * invoice response joins the visit for exactly this, and
 * `GET /orders/:id` does not carry the doctor at all, so the order is only
 * a fallback for the visit *link* and never for the name.
 */
function DoctorPanel({ invoice, order }: { invoice: Invoice; order: Order | null }) {
  const doctor = invoice.order?.visit?.doctor ?? null;
  const visitId = invoice.order?.visit?.id ?? order?.visit?.id ?? null;

  return (
    <Panel
      title="Referred by"
      action={
        visitId ? (
          <Link href={`/visits/${visitId}`} className="text-caption text-primary hover:underline">
            Visit
          </Link>
        ) : undefined
      }
    >
      {doctor ? (
        <p className="text-body font-medium text-ink">{doctor.name}</p>
      ) : (
        /* "Self" is what a visit with no doctor means, and it is a real
           answer rather than missing data. */
        <p className="text-body text-ink-secondary">Self</p>
      )}
    </Panel>
  );
}

/**
 * This patient's recent reports.
 *
 * `GET /reports?patientId=` is the only filter the endpoint offers — there
 * is no `orderId` on `ReportQueryDto` — so the report belonging to **this**
 * bill is found among the rows rather than asked for. That is a client-side
 * match on a field the response already carries, not a second definition of
 * anything: it is marked "this bill" so a cashier can tell it from the
 * patient's earlier visits.
 *
 * Swallowed on failure and absent when empty. A panel that said "no
 * reports" when the request merely failed would be a claim nobody checked.
 */
function ReportsPanel({ patientId, orderId }: { patientId: string; orderId: string }) {
  const [reports, setReports] = useState<Report[] | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    apiRequest<Report[]>("/api/v1/reports", {
      query: { patientId, pageSize: 5, status: "ALL" },
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) setReports(result.data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setReports(null);
      });

    return () => controller.abort();
  }, [patientId]);

  if (reports === null || reports.length === 0) return null;

  return (
    <Panel title="Recent reports">
      <ul className="flex flex-col gap-sm">
        {reports.map((report) => (
          <li key={report.id}>
            <Link
              href={`/reports/${report.id}`}
              className="flex items-baseline justify-between gap-sm hover:underline"
            >
              <span className="font-mono text-small text-primary">{report.reportNumber}</span>
              <StatusBadge tone={REPORT_TONE[report.status]} size="sm">
                {REPORT_LABEL[report.status]}
              </StatusBadge>
            </Link>
            <p className="text-caption text-ink-muted">
              {report.orderId === orderId ? "This bill · " : ""}
              {formatDate(report.createdAt)}
            </p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/**
 * What this patient has been billed before.
 *
 * The question behind it is the one a counter actually asks when somebody
 * is paying: **does this person owe anything else.** An outstanding bill
 * from a fortnight ago is invisible on a screen about today's, and
 * discovering it after the patient has left is how a balance becomes a
 * phone call.
 *
 * No permission check of its own: reaching this screen at all required
 * `billing:read`, and this is the same endpoint the ledger uses. The
 * current bill is dropped from the list rather than shown twice — it is
 * the thing being read.
 *
 * Swallowed on failure and absent when empty, for the reason the reports
 * panel is: "no earlier bills" is a claim, and a failed request has not
 * established it.
 */
function HistoryPanel({
  patientId,
  currentInvoiceId,
}: {
  patientId: string;
  currentInvoiceId: string;
}) {
  const [invoices, setInvoices] = useState<Invoice[] | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    apiRequest<Invoice[]>("/api/v1/invoices", {
      query: { patientId, pageSize: 6, status: "ALL" },
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) setInvoices(result.data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setInvoices(null);
      });

    return () => controller.abort();
  }, [patientId]);

  const earlier = invoices?.filter((row) => row.id !== currentInvoiceId) ?? [];
  if (invoices === null || earlier.length === 0) return null;

  return (
    <Panel title="Earlier bills">
      <ul className="flex flex-col gap-sm">
        {earlier.map((row) => (
          <li key={row.id}>
            <Link
              href={`/billing/${row.id}`}
              className="flex items-baseline justify-between gap-sm hover:underline"
            >
              <span className="font-mono text-small text-primary">{row.invoiceNumber}</span>
              <StatusBadge tone={INVOICE_TONE[row.status]} size="sm">
                {INVOICE_LABEL[row.status]}
              </StatusBadge>
            </Link>
            <p className="flex items-baseline justify-between gap-sm text-caption text-ink-muted">
              <span>{formatDate(row.createdAt)}</span>
              {/* The figure that matters here is what is still owed, and
                  only when something is. A balance column of zeroes would
                  bury the one row that is not. */}
              {isOutstanding(row) ? (
                <span className="font-medium text-ink" data-numeric>
                  {formatMoney(row.balanceAmount)} due
                </span>
              ) : null}
            </p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-sm">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="text-ink">{value}</dd>
    </div>
  );
}
