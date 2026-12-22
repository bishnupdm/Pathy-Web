"use client";

import Link from "next/link";
import {
  FileText,
  ReceiptText,
  Stethoscope,
  TableProperties,
  TestTube,
  UserRound,
} from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { formatAge, formatDate, formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { ContextFact, ContextSidebar } from "@/components/shell/context-sidebar";
import type { ContextSection } from "@/components/shell/context-sidebar";
import { createPortal, useRightPanel } from "@/components/shell/right-panel";
import { StatusBadge } from "@/components/status-badge";
import { genderLabel, patientName } from "@/features/patients/types";
import { isPackageCharge, itemLabel } from "@/features/orders/types";
import type { OrderItem } from "@/features/orders/types";
import { SAMPLE_LABEL, SAMPLE_TONE } from "@/features/samples/types";
import { INVOICE_LABEL, INVOICE_TONE, isOutstanding } from "@/features/billing/types";
import { REPORT_LABEL, REPORT_TONE } from "@/features/reports/types";
import { useCaseContextCollapsed } from "./preference";
import { useCase } from "./use-case";
import type { CaseData } from "./use-case";

/**
 * The case sidebar — one rail, one registration, identical on every screen
 * that is about it. docs/UI_IMPLEMENTATION_PLAN.md §AC.
 *
 * ## What "identical" means here, and why it had to be this
 *
 * §AA shared the chrome and §AB shared two of the sections, and the rails
 * still read as three different panels, because each screen was still
 * choosing which sections to show and feeding them from whatever it had
 * loaded. **The instruction on 2026-12-22 was the strong form**: for one
 * case the sidebar is to be *exactly* the same everywhere — same component,
 * same data, same sections — and anything added on one screen appears on
 * all of them. Not similar. The same.
 *
 * So there is **one rail**, and a screen tells it only which case it is
 * looking at:
 *
 *     <CaseContext orderId={…} patientId={…} />
 *
 * It reads its own data (`use-case.ts`), builds its own six sections, and
 * carries one remembered minimise state across every screen
 * (`preference.ts`). A screen cannot add a section, re-order them, re-word
 * a label or withhold a fact, because a screen is not consulted about any
 * of it. That is the guarantee, and it is structural rather than a
 * convention somebody has to remember.
 *
 * ## The six sections, in this order, always
 *
 * | Slot | Section | Tile | Reads |
 * | --- | --- | --- | --- |
 * | 1 | Patient | violet | `GET /patients/:id` |
 * | 2 | Registration | amber | `GET /orders/:id` |
 * | 3 | Tests | blue | the order's lines |
 * | 4 | Specimens | green | `GET /orders/:id/samples` |
 * | 5 | Billing | rose | `GET /invoices?patientId=` |
 * | 6 | Reports | teal | `GET /reports?patientId=` |
 *
 * ## The only thing that varies is who is reading
 *
 * Every read is gated on its own grant and is not issued without it, so a
 * technologist with no `billing:read` has no Billing section and no amounts
 * in Tests — on every screen, including a bill they cannot open. That is
 * not a per-screen difference: it is the rule `DashboardService` already
 * follows, that a figure the caller cannot see is **omitted, never
 * zeroed**.
 *
 * A section with nothing behind it is likewise **absent, never empty**. A
 * row that opened onto nothing would state that this patient has no
 * reports, which is a different and false claim from "the request has not
 * answered".
 *
 * ## What is deliberately not in it
 *
 * - **Per-section verification attribution** — who signed each test — which
 *   the report screen's old rail carried. It comes from the report document
 *   model, which exists on one screen only, so under this instruction it
 *   cannot be in the rail. Nothing was lost from the screen: the document
 *   itself prints `Verified by …` under every section, server-side, and
 *   that is the copy the patient holds.
 * - **Anything about the specimen a *particular test* was run on.** The
 *   rail states the case's tubes. A result sheet's own statement about
 *   which date its reference ranges were resolved for sits on that sheet,
 *   beside the values it governs.
 */
export function CaseContext({
  orderId,
  patientId,
}: {
  orderId: string;
  /** Null while the host screen has not resolved the patient yet. */
  patientId: string | null;
}) {
  const host = useRightPanel();
  const [collapsed, toggle] = useCaseContextCollapsed();
  const data = useCase(orderId, patientId);

  // Null until the outlet exists, which is one extra render on the screens
  // that have a rail and nothing at all on the others.
  if (host === null) return null;

  return createPortal(
    <CaseContextPanel data={data} collapsed={collapsed} onToggleCollapsed={toggle} />,
    host,
  );
}

/**
 * The sections, with no opinion about where they are mounted or how their
 * data arrived — separate so the rail can be rendered and read in a test
 * without a shell or a network around it.
 */
export function CaseContextPanel({
  data,
  collapsed,
  onToggleCollapsed,
}: {
  data: CaseData;
  collapsed: boolean;
  onToggleCollapsed: () => void;
}) {
  const { can } = useAuth();
  const { patient, order, samples, invoices, reports } = data;

  // Amounts follow the money grant rather than the screen. A technologist
  // reading a result sheet sees which tests were ordered; a cashier sees
  // what each came to, on the same rail.
  const money = can("billing:read");

  // One date for the whole case: the registration. The rail is about the
  // case rather than about one test, so it does not re-state an age per
  // screen — a result sheet's reference-range date lives on that sheet.
  const registeredAt = order?.createdAt ?? null;

  const sections: ContextSection[] = [];

  if (patient) {
    sections.push({
      id: "patient",
      label: "Patient",
      tone: "violet",
      icon: <UserRound aria-hidden="true" className="size-4" />,
      link: { href: `/patients/${patient.id}`, label: "Open this patient" },
      body: (
        <>
          <ContextFact label="Name">{patientName(patient)}</ContextFact>

          <ContextFact label="Patient ID" mono>
            {patient.patientCode}
          </ContextFact>

          {/* The pair a reference range is resolved from, on one line, in
              the order a report prints them. */}
          <ContextFact
            label="Age / Sex"
            numeric
            note={patient.dobIsEstimated ? "The age was stated, not read off a document." : null}
          >
            {formatAge(patient.dateOfBirth, registeredAt ? new Date(registeredAt) : undefined)} /{" "}
            {genderLabel(patient.gender)}
          </ContextFact>

          {/* The label stays short: that this date was derived from a
              stated age is said once, in the note under Age / Sex, and a
              label carrying it too wrapped to three lines in a 300px
              rail while repeating the sentence above it. */}
          <ContextFact label="Date of birth" numeric>
            {formatDate(patient.dateOfBirth)}
          </ContextFact>

          <ContextFact label="Phone" numeric>
            {patient.phone ?? "—"}
          </ContextFact>

          {/* "Not known" rather than an em dash: an unrecorded blood group
              is a gap in the record, and a laboratory reads that
              differently from a field that does not apply. */}
          <ContextFact label="Blood group">{patient.bloodGroup ?? "Not known"}</ContextFact>
        </>
      ),
    });
  }

  if (order) {
    sections.push({
      id: "registration",
      label: "Registration",
      tone: "amber",
      icon: <Stethoscope aria-hidden="true" className="size-4" />,
      // The row's link goes to the **visit**, which is where the referrer
      // lives. The registration number is a fact and not a link into the
      // order screen: §V withdrew those from the operational path, and the
      // number is what is printed on the bill and spoken at the counter.
      link: order.visit
        ? { href: `/visits/${order.visit.id}`, label: "Open the visit" }
        : undefined,
      body: (
        <>
          <ContextFact label="Reg. no." mono>
            {order.orderNumber}
          </ContextFact>

          <ContextFact label="Registered" numeric>
            {formatDateTime(order.createdAt)}
          </ContextFact>

          {/* Always listed, because "Self" is a real answer rather than
              missing data, and read from the **visit** — never from the
              order or the invoice (`docs/DATABASE.md`'s inheritance
              chain). */}
          <ContextFact label="Referred by">{order.visit?.doctor?.name ?? "Self"}</ContextFact>

          {order.priority === "ROUTINE" ? null : (
            <ContextFact label="Priority">
              <StatusBadge tone="verification" size="sm">
                {order.priority}
              </StatusBadge>
            </ContextFact>
          )}

          {order.branch ? <ContextFact label="Branch">{order.branch.name}</ContextFact> : null}
        </>
      ),
    });
  }

  /*
    What was ordered, and — for a reader who may see money — what each line
    came to. This is the readable copy of the bill's own lines (§T.7 note 2)
    and the reason it exists rather than leaving the figures to the
    facsimile: the paper pane is A5 at around 6pt, and nobody should have to
    parse one to learn what a test cost.

    Package charges first with the tests they paid for under them, then
    standalone tests: the grouping the API already orders rows into.
  */
  if (order && order.items.length > 0) {
    const packages = order.items.filter(isPackageCharge);
    const standalone = order.items.filter(
      (item) => item.testId !== null && item.packageId === null,
    );

    sections.push({
      id: "tests",
      label: "Tests",
      tone: "blue",
      count: packages.length + standalone.length,
      icon: <TableProperties aria-hidden="true" className="size-4" />,
      body: (
        <ul className="-my-xs flex flex-col divide-y divide-border">
          {packages.map((charge) => (
            <li key={charge.id} className="py-sm">
              <Line item={charge} money={money} />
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
            <li key={item.id} className="py-sm">
              <Line item={item} money={money} />
            </li>
          ))}
        </ul>
      ),
    });
  }

  /*
    The case's tubes — all of them, because one registration routinely
    carries several and a rail that showed one would disagree with the
    collection queue the first time a specimen was rejected (register item
    B-24's own reasoning).
  */
  if (samples !== null && samples.length > 0) {
    sections.push({
      id: "specimens",
      label: "Specimens",
      tone: "green",
      count: samples.length,
      icon: <TestTube aria-hidden="true" className="size-4" />,
      body: (
        <ul className="-my-xs flex flex-col divide-y divide-border">
          {samples.map((sample) => (
            <li key={sample.id} className="flex flex-col gap-0.5 py-sm">
              <span className="flex flex-wrap items-center gap-sm">
                <Link
                  href={`/samples/${sample.id}`}
                  className="font-mono text-small text-primary hover:underline"
                >
                  {sample.barcode}
                </Link>
                <StatusBadge tone={SAMPLE_TONE[sample.status]} size="sm">
                  {SAMPLE_LABEL[sample.status]}
                </StatusBadge>
              </span>
              <span className="text-caption text-ink-muted">
                {sample.collectedAt === null
                  ? "Not collected yet"
                  : `Collected ${formatDateTime(sample.collectedAt)}`}
              </span>
            </li>
          ))}
        </ul>
      ),
    });
  }

  /*
    The question a counter actually asks when somebody is paying: **does
    this person owe anything else.** An outstanding bill from a fortnight
    ago is invisible on a screen about today's, and discovering it after the
    patient has left is how a balance becomes a phone call. The bill for
    this case is marked rather than filtered out — a reader on a result
    sheet wants to know whether it has been settled.
  */
  if (invoices !== null && invoices.length > 0) {
    sections.push({
      id: "billing",
      label: "Billing",
      tone: "rose",
      count: invoices.length,
      icon: <ReceiptText aria-hidden="true" className="size-4" />,
      body: (
        <ul className="-my-xs flex flex-col divide-y divide-border">
          {invoices.map((row) => (
            <li key={row.id} className="py-sm">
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
                <span>
                  {row.orderId === order?.id ? "This case · " : ""}
                  {formatDate(row.createdAt)}
                </span>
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

  if (reports !== null && reports.length > 0) {
    sections.push({
      id: "reports",
      label: "Reports",
      tone: "teal",
      count: reports.length,
      icon: <FileText aria-hidden="true" className="size-4" />,
      body: (
        <ul className="-my-xs flex flex-col divide-y divide-border">
          {reports.map((row) => (
            <li key={row.id} className="py-sm">
              <Link
                href={`/reports/${row.id}`}
                className="font-mono text-small text-primary hover:underline"
              >
                {row.reportNumber}
              </Link>
              <span className="mt-0.5 flex flex-wrap items-center gap-sm">
                <StatusBadge tone={REPORT_TONE[row.status]} size="sm">
                  {REPORT_LABEL[row.status]}
                </StatusBadge>
                <span className="text-caption text-ink-muted">
                  {row.orderId === order?.id ? "This case" : null}
                  {row.orderId === order?.id && row.releasedAt !== null ? " · " : null}
                  {row.releasedAt === null ? null : formatDateTime(row.releasedAt)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ),
    });
  }

  return (
    <ContextSidebar
      label="About this case"
      title="About this case"
      sections={sections}
      collapsed={collapsed}
      onToggleCollapsed={onToggleCollapsed}
      // Somebody opening the rail — beside a bill, a document or a sheet of
      // values — is nearly always checking who it is for.
      defaultSection="patient"
    />
  );
}

/**
 * One ordered line: what it was, and what it came to.
 *
 * The amount appears only for a reader who may see money; the price and the
 * discount only where a discount was given, since on an undiscounted line
 * they restate the net figure twice. Every figure is a server decimal
 * string handed to `Intl`; nothing here adds up (AGENTS.md, Money).
 */
function Line({ item, money }: { item: OrderItem; money: boolean }) {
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
        {money ? (
          <span
            className={
              "shrink-0 text-small " + (cancelled ? "text-ink-muted" : "font-medium text-ink")
            }
            data-numeric
          >
            {formatMoney(item.netAmount)}
          </span>
        ) : null}
      </p>
      {money && discounted ? (
        <p className="text-caption text-ink-muted" data-numeric>
          {formatMoney(item.price)} less {formatMoney(item.discount)}
        </p>
      ) : null}
    </>
  );
}
