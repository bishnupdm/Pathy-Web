"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Eye, IndianRupee, Phone, Stethoscope } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { branchFilter, useBranch } from "@/lib/branch-context";
import { readAll } from "@/lib/csv";
import type { CsvColumn } from "@/lib/csv";
import { formatDate, formatPhone, todayIso } from "@/lib/format";
import { formatMoney, sumMoney } from "@/lib/money";
import { useListSummary } from "@/lib/use-list-summary";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useToast } from "@/lib/use-toast";
import { useUrlFilters } from "@/lib/use-url-filter";
import { Button } from "@/components/ui/button";
import { CsvButton } from "@/components/ui/csv-button";
import { EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { FilterCard, FilterSearch, FilterSelect } from "@/components/ui/filter-card";
import { IconAction, IconLink } from "@/components/ui/icon-link";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { RecordTable } from "@/components/ui/record-table";
import { SortSelect } from "@/components/ui/sort-select";
import { PaymentForm } from "@/features/billing/payment-form";
import type { Invoice } from "@/features/billing/types";
import { Amount, LoadFailed, NoAccess } from "@/features/business/parts";
import { countOf, daysOld, oneOf } from "@/features/business/period";
import { AGE_LABEL, BILL_AGES } from "@/features/business/types";
import type { BillAge, BillAgeing } from "@/features/business/types";
import { useCatalogueOptions } from "@/features/master-data/use-catalogue-options";
import { PatientLink } from "@/features/patients/patient-link";
import { patientName } from "@/features/patients/types";

const FILTERS = {
  age: oneOf<BillAge | "">("", ...BILL_AGES),
  doctorId: (raw: string | null) => raw ?? "",
  sort: oneOf("OLDEST", "LARGEST_DUE", "NEWEST"),
};

const ageOf = (row: Invoice): string => {
  const days = daysOld(row.createdAt);
  return days === 0 ? "Today" : countOf(days, "day");
};

const FILE: CsvColumn<Invoice>[] = [
  { header: "Bill no.", value: (row) => row.invoiceNumber },
  { header: "Bill date", value: (row) => row.createdAt.slice(0, 10) },
  { header: "Days old", value: (row) => daysOld(row.createdAt) },
  { header: "Reg. no.", value: (row) => row.order?.orderNumber },
  { header: "Patient", value: (row) => row.order?.patient && patientName(row.order.patient) },
  { header: "Patient ID", value: (row) => row.order?.patient?.patientCode },
  { header: "Phone", value: (row) => row.order?.patient?.phone },
  { header: "Referred by", value: (row) => row.order?.visit?.doctor?.name ?? "Self" },
  { header: "Bill total", value: (row) => row.total },
  { header: "Received", value: (row) => row.paidAmount },
  { header: "Due", value: (row) => row.balanceAmount },
];

/** Who owes, how much and for how long — docs/UI_IMPLEMENTATION_PLAN.md §AZ. */
export default function DueReportPage() {
  const { can } = useAuth();
  const toast = useToast();
  const { branchId } = useBranch();
  const doctors = useCatalogueOptions("doctors");

  const [{ age, doctorId, sort }, setFilters] = useUrlFilters(FILTERS);
  const narrowing = {
    status: "OUTSTANDING",
    branchId: branchFilter(branchId),
    doctorId: doctorId || undefined,
  };
  const listed = { ...narrowing, age: age || undefined, sort };
  const list = usePaginatedList<Invoice>("invoices", listed, { urlState: true });

  // The search the list has committed, not the one being typed.
  const search = useSearchParams().get("search") ?? undefined;
  const [changes, setChanges] = useState(0);
  const ageing = useListSummary<BillAgeing>(
    "/api/v1/invoices/ageing",
    { ...narrowing, search },
    changes,
  );
  const [collecting, setCollecting] = useState<Invoice | null>(null);

  if (!can("billing:read")) return <NoAccess to="the due report" />;

  function refresh(): void {
    list.reload();
    setChanges((count) => count + 1);
  }

  function clear(): void {
    list.setSearch("");
    setFilters({ age: "", doctorId: "" });
  }

  const narrowed = age !== "" || doctorId !== "";
  const buckets = ageing && BILL_AGES.map((key) => ageing[key]);

  const columns: Column<Invoice>[] = [
    {
      key: "patient",
      header: "Patient",
      render: (row) => {
        const patient = row.order?.patient;
        return patient ? (
          <span className="flex flex-col items-start gap-[2px]">
            <PatientLink patient={patient} />
            {patient.phone ? (
              <a
                href={`tel:${patient.phone.replace(/[^\d+]/g, "")}`}
                className="inline-flex items-center gap-xs text-caption font-normal whitespace-nowrap text-ink-muted hover:text-primary"
              >
                <Phone aria-hidden="true" className="size-3" />
                <span data-numeric>{formatPhone(patient.phone)}</span>
              </a>
            ) : null}
          </span>
        ) : (
          "—"
        );
      },
    },
    {
      key: "reg",
      header: "Reg. no.",
      render: (row) => (
        <Link
          href={`/billing/${row.id}`}
          className="font-mono text-small text-primary hover:underline"
        >
          {row.order?.orderNumber ?? row.invoiceNumber}
        </Link>
      ),
    },
    {
      key: "age",
      header: "Waiting",
      render: (row) => (
        <span className="flex flex-col text-small whitespace-nowrap text-ink" data-numeric>
          {ageOf(row)}
          <span className="text-caption text-ink-muted">{formatDate(row.createdAt)}</span>
        </span>
      ),
    },
    {
      key: "doctor",
      header: "Referred by",
      render: (row) => (
        <span className="text-small text-ink-secondary">
          {row.order?.visit?.doctor?.name ?? "Self"}
        </span>
      ),
    },
    {
      key: "total",
      header: "Bill",
      numeric: true,
      render: (row) => <Amount value={row.total} />,
    },
    {
      key: "received",
      header: "Received",
      numeric: true,
      render: (row) => <Amount value={row.paidAmount} tone="received" />,
    },
    {
      key: "due",
      header: "Due",
      numeric: true,
      render: (row) => <Amount value={row.balanceAmount} tone="due" />,
    },
    {
      key: "actions",
      header: "Actions",
      render: (row) => (
        <span className="flex gap-xs">
          {can("payment:create") ? (
            <IconAction
              tone="primary"
              label="Collect payment"
              icon={<IndianRupee aria-hidden="true" className="size-4" />}
              onClick={() => setCollecting(row)}
            />
          ) : null}
          <IconLink
            href={`/billing/${row.id}`}
            label="View bill"
            icon={<Eye aria-hidden="true" className="size-4" />}
          />
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-lg">
      <PageHeader
        title="Due report"
        description="Who still owes, how much, and for how long."
        action={
          <CsvButton
            name={`dues-${todayIso()}`}
            columns={FILE}
            rows={() => readAll<Invoice>("/api/v1/invoices", { ...listed, search })}
            disabled={list.rows.length === 0}
          />
        }
      />

      <FilterCard onClear={narrowed ? clear : undefined}>
        <FilterSearch
          label="Search dues"
          placeholder="Reg. no., name or phone"
          value={list.search}
          onChange={(event) => list.setSearch(event.target.value)}
          onClear={() => list.setSearch("")}
        />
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
        <LoadFailed what="the dues" reason={list.error} onRetry={refresh} />
      ) : (
        <>
          <div
            role="group"
            aria-label="How long it has been owed"
            className="grid grid-cols-2 gap-md tablet:grid-cols-3 desktop:grid-cols-5"
          >
            <AgeTile
              label="All dues"
              // Four figures the server already added up, joined exactly.
              due={buckets && sumMoney(buckets.map((bucket) => bucket.due))}
              count={buckets?.reduce((total, bucket) => total + bucket.count, 0)}
              selected={age === ""}
              onSelect={() => setFilters({ age: "" })}
            />
            {BILL_AGES.map((key) => (
              <AgeTile
                key={key}
                label={AGE_LABEL[key]}
                due={ageing?.[key].due}
                count={ageing?.[key].count}
                selected={age === key}
                onSelect={() => setFilters({ age: key })}
              />
            ))}
          </div>

          <div className="flex justify-end">
            <SortSelect
              value={sort}
              onChange={(event) => setFilters({ sort: FILTERS.sort(event.target.value) })}
            >
              <option value="OLDEST">Oldest first</option>
              <option value="LARGEST_DUE">Largest due first</option>
              <option value="NEWEST">Newest first</option>
            </SortSelect>
          </div>

          <RecordTable
            columns={columns}
            rows={list.rows}
            rowKey={(row) => row.id}
            caption="Bills with money due"
            loading={list.loading}
            emptyState={
              narrowed || search ? (
                <EmptyState
                  title="No dues match these filters."
                  action={
                    <Button type="button" size="sm" onClick={clear}>
                      Clear filters
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={<CheckCircle2 aria-hidden="true" className="size-5" />}
                  title="Nobody owes anything."
                  description="Every bill is paid."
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

      {collecting ? (
        <PaymentForm
          open
          invoice={collecting}
          onClose={() => setCollecting(null)}
          onRecorded={(payment) => {
            setCollecting(null);
            toast.success(
              "Payment recorded",
              `${formatMoney(payment.amount)} · ${payment.paymentNumber}`,
            );
            refresh();
          }}
        />
      ) : null}
    </div>
  );
}

/** One age, what it comes to, and a click to list only that. */
function AgeTile({
  label,
  due,
  count,
  selected,
  onSelect,
}: {
  label: string;
  due: string | undefined;
  count: number | undefined;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={
        "flex min-w-0 flex-col items-start max-tablet:first:col-span-2 gap-xs rounded-xl border bg-surface px-lg py-md text-left transition-colors duration-fast " +
        (selected ? "border-primary" : "border-border hover:border-border-strong")
      }
    >
      <span
        className={`text-caption ${selected ? "font-semibold text-primary" : "text-ink-muted"}`}
      >
        {label}
      </span>
      <span className="text-card-title text-amount-due" data-numeric>
        {due === undefined ? "—" : formatMoney(due)}
      </span>
      <span className="text-caption text-ink-muted">
        {count === undefined ? "Adding up…" : countOf(count, "bill")}
      </span>
    </button>
  );
}
