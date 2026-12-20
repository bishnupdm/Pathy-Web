"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  FileText,
  PanelRightClose,
  PanelRightOpen,
  ReceiptText,
  SquareArrowOutUpRight,
  Stethoscope,
  TableProperties,
  UserRound,
} from "lucide-react";
import type { ReactNode } from "react";

import { apiRequest } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { IconButton } from "@/components/ui/icon-button";
import { StatusBadge } from "@/components/status-badge";
import { patientName } from "@/features/patients/types";
import type { Patient } from "@/features/patients/types";
import { isPackageCharge, itemLabel } from "@/features/orders/types";
import type { Order, OrderItem } from "@/features/orders/types";
import { REPORT_LABEL, REPORT_TONE } from "@/features/reports/types";
import type { Report } from "@/features/reports/types";
import { INVOICE_LABEL, INVOICE_TONE, isOutstanding } from "./types";
import type { Invoice } from "./types";

/**
 * Everything about this bill that is not the bill
 * (docs/UI_IMPLEMENTATION_PLAN.md §T.2, §T.6, §T.8, §T.10).
 *
 * ## What it is for
 *
 * The question a cashier is actually asked at the counter is rarely about
 * the bill. It is "is this the right person", "who sent them", "is the
 * report ready", and — when somebody queries a figure — "what exactly was
 * charged". Each of those was a navigation away and back, or a band at the
 * foot of a long page, and the answer to all of them is already in what
 * this screen has loaded.
 *
 * ## It is the shell's right sidebar
 *
 * Not a third grid column any more (§T.11). It is pinned beside `main`,
 * full height, scrolling on its own, claimed through
 * `components/shell/right-panel.tsx`. That is why nothing here draws a
 * card: the outlet supplies the left border and the surface, and a panel
 * that also drew a rounded outline would look like a tile that had been
 * dropped into a sidebar.
 *
 * ## A sidebar that minimises, and starts minimised
 *
 * Those are the questions asked *sometimes*; the balance and the paper are
 * asked every time. So the sections are a **list of named rows** rather
 * than panels stacked open, the rail minimises to a strip of their tiles,
 * and it starts minimised — `context-preference.ts` carries that argument
 * and the per-browser scope it is remembered in.
 *
 * Three properties this must keep:
 *
 * - **Minimised is not gone.** The strip keeps one labelled control per
 *   section, and pressing one opens the rail *on that section*. Nothing is
 *   reachable only by remembering it is there.
 * - **A section with nothing behind it is absent, never empty.** No
 *   `report:read` means no reports row; no `order:read` means no charges
 *   row; an empty or failed list means no row. A row that opens onto
 *   nothing states that this patient has no reports — a different and false
 *   claim (§P's honesty rule, and the rule `DashboardService` follows: a
 *   figure the caller cannot see is omitted, never zeroed). Both lists are
 *   fetched by the **rail** rather than by the row, precisely so that a row
 *   is never listed with nothing underneath.
 * - **"What was charged" is the readable copy of the line items.** It moved
 *   here from a full-width band under the page (§T.10), and it is the one
 *   section whose absence would cost something §T.7 note 2 guarantees: the
 *   paper pane is a facsimile of A5 at around 6pt, and nobody should have
 *   to parse one to learn what a test cost. Here it is ordinary dense UI,
 *   one keypress from a keyboard, and read aloud in order.
 *
 * ## Colour means nothing here
 *
 * The tiles are the `--color-tile-*` tokens, which are deliberately **not**
 * the status palette (`globals.css`). A status colour is a claim about a
 * record; these only help the eye find a row among five. Every row carries
 * its name in text, so §6's rule — status is never communicated by colour
 * alone — is untouched.
 *
 * Nothing here authorises anything. `can()` hides what the server would
 * refuse anyway (AGENTS.md, Frontend).
 */
export function BillContext({
  invoice,
  order,
  patient,
  collapsed,
  onToggleCollapsed,
}: {
  invoice: Invoice;
  /** The order behind the bill, where the reader may see it. */
  order: Order | null;
  patient: Patient | null;
  /** Remembered by the page, which also sizes its column from it. */
  collapsed: boolean;
  onToggleCollapsed: () => void;
}) {
  const { can } = useAuth();
  const patientId = patient?.id ?? null;

  const earlier = useEarlierBills(patientId, invoice.id);
  const reports = usePatientReports(can("report:read") ? patientId : null);

  /**
   * Which row is open, if any — deliberately not remembered.
   *
   * Opening the rail from its own control shows the list, as a minimised
   * rail's reader asked for; opening it from a tile shows that section. A
   * remembered selection would make the second indistinguishable from the
   * first on the next bill.
   */
  const [open, setOpen] = useState<string | null>(null);

  const doctor = invoice.order?.visit?.doctor ?? null;
  const visitId = invoice.order?.visit?.id ?? order?.visit?.id ?? null;

  const sections: Section[] = [];

  if (patient) {
    sections.push({
      id: "patient",
      label: "Patient info",
      tone: "violet",
      icon: <UserRound aria-hidden="true" className="size-4" />,
      link: { href: `/patients/${patient.id}`, label: "Open this patient" },
      body: (
        <>
          <p className="text-body font-medium text-ink">{patientName(patient)}</p>
          <p className="font-mono text-caption text-ink-muted">{patient.patientCode}</p>
          <dl className="mt-sm flex flex-col gap-xs text-small">
            <Row label="Sex" value={patient.gender} />
            {patient.phone ? <Row label="Mobile" value={patient.phone} /> : null}
          </dl>
        </>
      ),
    });
  }

  /*
    Always listed, because "Self" is a real answer rather than missing
    data. Read from the **visit**, which is where the referrer lives —
    never from the order or the invoice (`docs/DATABASE.md`'s inheritance
    chain). The invoice response joins the visit for exactly this, and
    `GET /orders/:id` does not carry the doctor at all, so the order is
    only a fallback for the visit *link* and never for the name.
  */
  sections.push({
    id: "doctor",
    label: "Referring doctor",
    tone: "amber",
    icon: <Stethoscope aria-hidden="true" className="size-4" />,
    link: visitId ? { href: `/visits/${visitId}`, label: "Open the visit" } : undefined,
    body: doctor ? (
      <p className="text-body font-medium text-ink">{doctor.name}</p>
    ) : (
      <p className="text-body text-ink-secondary">Self</p>
    ),
  });

  /*
    The readable copy of the bill's lines — §T.7 note 2, and the reason
    this section exists at all rather than leaving the figures to the
    facsimile. Package charges first, then the tests each one paid for,
    then standalone tests: the grouping the API already orders rows into.
  */
  if (can("order:read") && order && order.items.length > 0) {
    const packages = order.items.filter(isPackageCharge);
    const standalone = order.items.filter(
      (item) => item.testId !== null && item.packageId === null,
    );

    sections.push({
      id: "charges",
      label: "What was charged",
      tone: "blue",
      count: packages.length + standalone.length,
      icon: <TableProperties aria-hidden="true" className="size-4" />,
      // The order, which the page header carried until §T.11 removed it.
      // "Amend order" goes to the same place but only while a bill is
      // issued and unpaid, so without this a settled bill has no way back
      // to what it bills.
      link: { href: `/orders/${order.id}`, label: "Open the order" },
      body: (
        <ul className="flex flex-col gap-sm">
          {packages.map((charge) => (
            <li key={charge.id}>
              <Charge item={charge} />
              <ul className="mt-xs flex flex-col gap-xs pl-md">
                {order.items
                  .filter((item) => item.packageId === charge.packageId && item.testId !== null)
                  .map((item) => (
                    <li
                      key={item.id}
                      className="flex items-baseline justify-between gap-sm text-caption text-ink-muted"
                    >
                      <span className="min-w-0 truncate">{itemLabel(item)}</span>
                      <span>included</span>
                    </li>
                  ))}
              </ul>
            </li>
          ))}
          {standalone.map((item) => (
            <li key={item.id}>
              <Charge item={item} />
            </li>
          ))}
        </ul>
      ),
    });
  }

  /*
    The question behind the earlier bills is the one a counter actually
    asks when somebody is paying: **does this person owe anything else.**
    An outstanding bill from a fortnight ago is invisible on a screen about
    today's, and discovering it after the patient has left is how a balance
    becomes a phone call. No permission check of its own: reaching this
    screen at all required `billing:read`, and this is the endpoint the
    ledger uses.
  */
  if (earlier.length > 0) {
    sections.push({
      id: "history",
      label: "Billing history",
      tone: "rose",
      count: earlier.length,
      icon: <ReceiptText aria-hidden="true" className="size-4" />,
      body: (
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
      ),
    });
  }

  /*
    `GET /reports?patientId=` is the only filter the endpoint offers —
    there is no `orderId` on `ReportQueryDto` — so the report belonging to
    **this** bill is found among the rows rather than asked for. That is a
    client-side match on a field the response already carries, not a second
    definition of anything: it is marked "this bill" so a cashier can tell
    it from the patient's earlier visits.
  */
  if (reports.length > 0) {
    sections.push({
      id: "reports",
      label: "Recent lab reports",
      tone: "green",
      count: reports.length,
      icon: <FileText aria-hidden="true" className="size-4" />,
      body: (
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
                {report.orderId === invoice.orderId ? "This bill · " : ""}
                {formatDate(report.createdAt)}
              </p>
            </li>
          ))}
        </ul>
      ),
    });
  }

  if (collapsed) {
    return (
      <aside
        aria-label="About this bill"
        className="flex w-[56px] flex-none flex-col items-center gap-xs p-sm"
      >
        <IconButton
          label="Show details"
          aria-expanded={false}
          icon={<PanelRightOpen aria-hidden="true" className="size-4" />}
          onClick={onToggleCollapsed}
        />
        {sections.length > 0 ? <span className="h-px w-full bg-border" /> : null}
        {/* One labelled control per section, so a minimised sidebar still
            says what it holds. Opening from here opens that row. */}
        {sections.map((section) => (
          <button
            key={section.id}
            type="button"
            aria-label={
              section.count === undefined
                ? section.label
                : `${section.label} (${String(section.count)})`
            }
            title={section.label}
            onClick={() => {
              setOpen(section.id);
              onToggleCollapsed();
            }}
            className={
              "flex size-[36px] shrink-0 items-center justify-center rounded-md " +
              "transition-opacity duration-fast hover:opacity-80 " +
              TILE[section.tone]
            }
          >
            {section.icon}
          </button>
        ))}
      </aside>
    );
  }

  return (
    <aside aria-label="About this bill" className="flex w-[300px] flex-none flex-col">
      <div className="flex items-center justify-between gap-sm border-b border-border py-sm pr-sm pl-lg">
        <h2 className="text-card-title text-ink">About this bill</h2>
        <IconButton
          label="Minimise details"
          aria-expanded={true}
          icon={<PanelRightClose aria-hidden="true" className="size-4" />}
          onClick={onToggleCollapsed}
        />
      </div>

      <ul className="flex flex-col">
        {sections.map((section) => (
          <SectionRow
            key={section.id}
            section={section}
            open={open === section.id}
            onToggle={() => setOpen(open === section.id ? null : section.id)}
          />
        ))}
      </ul>
    </aside>
  );
}

/**
 * The tile palette, by name.
 *
 * Tokens rather than literals, and deliberately not the status palette —
 * `globals.css` carries the argument and the contrast figures.
 */
const TILE = {
  violet: "bg-tile-violet-bg text-tile-violet-fg",
  amber: "bg-tile-amber-bg text-tile-amber-fg",
  rose: "bg-tile-rose-bg text-tile-rose-fg",
  green: "bg-tile-green-bg text-tile-green-fg",
  blue: "bg-tile-blue-bg text-tile-blue-fg",
} as const;

interface Section {
  id: string;
  label: string;
  tone: keyof typeof TILE;
  icon: ReactNode;
  /** What the row counts, where counting it says something. */
  count?: number;
  /** Where the row goes, for the sections that are also a record. */
  link?: { href: string; label: string };
  body: ReactNode;
}

/**
 * One row: a tile, a name, and the detail underneath when it is asked for.
 *
 * The body is rendered and `hidden` rather than unmounted, so
 * `aria-controls` names an element that exists in both states. The data is
 * already in memory either way — the lists are fetched by the rail — so
 * nothing is saved by tearing it down.
 */
function SectionRow({
  section,
  open,
  onToggle,
}: {
  section: Section;
  open: boolean;
  onToggle: () => void;
}) {
  const bodyId = useId();

  return (
    <li className="border-b border-border last:border-b-0">
      <div className="flex items-center gap-xs py-sm pr-sm pl-md">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={bodyId}
          className={
            "flex min-w-0 flex-1 items-center gap-md rounded-md px-xs py-xs text-left " +
            "transition-colors duration-fast hover:bg-surface-subtle"
          }
        >
          <span
            aria-hidden="true"
            className={
              "flex size-[36px] shrink-0 items-center justify-center rounded-md " +
              TILE[section.tone]
            }
          >
            {section.icon}
          </span>
          <span className="min-w-0 flex-1 truncate text-small font-medium text-ink">
            {section.label}
          </span>
          {section.count === undefined ? null : (
            <span className="text-caption text-ink-muted" data-numeric>
              {section.count}
            </span>
          )}
          <ChevronDown
            aria-hidden="true"
            className={
              "size-4 shrink-0 text-ink-muted transition-transform duration-fast " +
              (open ? "rotate-180" : "")
            }
          />
        </button>

        {section.link ? (
          <Link
            href={section.link.href}
            aria-label={section.link.label}
            title={section.link.label}
            className={
              "inline-flex size-[32px] shrink-0 items-center justify-center rounded-md " +
              "border border-border bg-surface text-ink-secondary " +
              "transition-colors duration-fast hover:bg-surface-subtle hover:text-ink"
            }
          >
            <SquareArrowOutUpRight aria-hidden="true" className="size-4" />
          </Link>
        ) : null}
      </div>

      <div id={bodyId} hidden={!open} className="px-lg pt-xs pb-md">
        {section.body}
      </div>
    </li>
  );
}

/**
 * One billed line: what it was, and what it came to.
 *
 * The price and the discount appear only where a discount was given — on
 * an undiscounted line they would restate the net figure twice. Every
 * figure is a server decimal string handed to `Intl`; nothing here adds up
 * (AGENTS.md, Money).
 */
function Charge({ item }: { item: OrderItem }) {
  const cancelled = item.status === "CANCELLED";
  const discounted = item.discount !== "0.00";

  return (
    <>
      <p className="flex items-baseline justify-between gap-sm">
        <span
          className={
            "min-w-0 text-small " + (cancelled ? "text-ink-muted line-through" : "text-ink")
          }
        >
          {itemLabel(item)}
          {isPackageCharge(item) ? (
            <span className="ml-xs text-caption text-ink-muted">package</span>
          ) : null}
        </span>
        <span
          className={
            "shrink-0 text-small " + (cancelled ? "text-ink-muted" : "font-medium text-ink")
          }
          data-numeric
        >
          {formatMoney(item.netAmount)}
        </span>
      </p>
      {discounted ? (
        <p className="text-caption text-ink-muted" data-numeric>
          {formatMoney(item.price)} less {formatMoney(item.discount)}
        </p>
      ) : null}
    </>
  );
}

/**
 * What this patient has been billed before, minus the bill being read.
 *
 * Empty on failure as well as on genuinely nothing, because the caller
 * lists a row only when there is something behind it and "no earlier bills"
 * is a claim a failed request has not established.
 */
function useEarlierBills(patientId: string | null, currentInvoiceId: string): Invoice[] {
  const [invoices, setInvoices] = useState<Invoice[]>([]);

  useEffect(() => {
    if (patientId === null) return;
    const controller = new AbortController();

    apiRequest<Invoice[]>("/api/v1/invoices", {
      query: { patientId, pageSize: 6, status: "ALL" },
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) setInvoices(result.data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setInvoices([]);
      });

    return () => controller.abort();
  }, [patientId]);

  return invoices.filter((row) => row.id !== currentInvoiceId);
}

/**
 * This patient's recent reports.
 *
 * `patientId` is null where the reader holds no `report:read`, which is how
 * the row stays absent rather than empty for them.
 */
function usePatientReports(patientId: string | null): Report[] {
  const [reports, setReports] = useState<Report[]>([]);

  useEffect(() => {
    if (patientId === null) return;
    const controller = new AbortController();

    apiRequest<Report[]>("/api/v1/reports", {
      query: { patientId, pageSize: 5, status: "ALL" },
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) setReports(result.data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setReports([]);
      });

    return () => controller.abort();
  }, [patientId]);

  return reports;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-sm">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="text-ink">{value}</dd>
    </div>
  );
}
