"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowUpDown, FilePlus2, IndianRupee, UserPlus, Users } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useMediaQuery } from "@/lib/use-media-query";
import { useUrlFilters } from "@/lib/use-url-filter";
import { useToast } from "@/lib/use-toast";
import { formatDate, formatDateTime, formatPhone, formatShortDate, todayIso } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { mediaQuery } from "@/styles/breakpoints";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { FilterCard, FilterDate, FilterSearch, FilterSelect } from "@/components/ui/filter-card";
import { FilterDateRange } from "@/components/ui/filter-date-range";
import { IconLink, ROW_ACTION } from "@/components/ui/icon-link";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { TableSkeleton } from "@/components/ui/skeleton";
import { QUICK_BILL_HREF } from "@/components/shell/quick-bill";
import { PatientForm } from "@/features/patients/patient-form";
import type { PatientFields } from "@/features/patients/patient-form";
import { PatientLink } from "@/features/patients/patient-link";
import { registerFromSearch } from "@/features/patients/register-from-search";
import { ageSex, knownBirthDate, patientName } from "@/features/patients/types";
import type { PatientListRow } from "@/features/patients/types";

/**
 * Patient search and registration — docs/DESIGN.md §28, docs/PHASES.md §13.
 *
 * Search-first by design, because that is the workflow: find the patient,
 * and register only if they are genuinely new. The search box is therefore
 * the first thing on the page and holds focus, and a search that finds
 * nobody opens the registration form with what was typed already in it.
 *
 * One box covers code, name, phone and email — a receptionist has whatever
 * the patient just said, not a field name. Date of birth is a separate
 * filter because it is what separates two people with a common name.
 *
 * The last visit and the amount due cover the branches this person works in
 * and are absent, column and filter alike, without the permission to read
 * them. The whole row opens the patient; the one action is the next bill.
 */
const textParam = (raw: string | null): string => raw ?? "";
const balanceParam = (raw: string | null): string => (raw === "OUTSTANDING" ? raw : "");
const sortParam = (raw: string | null): string =>
  raw === "NAME" || raw === "LAST_VISIT" ? raw : "NEWEST";

/** The API's zero. Compared as text: no money is parsed here. */
const ZERO = "0.00";

export default function PatientsPage() {
  const { can } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const phone = useMediaQuery(mediaQuery.mobile);

  const seesVisits = can("visit:read");
  const seesBills = can("billing:read");
  const canRegister = can("patient:create");
  /** Every record Quick Bill writes once it has a patient. */
  const canBill = can("visit:create") && can("order:create") && can("billing:create");

  const [filters, setFilters] = useUrlFilters({
    dateOfBirth: textParam,
    from: textParam,
    to: textParam,
    balance: balanceParam,
    sort: sortParam,
  });
  const { dateOfBirth, from, to } = filters;
  // A link from somebody who may read more must still open here.
  const balance = seesBills ? filters.balance : "";
  const sort = filters.sort === "LAST_VISIT" && !seesVisits ? "NEWEST" : filters.sort;

  const list = usePaginatedList<PatientListRow>(
    "patients",
    {
      dateOfBirth: dateOfBirth || undefined,
      registeredFrom: from || undefined,
      registeredTo: to || undefined,
      balance: balance || undefined,
      sort: sort === "NEWEST" ? undefined : sort,
    },
    { urlState: true },
  );
  // The search these rows answer, not the one still being typed.
  const search = useSearchParams().get("search") ?? "";

  /** What the open registration form began with, or null while it is shut. */
  const [registering, setRegistering] = useState<PatientFields | null>(null);
  /** Counted, so that Clear also closes the custom dates. */
  const [clears, setClears] = useState(0);

  if (!can("patient:read")) {
    return (
      <Alert tone="info" title="No access to patient records">
        You do not have permission to view patient records. An administrator can grant it.
      </Alert>
    );
  }

  const narrowed = dateOfBirth !== "" || from !== "" || to !== "" || balance !== "";

  function clearFilters(): void {
    setClears((count) => count + 1);
    list.setSearch("");
    setFilters({ dateOfBirth: "", from: "", to: "", balance: "" });
  }

  function register(): void {
    // Only for a search that found nobody. One that found people is as often
    // half a name.
    const foundNobody = !list.loading && !list.error && list.rows.length === 0;
    setRegistering(foundNobody ? registerFromSearch(list.search, dateOfBirth) : {});
  }

  const columns: Column<PatientListRow>[] = [
    {
      key: "patientCode",
      header: "Patient ID",
      render: (row) => (
        <Link
          href={`/patients/${row.id}`}
          className="font-mono text-small whitespace-nowrap text-primary hover:underline"
        >
          {row.patientCode}
        </Link>
      ),
    },
    { key: "name", header: "Name", render: (row) => <PatientLink patient={row} /> },
    { key: "ageSex", header: "Age / Sex", render: (row) => <AgeSex patient={row} /> },
    {
      key: "phone",
      header: "Phone",
      render: (row) => (
        <span className="text-small whitespace-nowrap text-ink-secondary" data-numeric>
          {row.phone === null ? "—" : formatPhone(row.phone)}
        </span>
      ),
    },
    ...(seesVisits
      ? [
          {
            key: "lastVisit",
            header: "Last visit",
            render: (row: PatientListRow) => <LastVisit at={row.lastVisitAt} />,
          },
        ]
      : []),
    ...(seesBills
      ? [
          {
            key: "due",
            header: "Due",
            numeric: true,
            render: (row: PatientListRow) => <Due amount={row.dueAmount} />,
          },
        ]
      : []),
    ...(canBill
      ? [
          {
            key: "actions",
            header: "Actions",
            width: "96px",
            render: (row: PatientListRow) => (
              <IconLink
                href={billHref(row)}
                label="New bill"
                icon={<FilePlus2 aria-hidden="true" className="size-4" />}
              />
            ),
          },
        ]
      : []),
  ];

  const emptyState = (
    <EmptyState
      icon={<Users aria-hidden="true" className="size-5" />}
      title={
        search !== ""
          ? "No patient matches that search."
          : narrowed
            ? "No patients match these filters."
            : "No patients registered yet."
      }
      description={
        search !== "" ? "Check the spelling, or register them if they are new." : undefined
      }
      action={
        <span className="flex flex-wrap items-center justify-center gap-sm">
          {narrowed ? (
            <Button type="button" onClick={clearFilters}>
              Clear filters
            </Button>
          ) : null}
          {canRegister && (search !== "" || !narrowed || dateOfBirth !== "") ? (
            <Button type="button" variant="primary" onClick={register}>
              {search !== "" || narrowed ? "Register a new patient" : "Register the first one"}
            </Button>
          ) : null}
        </span>
      }
    />
  );

  return (
    <div className="flex flex-col gap-lg">
      <PageHeader
        title="Patients"
        description="Search first, so nobody is registered twice."
        action={
          canRegister ? (
            <Button
              type="button"
              variant="primary"
              icon={<UserPlus aria-hidden="true" className="size-4" />}
              onClick={register}
            >
              Register patient
            </Button>
          ) : undefined
        }
      />

      <FilterCard onClear={narrowed ? clearFilters : undefined}>
        <FilterSearch
          label="Search patients"
          placeholder="Name, phone, patient ID or email"
          autoFocus
          // Its own line until all five boxes fit on one.
          className="max-[1279px]:basis-full"
          value={list.search}
          onChange={(event) => list.setSearch(event.target.value)}
          onClear={() => list.setSearch("")}
        />
        <FilterDate
          label="Date of birth"
          value={dateOfBirth}
          max={todayIso()}
          onChange={(event) => setFilters({ dateOfBirth: event.target.value })}
        />
        <FilterDateRange
          key={clears}
          label="Registered"
          from={from}
          to={to}
          active={from !== "" || to !== ""}
          onChange={setFilters}
        />
        {seesBills ? (
          <FilterSelect
            label="Balance"
            icon={<IndianRupee className="size-3.5" />}
            active={balance !== ""}
            value={balance}
            onChange={(event) => setFilters({ balance: event.target.value })}
          >
            <option value="">Any</option>
            <option value="OUTSTANDING">Has due</option>
          </FilterSelect>
        ) : null}
        <FilterSelect
          label="Sort by"
          icon={<ArrowUpDown className="size-3.5" />}
          // It orders the list and narrows nothing, so it is never outlined
          // and Clear leaves it alone.
          active={false}
          value={sort}
          onChange={(event) => setFilters({ sort: event.target.value })}
        >
          <option value="NEWEST">Newest first</option>
          <option value="NAME">Name A–Z</option>
          {seesVisits ? <option value="LAST_VISIT">Last visit</option> : null}
        </FilterSelect>
      </FilterCard>

      {list.error ? (
        // In place of the list, never above it: an empty table under an error
        // reads as nobody registered, and invites a second registration.
        <Alert
          tone="error"
          title="Could not load the patients"
          action={
            <Button type="button" size="sm" onClick={list.reload}>
              Try again
            </Button>
          }
        >
          {list.error}
        </Alert>
      ) : (
        <>
          {phone ? (
            list.loading ? (
              <TableSkeleton columns={2} label="Loading patients" />
            ) : list.rows.length === 0 ? (
              <div className="rounded-xl border border-border bg-surface px-lg py-huge">
                {emptyState}
              </div>
            ) : (
              <ul aria-label="Patients" className="flex flex-col gap-md">
                {list.rows.map((row) => (
                  <PatientCard key={row.id} patient={row} canBill={canBill} />
                ))}
              </ul>
            )
          ) : (
            <DataTable
              columns={columns}
              rows={list.rows}
              rowKey={(row) => row.id}
              rowHref={(row) => `/patients/${row.id}`}
              caption="Patients registered at this laboratory"
              loading={list.loading}
              loadingLabel="Loading patients"
              emptyState={emptyState}
            />
          )}

          <Pagination
            page={list.meta.page ?? 1}
            pageSize={list.meta.pageSize ?? 25}
            total={list.meta.total ?? 0}
            onPageChange={list.setPage}
          />
        </>
      )}

      {registering ? (
        <PatientForm
          open
          patient={null}
          known={registering}
          onClose={() => setRegistering(null)}
          onSaved={(patient) => {
            setRegistering(null);
            toast.success("Patient registered", `${patientName(patient)} · ${patient.patientCode}`);
            // Straight to the new patient: registration is almost always the
            // first step of creating their visit (docs/DESIGN.md §78).
            router.push(`/patients/${patient.id}`);
          }}
        />
      ) : null}
    </div>
  );
}

const billHref = (patient: PatientListRow) => `${QUICK_BILL_HREF}?patient=${patient.id}`;

/** The birth date is on the title, when somebody gave one. */
function AgeSex({ patient }: { patient: PatientListRow }) {
  const born = knownBirthDate(patient);
  return (
    <span
      className="text-small whitespace-nowrap text-ink-secondary"
      data-numeric
      title={born === null ? "No date of birth recorded" : `Born ${formatDate(born)}`}
    >
      {ageSex(patient)}
    </span>
  );
}

function LastVisit({ at }: { at: string | null | undefined }) {
  return at ? (
    <span
      className="text-small whitespace-nowrap text-ink-secondary"
      data-numeric
      title={formatDateTime(at)}
    >
      {formatShortDate(at)}
    </span>
  ) : (
    <span className="text-small text-ink-muted" title="No visit at the branches you work in">
      Never
    </span>
  );
}

function Due({ amount }: { amount: string | undefined }) {
  return amount === undefined || amount === ZERO ? (
    <span className="text-ink-muted">—</span>
  ) : (
    <span className="font-medium whitespace-nowrap text-amount-due">{formatMoney(amount)}</span>
  );
}

/** One patient on a phone, where the table runs off the side. */
function PatientCard({ patient, canBill }: { patient: PatientListRow; canBill: boolean }) {
  const owes = patient.dueAmount !== undefined && patient.dueAmount !== ZERO;
  const facts: { label: string; value: ReactNode }[] = [
    ...(patient.lastVisitAt === undefined
      ? []
      : [{ label: "Last visit", value: <LastVisit at={patient.lastVisitAt} /> }]),
    ...(owes ? [{ label: "Due", value: <Due amount={patient.dueAmount} /> }] : []),
  ];

  return (
    <li className="flex flex-col gap-md rounded-xl border border-border bg-surface p-lg">
      <div className="flex items-start justify-between gap-md">
        <span className="flex min-w-0 flex-col gap-xs">
          <Link href={`/patients/${patient.id}`} className="font-semibold break-words text-ink">
            {patientName(patient)}
          </Link>
          <span className="font-mono text-caption text-ink-muted">{patient.patientCode}</span>
        </span>
        <AgeSex patient={patient} />
      </div>
      {facts.length > 0 ? (
        <dl className="flex flex-wrap gap-x-xl gap-y-xs text-small">
          {facts.map((fact) => (
            <div key={fact.label} className="flex gap-xs">
              <dt className="text-ink-muted">{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {patient.phone !== null || canBill ? (
        <div className="flex flex-wrap items-center justify-between gap-md border-t border-border pt-md">
          {patient.phone === null ? (
            <span className="text-small text-ink-muted">No phone</span>
          ) : (
            <a
              href={`tel:${patient.phone.replace(/[^\d+]/g, "")}`}
              className="py-xs text-small text-primary"
              data-numeric
            >
              {formatPhone(patient.phone)}
            </a>
          )}
          {canBill ? (
            <Link href={billHref(patient)} className={ROW_ACTION}>
              New bill
            </Link>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
