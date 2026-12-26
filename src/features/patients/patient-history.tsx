"use client";

import Link from "next/link";
import { FileText, Receipt } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { formatShortDateTime } from "@/lib/format";
import { formatMoney, toMinorUnits } from "@/lib/money";
import { useMediaQuery } from "@/lib/use-media-query";
import { mediaQuery } from "@/styles/breakpoints";
import { StatusBadge } from "@/components/status-badge";
import { DataTable } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { IconLink, ROW_ACTION } from "@/components/ui/icon-link";
import { PRIORITY_LABEL } from "@/features/orders/types";
import { StageCell, TestsCell } from "@/features/report-register/cells";
import { viewHref } from "@/features/report-register/types";
import type { RegisterRow } from "@/features/report-register/types";
import { resultHref } from "@/features/results/types";
import type { Visit } from "./types";

export interface HistoryBill {
  id: string;
  invoiceNumber: string;
  status: string;
  total: string;
  paidAmount: string;
  balanceAmount: string;
}

/** What was ordered at a visit. Each optional part has its own grant. */
export interface HistoryRegistration extends Pick<
  RegisterRow,
  "orderId" | "orderNumber" | "registeredAt" | "priority" | "orderStatus" | "lines" | "items"
> {
  netAmount: string;
  stage?: RegisterRow["stage"];
  report?: RegisterRow["report"];
  /** Null when no bill was raised. */
  bill?: HistoryBill | null;
}

export interface HistoryVisit extends Visit {
  registrations?: HistoryRegistration[];
}

/** One line of history: something ordered, or a visit nothing was ordered at. */
interface Entry {
  key: string;
  visit: HistoryVisit;
  registration: HistoryRegistration | null;
}

function entriesOf(visits: readonly HistoryVisit[]): Entry[] {
  return visits.flatMap((visit): Entry[] =>
    visit.registrations === undefined || visit.registrations.length === 0
      ? [{ key: visit.id, visit, registration: null }]
      : visit.registrations.map((registration) => ({
          key: registration.orderId,
          visit,
          registration,
        })),
  );
}

/**
 * Everything that happened to a patient, as one list.
 *
 * It replaced a Visits tab and an Orders tab that repeated each other and
 * named neither the tests nor the money. A visit with no tests keeps its own
 * line, or it would vanish.
 */
export function PatientHistory({
  visits,
  patientName,
  canOrder,
  showBranch,
}: {
  visits: readonly HistoryVisit[];
  patientName: string;
  canOrder: boolean;
  showBranch: boolean;
}) {
  const phone = useMediaQuery(mediaQuery.mobile);
  // Beside the rail, a small laptop has no room for the referrer as well.
  const narrow = useMediaQuery("(max-width: 1279px)");
  const entries = entriesOf(visits);

  const seesOrders = visits.some((visit) => visit.registrations !== undefined);
  const registrations = visits.flatMap((visit) => visit.registrations ?? []);
  const seesBills = registrations.some((row) => row.bill !== undefined);
  const seesReports = registrations.some((row) => row.stage !== undefined);

  if (phone) {
    return (
      <ul aria-label={`History of ${patientName}`} className="flex flex-col gap-md">
        {entries.map((entry) => (
          <EntryCard
            key={entry.key}
            entry={entry}
            canOrder={canOrder}
            showBranch={showBranch}
            seesOrders={seesOrders}
          />
        ))}
      </ul>
    );
  }

  const columns: Column<Entry>[] = [
    {
      key: "date",
      header: "Date",
      render: (entry) => <DateCell entry={entry} showBranch={showBranch} />,
    },
    {
      key: "reg",
      header: seesOrders ? "Reg. no." : "Visit",
      render: (entry) => <RegNumber entry={entry} />,
    },
    ...(seesOrders
      ? [
          {
            key: "tests",
            header: "Tests",
            render: (entry: Entry) => <Tests entry={entry} canOrder={canOrder} />,
          },
        ]
      : []),
    ...(narrow
      ? []
      : [
          {
            key: "doctor",
            header: "Referred by",
            render: (entry: Entry) => (
              <span className="text-small text-ink-secondary">
                {entry.visit.doctor?.name ?? "Self"}
              </span>
            ),
          },
        ]),
    ...(seesOrders
      ? [
          {
            key: "amount",
            header: "Amount",
            numeric: true,
            render: (entry: Entry) => <AmountCell entry={entry} />,
          },
        ]
      : []),
    ...(seesBills
      ? [
          {
            key: "due",
            header: "Due",
            numeric: true,
            render: (entry: Entry) => <DueCell entry={entry} />,
          },
        ]
      : []),
    ...(seesReports
      ? [
          {
            key: "report",
            header: "Report",
            render: (entry: Entry) => <ReportCell entry={entry} />,
          },
        ]
      : []),
    ...(seesBills || seesReports
      ? [
          {
            key: "actions",
            header: "Actions",
            width: "88px",
            render: (entry: Entry) => <Actions entry={entry} />,
          },
        ]
      : []),
  ];

  return (
    <DataTable
      columns={columns}
      rows={entries}
      rowKey={(entry) => entry.key}
      rowHref={hrefOf}
      density="compact"
      caption={`History of ${patientName}`}
      emptyState={null}
    />
  );
}

const cancelled = ({ visit, registration }: Entry) =>
  registration === null ? visit.status === "CANCELLED" : registration.orderStatus === "CANCELLED";

const hrefOf = ({ registration }: Entry) =>
  registration === null ? null : `/orders/${registration.orderId}`;

function DateCell({ entry, showBranch }: { entry: Entry; showBranch: boolean }) {
  const at = entry.registration?.registeredAt ?? entry.visit.visitDate;
  return (
    <span className="flex flex-col whitespace-nowrap max-tablet:items-end">
      <span className="text-small text-ink-secondary" data-numeric>
        {formatShortDateTime(at)}
      </span>
      {showBranch && entry.visit.branch ? (
        <span className="text-caption text-ink-muted">{entry.visit.branch.name}</span>
      ) : null}
    </span>
  );
}

function RegNumber({ entry }: { entry: Entry }) {
  const { registration, visit } = entry;
  if (registration === null) {
    return (
      <span className="text-caption text-ink-muted" title={visit.visitNumber}>
        {/* A small laptop's column fits a reg. no. and would break this in three. */}
        <span className={visit.registrations ? "tablet:max-[1279px]:hidden" : ""}>
          {visit.visitNumber}
        </span>
        {visit.registrations ? (
          <span className="hidden tablet:max-[1279px]:inline">Visit only</span>
        ) : null}
      </span>
    );
  }
  return (
    <span className="flex flex-col items-start gap-xs">
      <Link
        href={`/orders/${registration.orderId}`}
        className="font-mono text-small whitespace-nowrap text-primary hover:underline"
      >
        {registration.orderNumber}
      </Link>
      {registration.priority === "ROUTINE" ? null : (
        <StatusBadge tone="verification" size="sm">
          {PRIORITY_LABEL[registration.priority]}
        </StatusBadge>
      )}
    </span>
  );
}

function Tests({ entry, canOrder }: { entry: Entry; canOrder: boolean }) {
  if (entry.registration !== null) return <TestsCell row={entry.registration} />;
  if (cancelled(entry)) return <span className="text-small text-ink-muted">Visit cancelled</span>;
  return (
    <span className="flex flex-wrap items-center gap-sm">
      <span className="text-small text-ink-muted">No tests yet</span>
      {canOrder && entry.visit.status === "OPEN" ? (
        <Link href={`/visits/${entry.visit.id}/order`} className={ROW_ACTION}>
          Order tests
        </Link>
      ) : null}
    </span>
  );
}

const NONE = <span className="text-ink-muted">—</span>;

function AmountCell({ entry }: { entry: Entry }) {
  const { registration } = entry;
  if (registration === null) return NONE;
  return (
    <span className={cancelled(entry) ? "text-ink-muted" : "text-ink"} data-numeric>
      {formatMoney(registration.bill?.total ?? registration.netAmount)}
    </span>
  );
}

function DueCell({ entry }: { entry: Entry }) {
  const { registration } = entry;
  if (registration === null || cancelled(entry)) return NONE;
  if (!registration.bill) {
    return <span className="text-small whitespace-nowrap text-ink-muted">Not billed</span>;
  }
  return toMinorUnits(registration.bill.balanceAmount) > 0n ? (
    <span className="font-medium whitespace-nowrap text-amount-due" data-numeric>
      {formatMoney(registration.bill.balanceAmount)}
    </span>
  ) : (
    <span className="text-small text-ink-muted">Paid</span>
  );
}

function ReportCell({ entry }: { entry: Entry }) {
  const { registration } = entry;
  if (registration === null) return NONE;
  if (cancelled(entry)) {
    return (
      <StatusBadge tone="cancelled" size="sm">
        Cancelled
      </StatusBadge>
    );
  }
  return registration.stage === undefined ? (
    NONE
  ) : (
    <ReportLink registration={registration} stage={registration.stage} />
  );
}

/**
 * The status, opening what it describes: the report, or the results still to
 * be entered for one. The rest of the row opens the case.
 */
function ReportLink({
  registration,
  stage,
}: {
  registration: HistoryRegistration;
  stage: RegisterRow["stage"];
}) {
  const { can } = useAuth();
  const report = registration.report ?? null;
  const cell = <StageCell row={{ stage, report }} />;
  const href =
    report !== null || can("result:read") || can("result:enter")
      ? viewHref({ report, items: registration.items }, (item) =>
          resultHref(item.orderItemId, item.resultType),
        )
      : null;

  return href === null ? (
    cell
  ) : (
    <Link
      href={href}
      title={report === null ? "Open the results" : "Open the report"}
      className="inline-block rounded-md hover:opacity-80"
    >
      {cell}
    </Link>
  );
}

function Actions({ entry }: { entry: Entry }) {
  const bill = entry.registration?.bill;
  const report = entry.registration?.report;
  if (!bill && !report) return NONE;
  return (
    <span className="flex items-center gap-xs">
      {bill ? (
        <IconLink
          href={`/billing/${bill.id}`}
          label="View bill"
          icon={<Receipt aria-hidden="true" className="size-4" />}
        />
      ) : null}
      {report ? (
        <IconLink
          href={`/reports/${report.id}`}
          label="View report"
          icon={<FileText aria-hidden="true" className="size-4" />}
        />
      ) : null}
    </span>
  );
}

/** The same line on a phone, where the table runs off the side. */
function EntryCard({
  entry,
  canOrder,
  showBranch,
  seesOrders,
}: {
  entry: Entry;
  canOrder: boolean;
  showBranch: boolean;
  seesOrders: boolean;
}) {
  const { registration } = entry;
  return (
    <li className="flex flex-col gap-md rounded-xl border border-border bg-surface p-lg">
      <div className="flex items-start justify-between gap-md">
        <RegNumber entry={entry} />
        <DateCell entry={entry} showBranch={showBranch} />
      </div>
      {seesOrders ? <Tests entry={entry} canOrder={canOrder} /> : null}
      {registration === null ? null : (
        <div className="flex flex-wrap items-center justify-between gap-md border-t border-border pt-md">
          <span className="flex flex-col gap-xs">
            <span className="flex items-baseline gap-sm">
              <AmountCell entry={entry} />
              {registration.bill === undefined || cancelled(entry) ? null : (
                <span className="flex items-baseline gap-xs text-small text-ink-muted">
                  {registration.bill && toMinorUnits(registration.bill.balanceAmount) > 0n
                    ? "Due"
                    : null}
                  <DueCell entry={entry} />
                </span>
              )}
            </span>
          </span>
          {registration.bill || registration.report ? <Actions entry={entry} /> : null}
          <span className="basis-full">
            <ReportCell entry={entry} />
          </span>
        </div>
      )}
    </li>
  );
}
