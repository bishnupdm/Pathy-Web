"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ClipboardList, Eye, Receipt, Stethoscope } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { readAll } from "@/lib/csv";
import type { CsvColumn } from "@/lib/csv";
import { formatDateTime, formatShortDateTime } from "@/lib/format";
import { useListSummary } from "@/lib/use-list-summary";
import { NARROW, useMediaQuery } from "@/lib/use-media-query";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useUrlFilters } from "@/lib/use-url-filter";
import { Button } from "@/components/ui/button";
import { CsvButton } from "@/components/ui/csv-button";
import { EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { FilterCard, FilterSearch, FilterSelect } from "@/components/ui/filter-card";
import { FilterDateRange } from "@/components/ui/filter-date-range";
import { IconLink } from "@/components/ui/icon-link";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { RecordTable } from "@/components/ui/record-table";
import { SortSelect } from "@/components/ui/sort-select";
import { TotalsStrip, moneyOf } from "@/components/ui/totals-strip";
import { Amount, LoadFailed, NoAccess } from "@/features/business/parts";
import { countOf, fileName, oneOf, periodOf } from "@/features/business/period";
import type { CaseMoney } from "@/features/business/types";
import { useCatalogueOptions } from "@/features/master-data/use-catalogue-options";
import type { CaseRow } from "@/features/orders/types";
import { PatientLink } from "@/features/patients/patient-link";
import { patientName } from "@/features/patients/types";

const PERIOD = periodOf(7);
const FILTERS = {
  ...PERIOD,
  doctorId: (raw: string | null) => raw ?? "",
  bill: oneOf("", "PAID", "DUE", "NONE"),
  sort: oneOf("NEWEST", "OLDEST"),
};

/** What the case comes to: its bill where there is one, or what one would say. */
const discountOf = (row: CaseRow): string => row.bill?.discount ?? row.discountAmount;
const valueOf = (row: CaseRow): string => row.bill?.total ?? row.netAmount;
const standing = (row: CaseRow): string =>
  !row.bill ? "Not billed" : row.bill.status === "PAID" ? "Paid" : "Due";
const testsOf = (row: CaseRow): string => row.tests.map((test) => test.name).join(", ");

const FILE: CsvColumn<CaseRow>[] = [
  { header: "Reg. no.", value: (row) => row.orderNumber },
  { header: "Date", value: (row) => row.createdAt.slice(0, 10) },
  { header: "Patient", value: (row) => row.patient && patientName(row.patient) },
  { header: "Patient ID", value: (row) => row.patient?.patientCode },
  { header: "Phone", value: (row) => row.patient?.phone },
  { header: "Referred by", value: (row) => row.visit?.doctor?.name ?? "Self" },
  { header: "Tests", value: testsOf },
  { header: "Bill no.", value: (row) => row.bill?.invoiceNumber },
  { header: "Price", value: (row) => row.totalAmount },
  { header: "Discount", value: discountOf },
  { header: "Net", value: valueOf },
  { header: "Received", value: (row) => row.bill?.paidAmount },
  { header: "Due", value: (row) => row.bill?.balanceAmount },
  { header: "Bill", value: standing },
];

/** Every case with its money — docs/UI_IMPLEMENTATION_PLAN.md §AZ. */
export default function CaseReportPage() {
  const { can } = useAuth();
  const { branchId } = useBranch();
  const doctors = useCatalogueOptions("doctors");
  const narrow = useMediaQuery(NARROW);

  const [{ from, to, doctorId, bill, sort }, setFilters] = useUrlFilters(FILTERS);
  const narrowing = {
    // A cancelled case earned nothing.
    status: "LIVE",
    doctorId: doctorId || undefined,
    bill: bill || undefined,
    branchId: branchFilter(branchId),
    from: from || undefined,
    to: to || undefined,
  };
  const list = usePaginatedList<CaseRow>("orders", { ...narrowing, sort }, { urlState: true });
  // The search the list has committed, not the one being typed.
  const search = useSearchParams().get("search") ?? undefined;
  const [changes, setChanges] = useState(0);
  const money = useListSummary<CaseMoney>(
    "/api/v1/orders/money",
    { ...narrowing, search },
    changes,
  );
  const [clears, setClears] = useState(0);

  if (!can("business:read") || !can("order:read") || !can("billing:read")) {
    return <NoAccess to="the case-wise report" />;
  }

  function clear(): void {
    setClears((count) => count + 1);
    list.setSearch("");
    setFilters({ from: PERIOD.from(null), to: PERIOD.to(null), doctorId: "", bill: "" });
  }

  const dated = from !== PERIOD.from(null) || to !== PERIOD.to(null);
  const narrowed = dated || doctorId !== "" || bill !== "";

  const columns: Column<CaseRow>[] = [
    {
      key: "reg",
      header: "Reg. no.",
      render: (row) => (
        <span className="flex flex-col items-start gap-[2px]">
          <Link
            href={`/orders/${row.id}`}
            className="font-mono text-small text-primary hover:underline"
          >
            {row.orderNumber}
          </Link>
          <span
            className="text-caption font-normal whitespace-nowrap text-ink-muted"
            title={formatDateTime(row.createdAt)}
            data-numeric
          >
            {formatShortDateTime(row.createdAt)}
          </span>
        </span>
      ),
    },
    {
      key: "patient",
      header: "Patient",
      render: (row) => (
        <span className="flex flex-col items-start gap-[2px]">
          {row.patient ? <PatientLink patient={row.patient} /> : "—"}
          <span className="text-caption text-ink-muted">{row.visit?.doctor?.name ?? "Self"}</span>
        </span>
      ),
    },
    {
      key: "tests",
      header: "Tests",
      render: (row) => (
        <span
          className="block max-w-28 min-[1280px]:max-w-56 truncate text-small text-ink-secondary"
          title={testsOf(row)}
        >
          {testsOf(row) || "—"}
        </span>
      ),
    },
    // A small laptop has room for what it came to, not how.
    ...(narrow
      ? []
      : ([
          {
            key: "price",
            header: "Price",
            numeric: true,
            render: (row) => <Amount value={row.totalAmount} />,
          },
          {
            key: "discount",
            header: "Discount",
            numeric: true,
            render: (row) => <Amount value={discountOf(row)} />,
          },
        ] satisfies Column<CaseRow>[])),
    {
      key: "value",
      header: "Net",
      numeric: true,
      render: (row) => <Amount value={valueOf(row)} />,
    },
    {
      key: "received",
      header: "Received",
      numeric: true,
      render: (row) => <Amount value={row.bill?.paidAmount ?? "0.00"} tone="received" />,
    },
    {
      key: "due",
      header: "Due",
      numeric: true,
      render: (row) =>
        row.bill ? (
          <Amount value={row.bill.balanceAmount} tone="due" />
        ) : (
          <span className="text-caption whitespace-nowrap text-ink-muted">Not billed</span>
        ),
    },
    {
      key: "actions",
      header: "Actions",
      render: (row) => (
        <span className="flex gap-xs">
          <IconLink
            href={`/orders/${row.id}`}
            label="Open case"
            icon={<Eye aria-hidden="true" className="size-4" />}
          />
          {row.bill ? (
            <IconLink
              href={`/billing/${row.bill.id}`}
              label="View bill"
              icon={<Receipt aria-hidden="true" className="size-4" />}
            />
          ) : null}
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-lg">
      <PageHeader
        title="Case-wise report"
        description="Every case with its price, discount, and what was received."
        action={
          <CsvButton
            name={fileName("cases", from, to)}
            columns={FILE}
            rows={() => readAll<CaseRow>("/api/v1/orders", { ...narrowing, sort, search })}
            disabled={list.rows.length === 0}
          />
        }
      />

      <FilterCard onClear={narrowed ? clear : undefined}>
        <FilterSearch
          label="Search cases"
          placeholder="Reg. no., name or phone"
          value={list.search}
          onChange={(event) => list.setSearch(event.target.value)}
          onClear={() => list.setSearch("")}
        />
        <FilterDateRange
          key={clears}
          label="Date range"
          from={from}
          to={to}
          active={dated}
          months
          onChange={setFilters}
        />
        <FilterSelect
          label="Bill"
          icon={<Receipt className="size-3.5" />}
          active={bill !== ""}
          value={bill}
          onChange={(event) => setFilters({ bill: FILTERS.bill(event.target.value) })}
        >
          <option value="">Any</option>
          <option value="PAID">Paid</option>
          <option value="DUE">Has due</option>
          <option value="NONE">Not billed</option>
        </FilterSelect>
        <FilterSelect
          label="Referred by"
          icon={<Stethoscope className="size-3.5" />}
          active={doctorId !== ""}
          value={doctorId}
          onChange={(event) => setFilters({ doctorId: event.target.value })}
        >
          <option value="">Anyone</option>
          {doctors.map((doctor) => (
            <option key={doctor.value} value={doctor.value}>
              {doctor.label}
            </option>
          ))}
        </FilterSelect>
      </FilterCard>

      {list.error ? (
        <LoadFailed
          what="the cases"
          reason={list.error}
          onRetry={() => {
            list.reload();
            setChanges((count) => count + 1);
          }}
        />
      ) : (
        <>
          <TotalsStrip
            label="Totals for these cases"
            totals={[
              {
                label: "Net",
                value: moneyOf(money?.value),
                note: money && countOf(money.cases, "case"),
              },
              { label: "Discount", value: moneyOf(money?.discount) },
              { label: "Received", value: moneyOf(money?.received), tone: "received" },
              { label: "Due", value: moneyOf(money?.due), tone: "due" },
              {
                label: "Not billed",
                value: moneyOf(money?.notBilled.value),
                note: money && countOf(money.notBilled.cases, "case"),
              },
            ]}
          />

          <div className="flex justify-end">
            <SortSelect
              value={sort}
              onChange={(event) => setFilters({ sort: FILTERS.sort(event.target.value) })}
            >
              <option value="NEWEST">Newest first</option>
              <option value="OLDEST">Oldest first</option>
            </SortSelect>
          </div>

          <RecordTable
            columns={columns}
            rows={list.rows}
            rowKey={(row) => row.id}
            caption="Cases and their money"
            loading={list.loading}
            emptyState={
              narrowed || search ? (
                <EmptyState
                  title="No cases match these filters."
                  action={
                    <Button type="button" size="sm" onClick={clear}>
                      Clear filters
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={<ClipboardList aria-hidden="true" className="size-5" />}
                  title="No cases in the last 7 days."
                  action={
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setFilters({ from: "", to: "" })}
                    >
                      Show cases from any date
                    </Button>
                  }
                />
              )
            }
          />
          <Pagination
            page={list.meta.page ?? 1}
            pageSize={list.meta.pageSize ?? 25}
            total={list.meta.total ?? 0}
            onPageChange={list.setPage}
          />
        </>
      )}
    </div>
  );
}
