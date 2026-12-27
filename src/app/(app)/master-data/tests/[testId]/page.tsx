"use client";

import { use, useState } from "react";
import { FlaskConical, Plus } from "lucide-react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatDecimal } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { useToast } from "@/lib/use-toast";
import { useUrlFilter } from "@/lib/use-url-filter";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DescriptionList, Fact } from "@/components/ui/description-list";
import { Drawer } from "@/components/ui/drawer";
import { EmptyState } from "@/components/ui/data-table";
import { SelectField, TextField } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { TabPanel, Tabs } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/status-badge";
import { oneOf } from "@/features/business/period";
import { RetireDialog } from "@/features/master-data/retire-dialog";
import { TestDetails } from "@/features/master-data/test-details";
import { RESULT_TYPE_LABEL } from "@/features/master-data/test-record";
import type { TestRecord } from "@/features/master-data/test-record";
import { TestTemplates } from "@/features/master-data/test-templates";

interface ReferenceRange {
  id: string;
  gender: string;
  ageMin: number | null;
  ageMax: number | null;
  ageUnit: string;
  lowValue: string | null;
  highValue: string | null;
  criticalLow: string | null;
  criticalHigh: string | null;
  version: number;
  effectiveFrom: string;
  effectiveTo: string | null;
}

interface ParameterOption {
  id: string;
  value: string;
  label: string | null;
}

interface TestParameter {
  id: string;
  name: string;
  code: string;
  dataType: "NUMERIC" | "TEXT" | "OPTION" | "BOOLEAN";
  unit: string | null;
  displayOrder: number;
  isCalculated: boolean;
  formula: string | null;
  options: ParameterOption[];
  referenceRanges: ReferenceRange[];
}

interface TestDetail extends TestRecord {
  parameters: TestParameter[];
}

const DATA_TYPE_LABEL: Record<TestParameter["dataType"], string> = {
  NUMERIC: "Number",
  TEXT: "Text",
  OPTION: "Choice from a list",
  BOOLEAN: "Yes or no",
};

const GROUP_LABEL: Record<string, string> = {
  ANY: "All patients",
  MALE: "Male",
  FEMALE: "Female",
  OTHER: "Other",
};

/** `" · 18 years and over"`, or nothing where every age is meant. */
function agesOf({ ageMin, ageMax, ageUnit }: ReferenceRange): string {
  const unit = `${ageUnit.toLowerCase()}s`;
  if (ageMax !== null) return ` · ${String(ageMin ?? 0)}–${String(ageMax)} ${unit}`;
  return ageMin === null ? "" : ` · ${String(ageMin)} ${unit} and over`;
}

/** On the address, and Back still leaves the test in one press. */
const tabOf = oneOf("details", "parameters", "templates");
type Tab = ReturnType<typeof tabOf>;

/**
 * Everything about one test: its own facts, its parameters with their normal
 * ranges, and its wording — docs/UI_IMPLEMENTATION_PLAN.md §F.20, §F.21, §BE.
 *
 * ## A list and a detail, not a stack
 *
 * A twelve-parameter panel used to be twelve stacked cards, each with its
 * own range table, and finding one meant scrolling past the rest. The
 * parameters are a list on the left and the selected one is read on the
 * right; below the wide breakpoint the two stack, which is the same
 * information in the order a narrow screen can take it.
 *
 * ## Reference ranges are versioned, never edited
 *
 * Publishing a revision supersedes the current range and keeps the old one,
 * so a result reported last year can still be reprinted with the
 * interpretation it was given (docs/DATABASE.md §13, §43). The screen says
 * so plainly — "Save" would imply otherwise — and the earlier ones
 * are available behind a disclosure rather than hidden, because "when did
 * this change" is the question an audit asks.
 *
 * **Which range applied to a given result is never decided here.**
 * `ReferenceRangesService.resolveForParameters` is the only resolver, and
 * the result screen renders what it returned (AGENTS.md).
 */
export default function TestDetailPage({ params }: { params: Promise<{ testId: string }> }) {
  const { testId } = use(params);
  const { can } = useAuth();
  const toast = useToast();
  const canManage = can("masterdata:manage");

  const {
    data: test,
    error,
    loading,
  } = useApi<TestDetail>(can("masterdata:read") ? `/api/v1/tests/${testId}` : null);
  const [tab, setTab] = useUrlFilter<Tab>("tab", tabOf, { history: "replace" });
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [addingParameter, setAddingParameter] = useState(false);
  const [rangeFor, setRangeFor] = useState<TestParameter | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [retiring, setRetiring] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  async function setStatus(status: TestRecord["status"], done: string): Promise<void> {
    setSaving(true);
    setStatusError(null);
    try {
      await apiData(`/api/v1/tests/${testId}/status`, { method: "PUT", body: { status } });
      setRetiring(false);
      toast.success(done);
    } catch (caught) {
      setStatusError(
        caught instanceof ApiError
          ? caught.message
          : "Could not change this test. Check the connection and try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  /**
   * `booleans` names fields the form holds as strings but the API expects
   * as booleans. The server's ValidationPipe runs with implicit conversion
   * off on purpose — "0" quietly becoming `false` is worse than a rejected
   * request — so the conversion is made here, deliberately.
   */
  async function submit(
    event: React.FormEvent,
    path: string,
    done: string,
    booleans: readonly string[] = [],
  ) {
    event.preventDefault();
    setSaving(true);
    setFormError(null);

    const body: Record<string, string | boolean> = Object.fromEntries(
      Object.entries(form).filter(([, v]) => v.trim() !== ""),
    );
    for (const field of booleans) body[field] = form[field] === "true";

    try {
      await apiData(path, { method: "POST", body });
      setAddingParameter(false);
      setRangeFor(null);
      setForm({});
      toast.success(done);
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <DetailSkeleton label="Loading the test" />;

  if (!test) {
    return (
      <Alert tone="error" title="Test not available">
        {error instanceof ApiError
          ? error.message
          : can("masterdata:read")
            ? "Could not load this test."
            : "You do not have permission to view it. An administrator can grant it."}
      </Alert>
    );
  }

  /**
   * The parameter being read.
   *
   * Derived rather than stored, so a reload after publishing a range keeps
   * the selection without an effect writing it back — and a parameter that
   * has gone falls back to the first instead of leaving a blank panel.
   */
  const selected =
    test.parameters.find((parameter) => parameter.id === selectedId) ?? test.parameters[0] ?? null;

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        crumbs={[{ label: "Tests", href: "/master-data/tests" }, { label: test.name }]}
        title={test.name}
        status={
          <StatusBadge tone={test.status === "ACTIVE" ? "completed" : "neutral"}>
            {test.status === "ACTIVE" ? "Active" : "Retired"}
          </StatusBadge>
        }
        meta={<span className="font-mono">{test.code}</span>}
        secondaryAction={
          canManage ? (
            <Button
              type="button"
              disabled={saving}
              // Retiring asks first; undoing it needs no ceremony.
              onClick={() =>
                test.status === "ACTIVE"
                  ? setRetiring(true)
                  : void setStatus("ACTIVE", `${test.name} reinstated`)
              }
            >
              {test.status === "ACTIVE" ? "Retire" : "Reinstate"}
            </Button>
          ) : undefined
        }
        action={
          canManage && tab === "parameters" ? (
            <Button
              type="button"
              variant="primary"
              icon={<Plus aria-hidden="true" className="size-4" />}
              onClick={() => {
                setForm({ dataType: "NUMERIC" });
                setFormError(null);
                setAddingParameter(true);
              }}
            >
              Add parameter
            </Button>
          ) : undefined
        }
      />

      {statusError && !retiring ? <Alert tone="error">{statusError}</Alert> : null}

      <Tabs<Tab>
        label="About this test"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "details", label: "Details" },
          { value: "parameters", label: "Parameters", count: test.parameters.length },
          { value: "templates", label: "Templates" },
        ]}
      />

      {tab === "details" ? (
        <TabPanel>
          <TestDetails test={test} canManage={canManage} />
        </TabPanel>
      ) : tab === "parameters" ? (
        <TabPanel>
          {test.parameters.length === 0 ? (
            <Surface level="outline" className="px-xxl py-huge">
              <EmptyState
                icon={<FlaskConical aria-hidden="true" className="size-5" />}
                title="This test has no parameters yet."
                description={
                  test.resultType === "QUANTITATIVE"
                    ? "Add one for each value you report, such as Haemoglobin."
                    : `Its result type is ${RESULT_TYPE_LABEL[test.resultType]}, which needs none.`
                }
              />
            </Surface>
          ) : (
            <div className="grid gap-lg wide:grid-cols-[280px_1fr]">
              <ParameterList
                parameters={test.parameters}
                selectedId={selected?.id ?? null}
                onSelect={setSelectedId}
              />

              {selected ? (
                <ParameterDetail
                  // Remounted per parameter, so the disclosure starts closed.
                  key={selected.id}
                  testId={testId}
                  parameter={selected}
                  canManage={canManage}
                  onPublish={() => {
                    setForm({ gender: "ANY", ageUnit: "YEAR" });
                    setFormError(null);
                    setRangeFor(selected);
                  }}
                />
              ) : null}
            </div>
          )}
        </TabPanel>
      ) : (
        <TabPanel>
          <TestTemplates testId={testId} canManage={canManage} />
        </TabPanel>
      )}

      <RetireDialog
        name={retiring ? test.name : null}
        busy={saving}
        error={statusError}
        onConfirm={() => void setStatus("INACTIVE", `${test.name} retired`)}
        onClose={() => {
          setRetiring(false);
          setStatusError(null);
        }}
      />

      <Drawer
        open={addingParameter}
        title="Add parameter"
        onClose={() => setAddingParameter(false)}
        footer={
          <>
            <Button type="button" onClick={() => setAddingParameter(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="parameter-form"
              variant="primary"
              loading={saving}
              loadingLabel="Saving…"
            >
              Add parameter
            </Button>
          </>
        }
      >
        <form
          id="parameter-form"
          noValidate
          onSubmit={(event) =>
            void submit(event, `/api/v1/tests/${testId}/parameters`, "Parameter added", [
              "isCalculated",
            ])
          }
          className="flex flex-col gap-lg"
        >
          {formError ? <Alert tone="error">{formError}</Alert> : null}

          <TextField
            label="Name"
            required
            value={form.name ?? ""}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />
          <TextField
            label="Code"
            required
            hint="A short name of your own, such as HGB. A formula uses it."
            value={form.code ?? ""}
            onChange={(event) => setForm({ ...form, code: event.target.value })}
          />
          <SelectField
            label="What is typed in"
            value={form.dataType ?? "NUMERIC"}
            onChange={(event) => setForm({ ...form, dataType: event.target.value })}
          >
            <option value="NUMERIC">{DATA_TYPE_LABEL.NUMERIC}</option>
            <option value="TEXT">{DATA_TYPE_LABEL.TEXT}</option>
            <option value="OPTION">{DATA_TYPE_LABEL.OPTION}</option>
            <option value="BOOLEAN">{DATA_TYPE_LABEL.BOOLEAN}</option>
          </SelectField>
          <TextField
            label="Unit"
            hint="Such as mg/dL. Leave it empty if there is none."
            value={form.unit ?? ""}
            onChange={(event) => setForm({ ...form, unit: event.target.value })}
          />

          <label className="flex items-start gap-sm rounded-md border border-border px-md py-sm">
            <input
              type="checkbox"
              checked={form.isCalculated === "true"}
              onChange={(event) =>
                setForm({
                  ...form,
                  isCalculated: event.target.checked ? "true" : "",
                  // A calculated parameter is arithmetic, so it can only be
                  // numeric — the database enforces the same rule.
                  dataType: event.target.checked ? "NUMERIC" : (form.dataType ?? "NUMERIC"),
                  // Unchecking hides the field but left the typed formula in
                  // state, where `submit` still sends it as non-empty — the
                  // server then refuses a formula on a non-calculated
                  // parameter. Clearing it here is what makes unchecking undo
                  // checking.
                  formula: event.target.checked ? (form.formula ?? "") : "",
                })
              }
              className="mt-xs size-4 shrink-0 accent-primary"
            />
            <span>
              <span className="text-body text-ink">Calculated from other parameters</span>
              <span className="mt-xs block text-caption text-ink-muted">
                Worked out for you, such as LDL or an A:G ratio. Nobody types it in.
              </span>
            </span>
          </label>

          {form.isCalculated === "true" ? (
            <TextField
              label="Formula"
              required
              hint="Write each parameter's code in square brackets, such as [ALB] / ([TP] - [ALB])."
              value={form.formula ?? ""}
              onChange={(event) => setForm({ ...form, formula: event.target.value })}
            />
          ) : null}
        </form>
      </Drawer>

      <Drawer
        open={rangeFor !== null}
        title={rangeFor ? `Set normal range: ${rangeFor.name}` : ""}
        onClose={() => setRangeFor(null)}
        footer={
          <>
            <Button type="button" onClick={() => setRangeFor(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="range-form"
              variant="primary"
              loading={saving}
              loadingLabel="Setting…"
            >
              Set normal range
            </Button>
          </>
        }
      >
        <form
          id="range-form"
          noValidate
          onSubmit={(event) =>
            void submit(
              event,
              `/api/v1/tests/${testId}/parameters/${rangeFor?.id ?? ""}/reference-ranges`,
              "Normal range set",
            )
          }
          className="flex flex-col gap-lg"
        >
          <Alert tone="info">
            This replaces the normal range this group has now. The old one is kept, so earlier
            results still show the range they were read against.
          </Alert>

          {formError ? <Alert tone="error">{formError}</Alert> : null}

          <SelectField
            label="Applies to"
            value={form.gender ?? "ANY"}
            onChange={(event) => setForm({ ...form, gender: event.target.value })}
          >
            <option value="ANY">{GROUP_LABEL.ANY}</option>
            <option value="MALE">{GROUP_LABEL.MALE}</option>
            <option value="FEMALE">{GROUP_LABEL.FEMALE}</option>
            <option value="OTHER">{GROUP_LABEL.OTHER}</option>
          </SelectField>

          <div className="grid grid-cols-2 gap-md">
            <TextField
              label="Age from"
              type="number"
              value={form.ageMin ?? ""}
              onChange={(event) => setForm({ ...form, ageMin: event.target.value })}
            />
            <TextField
              label="Age to"
              type="number"
              value={form.ageMax ?? ""}
              onChange={(event) => setForm({ ...form, ageMax: event.target.value })}
            />
          </div>

          <SelectField
            label="Age unit"
            value={form.ageUnit ?? "YEAR"}
            onChange={(event) => setForm({ ...form, ageUnit: event.target.value })}
          >
            <option value="YEAR">Years</option>
            <option value="MONTH">Months</option>
            <option value="DAY">Days</option>
          </SelectField>

          <div className="grid grid-cols-2 gap-md">
            <TextField
              label="Normal low"
              value={form.lowValue ?? ""}
              onChange={(event) => setForm({ ...form, lowValue: event.target.value })}
            />
            <TextField
              label="Normal high"
              value={form.highValue ?? ""}
              onChange={(event) => setForm({ ...form, highValue: event.target.value })}
            />
          </div>

          <div className="grid grid-cols-2 gap-md">
            <TextField
              label="Critical low"
              hint="Needs urgent attention"
              value={form.criticalLow ?? ""}
              onChange={(event) => setForm({ ...form, criticalLow: event.target.value })}
            />
            <TextField
              label="Critical high"
              hint="Needs urgent attention"
              value={form.criticalHigh ?? ""}
              onChange={(event) => setForm({ ...form, criticalHigh: event.target.value })}
            />
          </div>
        </form>
      </Drawer>
    </div>
  );
}

/**
 * The parameters, in the order a report prints them.
 *
 * Buttons rather than links: this selects a panel beside the list, not a
 * place to navigate to. `aria-current` is what tells a screen reader which
 * one is being read.
 */
function ParameterList({
  parameters,
  selectedId,
  onSelect,
}: {
  parameters: readonly TestParameter[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <Surface level="outline" as="nav" aria-label="Parameters" className="overflow-hidden">
      <ul className="flex flex-col divide-y divide-border">
        {parameters.map((parameter) => {
          const current = parameter.id === selectedId;

          return (
            <li key={parameter.id}>
              <button
                type="button"
                aria-current={current ? "true" : undefined}
                onClick={() => onSelect(parameter.id)}
                className={
                  "flex w-full flex-col gap-xs px-lg py-md text-left transition-colors duration-fast " +
                  (current ? "bg-primary-soft" : "hover:bg-surface-subtle")
                }
              >
                <span className="flex items-center gap-sm">
                  <span
                    className={current ? "text-body font-semibold text-ink" : "text-body text-ink"}
                  >
                    {parameter.name}
                  </span>
                  <span className="font-mono text-caption text-ink-muted">{parameter.code}</span>
                </span>
                <span className="flex flex-wrap items-center gap-xs text-caption text-ink-muted">
                  <span>{DATA_TYPE_LABEL[parameter.dataType]}</span>
                  {parameter.unit ? <span>· {parameter.unit}</span> : null}
                  {parameter.isCalculated ? <span>· Calculated</span> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Surface>
  );
}

/**
 * One parameter, and the ranges a result will be read against.
 *
 * The full history is fetched for the **selected** parameter only — the
 * test payload carries the ranges in force, and `?history=true` on the
 * parameter's own route carries the superseded ones. One small request per
 * selection rather than the whole laboratory's range history up front.
 */
function ParameterDetail({
  testId,
  parameter,
  canManage,
  onPublish,
}: {
  testId: string;
  parameter: TestParameter;
  canManage: boolean;
  onPublish: () => void;
}) {
  const [showSuperseded, setShowSuperseded] = useState(false);
  // If it fails, the ranges in force are still on screen: they came with the test.
  const { data: history } = useApi<ReferenceRange[]>(
    `/api/v1/tests/${testId}/parameters/${parameter.id}/reference-ranges`,
    { query: { history: "true" } },
  );

  const inForce = parameter.referenceRanges;
  const superseded = (history ?? []).filter((range) => range.effectiveTo !== null);

  return (
    <Surface level="outline" padding="md" className="flex flex-col gap-lg">
      <div className="flex flex-wrap items-start justify-between gap-md">
        <div className="flex flex-col gap-xs">
          <h2 className="text-card-title text-ink">{parameter.name}</h2>
          <span className="flex flex-wrap items-center gap-sm">
            <StatusBadge tone="neutral" size="sm">
              {DATA_TYPE_LABEL[parameter.dataType]}
            </StatusBadge>
            {parameter.isCalculated ? (
              <StatusBadge tone="processing" size="sm">
                Calculated
              </StatusBadge>
            ) : null}
          </span>
        </div>

        {canManage && parameter.dataType === "NUMERIC" ? (
          <Button type="button" onClick={onPublish}>
            Set normal range
          </Button>
        ) : null}
      </div>

      <DescriptionList columns={3}>
        <Fact label="Code" mono>
          {parameter.code}
        </Fact>
        <Fact label="Unit">{parameter.unit}</Fact>
        <Fact label="Prints at position" numeric>
          {parameter.displayOrder}
        </Fact>
      </DescriptionList>

      {parameter.isCalculated && parameter.formula ? (
        <p className="text-small text-ink-secondary">
          Worked out as <code className="font-mono text-ink">{parameter.formula}</code>. Nobody
          types it in.
        </p>
      ) : null}

      {parameter.dataType === "OPTION" ? (
        <div className="flex flex-wrap items-center gap-sm">
          <span className="text-label text-ink-muted">Allowed values</span>
          {parameter.options.length === 0 ? (
            <span className="text-small text-ink-secondary">None configured</span>
          ) : (
            parameter.options.map((option) => (
              <StatusBadge key={option.id} tone="neutral" size="sm">
                {option.label ?? option.value}
              </StatusBadge>
            ))
          )}
        </div>
      ) : parameter.dataType !== "NUMERIC" ? (
        <p className="text-small text-ink-secondary">
          Only a number has a normal range, so nothing is marked high or low here.
        </p>
      ) : inForce.length === 0 ? (
        <Alert tone="warning">
          No normal range yet. Results for this parameter will not be marked high or low.
        </Alert>
      ) : (
        <div className="flex flex-col gap-md">
          <RangeTable label={`Normal ranges for ${parameter.name}`} ranges={inForce} />

          {superseded.length > 0 ? (
            <div className="flex flex-col gap-sm">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="self-start"
                aria-expanded={showSuperseded}
                onClick={() => setShowSuperseded((open) => !open)}
              >
                {showSuperseded
                  ? "Hide earlier ranges"
                  : `Show ${String(superseded.length)} earlier ${superseded.length === 1 ? "range" : "ranges"}`}
              </Button>

              {showSuperseded ? (
                <RangeTable
                  label={`Earlier normal ranges for ${parameter.name}`}
                  ranges={superseded}
                  superseded
                />
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </Surface>
  );
}

/**
 * Ranges with their version — never without it.
 *
 * A range is a statement about a period, so the version and the date it
 * took effect are part of the fact rather than decoration (§F.21).
 */
function RangeTable({
  label,
  ranges,
  superseded = false,
}: {
  label: string;
  ranges: readonly ReferenceRange[];
  superseded?: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-small">
        <caption className="sr-only-label">{label}</caption>
        <thead>
          <tr className="text-left text-caption text-ink-muted">
            <th scope="col" className="pb-xs font-semibold">
              Applies to
            </th>
            <th scope="col" className="pb-xs font-semibold">
              Normal
            </th>
            <th scope="col" className="pb-xs font-semibold">
              Critical
            </th>
            <th scope="col" className="pb-xs font-semibold">
              {superseded ? "Used" : "Since"}
            </th>
          </tr>
        </thead>
        <tbody>
          {ranges.map((range) => (
            <tr key={range.id} className="border-t border-border">
              <td className={`py-sm ${superseded ? "text-ink-muted" : "text-ink-secondary"}`}>
                {GROUP_LABEL[range.gender] ?? range.gender}
                {agesOf(range)}
              </td>
              <td className={`py-sm ${superseded ? "text-ink-muted" : "text-ink"}`} data-numeric>
                {formatDecimal(range.lowValue)} to {formatDecimal(range.highValue)}
              </td>
              <td className="py-sm text-ink-secondary" data-numeric>
                {formatDecimal(range.criticalLow)} / {formatDecimal(range.criticalHigh)}
              </td>
              <td className="py-sm text-ink-muted" data-numeric>
                v{range.version} · {range.effectiveFrom.slice(0, 10)}
                {superseded && range.effectiveTo ? ` – ${range.effectiveTo.slice(0, 10)}` : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
