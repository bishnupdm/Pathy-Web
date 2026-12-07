"use client";

import { use, useCallback, useEffect, useState } from "react";
import { FlaskConical, Plus } from "lucide-react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatDecimal } from "@/lib/format";
import { useToast } from "@/lib/use-toast";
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

interface TestDetail {
  id: string;
  name: string;
  code: string;
  status: "ACTIVE" | "INACTIVE";
  price: string;
  resultType: "QUANTITATIVE" | "MICROBIOLOGY" | "NARRATIVE";
  method: string | null;
  parameters: TestParameter[];
}

const RESULT_TYPE_LABEL: Record<TestDetail["resultType"], string> = {
  QUANTITATIVE: "Quantitative",
  MICROBIOLOGY: "Microbiology",
  NARRATIVE: "Narrative",
};

const DATA_TYPE_LABEL: Record<TestParameter["dataType"], string> = {
  NUMERIC: "Numeric",
  TEXT: "Text",
  OPTION: "Option",
  BOOLEAN: "Boolean",
};

type Tab = "parameters" | "templates";

/**
 * A test's parameters, their options and their reference ranges —
 * docs/UI_IMPLEMENTATION_PLAN.md §F.20, §F.21.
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
 * so plainly — "Save" would imply otherwise — and the superseded versions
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

  const [test, setTest] = useState<TestDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("parameters");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [addingParameter, setAddingParameter] = useState(false);
  const [rangeFor, setRangeFor] = useState<TestParameter | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** Bumped to refetch after a mutation. */
  const [refreshToken, setRefreshToken] = useState(0);

  const reload = useCallback(() => setRefreshToken((token) => token + 1), []);

  /**
   * Fetched directly in the effect, with state touched only once it
   * resolves — a synchronous loading flag here would cascade a render
   * before the request began. `active` discards a response that arrives
   * after the component moved on.
   */
  useEffect(() => {
    const controller = new AbortController();

    apiData<TestDetail>(`/api/v1/tests/${testId}`, { signal: controller.signal })
      .then((detail) => {
        if (controller.signal.aborted) return;
        setTest(detail);
        setError(null);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof ApiError ? caught.message : "Could not load this test.");
        setLoading(false);
      });

    return () => controller.abort();
  }, [testId, refreshToken]);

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
      reload();
      toast.success(done);
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <DetailSkeleton label="Loading the test" />;

  if (error) {
    return (
      <Alert tone="error" title="Test not available">
        {error}
      </Alert>
    );
  }

  if (!test) return null;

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
        meta={
          <>
            <span className="font-mono">{test.code}</span>
            <span>{RESULT_TYPE_LABEL[test.resultType]}</span>
            {test.method ? <span>{test.method}</span> : null}
          </>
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

      <Tabs<Tab>
        label="Test configuration"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "parameters", label: "Parameters", count: test.parameters.length },
          { value: "templates", label: "Templates" },
        ]}
      />

      {tab === "parameters" ? (
        <TabPanel>
          {test.parameters.length === 0 ? (
            <Surface level="outline" className="px-xxl py-huge">
              <EmptyState
                icon={<FlaskConical aria-hidden="true" className="size-5" />}
                title="This test has no parameters yet."
                description={
                  test.resultType === "QUANTITATIVE"
                    ? "Until one exists there is nothing to enter a result against."
                    : `A ${RESULT_TYPE_LABEL[test.resultType].toLowerCase()} test reports without parameters, so this may be deliberate.`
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
                  // Remounted per parameter, so the fetched history and the
                  // disclosure state start fresh without an effect writing
                  // them back — which the React Compiler lint rejects, and
                  // rightly: it is a cascading render.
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
            hint="Referenced by a formula in brackets — [ALB]."
            value={form.code ?? ""}
            onChange={(event) => setForm({ ...form, code: event.target.value })}
          />
          <SelectField
            label="Data type"
            hint="OPTION parameters take a fixed list of allowed values."
            value={form.dataType ?? "NUMERIC"}
            onChange={(event) => setForm({ ...form, dataType: event.target.value })}
          >
            <option value="NUMERIC">Numeric</option>
            <option value="TEXT">Text</option>
            <option value="OPTION">Option</option>
            <option value="BOOLEAN">Boolean</option>
          </SelectField>
          <TextField
            label="Unit"
            hint="For example mg/dL. Leave empty for text and boolean parameters."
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
                Derived rather than measured — an A:G ratio, LDL, eGFR. It is never keyed in.
              </span>
            </span>
          </label>

          {form.isCalculated === "true" ? (
            <TextField
              label="Formula"
              required
              hint="Reference other parameters of this test by code in brackets — ([ALB] / ([TP] - [ALB]))."
              value={form.formula ?? ""}
              onChange={(event) => setForm({ ...form, formula: event.target.value })}
            />
          ) : null}
        </form>
      </Drawer>

      <Drawer
        open={rangeFor !== null}
        title={rangeFor ? `Publish range — ${rangeFor.name}` : ""}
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
              loadingLabel="Publishing…"
            >
              Publish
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
              "Reference range published",
            )
          }
          className="flex flex-col gap-lg"
        >
          <Alert tone="info">
            Publishing supersedes the current range for this group. The previous range is kept so
            existing results keep the interpretation they were given.
          </Alert>

          {formError ? <Alert tone="error">{formError}</Alert> : null}

          <SelectField
            label="Applies to"
            value={form.gender ?? "ANY"}
            onChange={(event) => setForm({ ...form, gender: event.target.value })}
          >
            <option value="ANY">All patients</option>
            <option value="MALE">Male</option>
            <option value="FEMALE">Female</option>
            <option value="OTHER">Other</option>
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
  const [history, setHistory] = useState<ReferenceRange[] | null>(null);
  const [showSuperseded, setShowSuperseded] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    apiData<ReferenceRange[]>(
      `/api/v1/tests/${testId}/parameters/${parameter.id}/reference-ranges`,
      { query: { history: "true" }, signal: controller.signal },
    )
      .then((rows) => {
        if (!controller.signal.aborted) setHistory(rows);
      })
      // A failure leaves the in-force ranges from the test payload on
      // screen. The history is context; the current ranges are the answer.
      .catch(() => undefined);

    return () => controller.abort();
  }, [testId, parameter.id]);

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
            Publish reference range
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
          Computed as <code className="font-mono text-ink">{parameter.formula}</code> — never keyed
          in. Evaluated by the database, so the arithmetic is exact.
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
          A {DATA_TYPE_LABEL[parameter.dataType].toLowerCase()} parameter has no numeric band, so
          nothing is flagged against it.
        </p>
      ) : inForce.length === 0 ? (
        <Alert tone="warning">
          No reference range in force. Results for this parameter will have no normal band to
          compare against, and nothing will be flagged.
        </Alert>
      ) : (
        <div className="flex flex-col gap-md">
          <RangeTable label={`Reference ranges in force for ${parameter.name}`} ranges={inForce} />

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
                  ? "Hide superseded ranges"
                  : `Show ${String(superseded.length)} superseded ${superseded.length === 1 ? "range" : "ranges"}`}
              </Button>

              {showSuperseded ? (
                <RangeTable
                  label={`Superseded reference ranges for ${parameter.name}`}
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
              {superseded ? "In force" : "Since"}
            </th>
          </tr>
        </thead>
        <tbody>
          {ranges.map((range) => (
            <tr key={range.id} className="border-t border-border">
              <td className={`py-sm ${superseded ? "text-ink-muted" : "text-ink-secondary"}`}>
                {range.gender === "ANY" ? "All patients" : range.gender}
                {range.ageMin !== null || range.ageMax !== null
                  ? ` · ${String(range.ageMin ?? 0)}–${String(range.ageMax ?? "∞")} ${range.ageUnit.toLowerCase()}s`
                  : ""}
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
