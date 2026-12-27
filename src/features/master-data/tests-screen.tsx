"use client";

import { useState } from "react";
import Link from "next/link";
import { Building2, ClipboardList, ListChecks, Plus, TestTube, Upload } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { formatMoney } from "@/lib/money";
import { usePaginatedList } from "@/lib/use-paginated-list";
import { useUrlFilters } from "@/lib/use-url-filter";
import { StatusBadge } from "@/components/status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DataTable, EmptyState } from "@/components/ui/data-table";
import type { Column } from "@/components/ui/data-table";
import { FilterCard, FilterSearch, FilterSelect } from "@/components/ui/filter-card";
import { LinkButton } from "@/components/ui/link-button";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { oneOf } from "@/features/business/period";
import { NewTestDrawer } from "./new-test-drawer";
import { Problem } from "./test-problem";
import { RESULT_TYPE_LABEL, formatReportTime, hasNoPrice, lacksSpecimen } from "./test-record";
import type { TestRecord } from "./test-record";
import { useTestOptions } from "./use-test-options";
import type { ResultType } from "@/features/results/types";
import type { CatalogueOption } from "./use-catalogue-options";

const RESULT_TYPES = Object.keys(RESULT_TYPE_LABEL) as ResultType[];
const anyId = (raw: string | null) => raw ?? "";

const FILTERS = {
  show: oneOf("ACTIVE", "ATTENTION", "INACTIVE", "ALL"),
  department: anyId,
  specimen: anyId,
  type: oneOf<ResultType | "">("", ...RESULT_TYPES),
};

const choices = (options: readonly CatalogueOption[]) =>
  options.map((option) => (
    <option key={option.value} value={option.value}>
      {option.retired ? `${option.name}, retired` : option.name}
    </option>
  ));

const hrefOf = (test: TestRecord) => `/master-data/tests/${test.id}`;

/**
 * The tests a laboratory offers — docs/UI_IMPLEMENTATION_PLAN.md §BE.
 *
 * Four columns: what it is, what is collected, what it costs, how long it takes.
 * The rest is on the test's own page, which is where a row goes. A test with
 * something missing says so here, and `Needs attention` lists only those.
 */
export function TestsScreen() {
  const { can } = useAuth();
  const manages = can("masterdata:manage");
  const options = useTestOptions();
  const [{ show, department, specimen, type }, setFilters] = useUrlFilters(FILTERS);
  const [adding, setAdding] = useState(false);

  // On the address, so coming back from a test finds the same place.
  const list = usePaginatedList<TestRecord>(
    "tests",
    {
      status: show === "ATTENTION" ? "ACTIVE" : show,
      attention: show === "ATTENTION" ? "true" : undefined,
      departmentId: department || undefined,
      sampleTypeId: specimen || undefined,
      resultType: type || undefined,
    },
    { urlState: true },
  );

  if (!can("masterdata:read")) {
    return (
      <Alert tone="info" title="No access to this configuration">
        You do not have permission to view it. An administrator can grant it.
      </Alert>
    );
  }

  const { departments, sampleTypes, containers } = options.names;
  const chosen = department !== "" || specimen !== "" || type !== "";
  const narrowed = chosen || list.search !== "";

  function clear(): void {
    list.setSearch("");
    setFilters({ show: "ACTIVE", department: "", specimen: "", type: "" });
  }

  const columns: Column<TestRecord>[] = [
    {
      key: "test",
      header: "Test",
      render: (test) => {
        const from = departments.get(test.departmentId ?? "");
        return (
          <span className="flex flex-col gap-[2px]">
            <span className="flex flex-wrap items-center gap-sm">
              <Link href={hrefOf(test)} className="font-semibold text-ink hover:underline">
                {test.name}
              </Link>
              {test.status === "INACTIVE" ? (
                <StatusBadge tone="neutral" size="sm">
                  Retired
                </StatusBadge>
              ) : null}
            </span>
            <span className="text-caption text-ink-muted">
              <span className="font-mono">{test.code}</span>
              {from ? ` · ${from}` : ""}
            </span>
          </span>
        );
      },
    },
    {
      key: "specimen",
      header: "Specimen",
      render: (test) => (
        <span className="text-small text-ink-secondary">
          {!test.requiresSpecimen ? (
            "None needed"
          ) : lacksSpecimen(test) ? (
            <Problem>Choose a specimen</Problem>
          ) : (
            [sampleTypes.get(test.sampleTypeId ?? ""), containers.get(test.containerId ?? "")]
              .filter(Boolean)
              .join(", ") || "—"
          )}
        </span>
      ),
    },
    {
      key: "price",
      header: "Price",
      numeric: true,
      render: (test) => (
        <span className="text-small whitespace-nowrap text-ink">
          {hasNoPrice(test) ? <Problem>No price</Problem> : formatMoney(test.price)}
        </span>
      ),
    },
    {
      key: "time",
      header: "Report ready in",
      render: (test) => (
        <span className="text-small whitespace-nowrap text-ink-secondary">
          {test.turnaroundTime === null ? "—" : formatReportTime(test.turnaroundTime)}
        </span>
      ),
    },
  ];

  const add = manages ? (
    <Button
      type="button"
      variant="primary"
      icon={<Plus aria-hidden="true" className="size-4" />}
      onClick={() => setAdding(true)}
    >
      New test
    </Button>
  ) : undefined;

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Tests"
        description="The tests your laboratory offers. Press one to see or change it."
        secondaryAction={
          manages ? (
            <LinkButton
              href="/master-data/tests/import"
              icon={<Upload aria-hidden="true" className="size-4" />}
            >
              Bulk import
            </LinkButton>
          ) : undefined
        }
        action={add}
      />

      <FilterCard onClear={chosen || show !== "ACTIVE" ? clear : undefined}>
        <FilterSearch
          label="Search tests"
          placeholder="Name or code"
          value={list.search}
          onChange={(event) => list.setSearch(event.target.value)}
          onClear={() => list.setSearch("")}
        />
        <FilterSelect
          label="Department"
          icon={<Building2 className="size-3.5" />}
          active={department !== ""}
          value={department}
          onChange={(event) => setFilters({ department: event.target.value })}
        >
          <option value="">All</option>
          {choices(options.departments)}
        </FilterSelect>
        <FilterSelect
          label="Specimen"
          icon={<TestTube className="size-3.5" />}
          active={specimen !== ""}
          value={specimen}
          onChange={(event) => setFilters({ specimen: event.target.value })}
        >
          <option value="">All</option>
          {choices(options.sampleTypes)}
        </FilterSelect>
        <FilterSelect
          label="Result type"
          icon={<ClipboardList className="size-3.5" />}
          active={type !== ""}
          value={type}
          onChange={(event) => setFilters({ type: FILTERS.type(event.target.value) })}
        >
          <option value="">All</option>
          {RESULT_TYPES.map((value) => (
            <option key={value} value={value}>
              {RESULT_TYPE_LABEL[value]}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect
          label="Show"
          icon={<ListChecks className="size-3.5" />}
          active={show !== "ACTIVE"}
          value={show}
          onChange={(event) => setFilters({ show: FILTERS.show(event.target.value) })}
        >
          <option value="ACTIVE">Active</option>
          <option value="ATTENTION">Needs attention</option>
          <option value="INACTIVE">Retired</option>
          <option value="ALL">All</option>
        </FilterSelect>
      </FilterCard>

      {list.error ? (
        <Alert tone="error">{list.error}</Alert>
      ) : (
        <DataTable
          columns={columns}
          rows={list.rows}
          rowKey={(test) => test.id}
          caption="Tests in this laboratory"
          loading={list.loading}
          loadingLabel="Loading tests"
          density="compact"
          rowHref={hrefOf}
          emptyState={
            narrowed ? (
              <EmptyState
                title="No tests match these filters."
                action={
                  <Button type="button" size="sm" onClick={clear}>
                    Clear filters
                  </Button>
                }
              />
            ) : show === "ATTENTION" ? (
              <EmptyState title="Nothing needs attention. Every active test has a price and a specimen." />
            ) : show === "INACTIVE" ? (
              <EmptyState title="No tests have been retired." />
            ) : (
              <EmptyState
                title="No tests yet."
                description="Add them one by one, or all together with Bulk import."
                action={add}
              />
            )
          }
        />
      )}

      <Pagination
        page={list.page}
        pageSize={list.meta.pageSize ?? 25}
        total={list.meta.total ?? 0}
        onPageChange={list.setPage}
      />

      {adding ? <NewTestDrawer options={options} onClose={() => setAdding(false)} /> : null}
    </div>
  );
}
