"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { SelectField, TextField } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/status-badge";
import { formatDecimal } from "@/lib/format";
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

/**
 * A test's parameters, their options and their reference ranges.
 *
 * Reference ranges are shown with their version because they are never
 * edited: publishing a revision supersedes the current range and keeps the
 * old one, so a result reported last year can still be reprinted with the
 * interpretation it was given (docs/DATABASE.md §13, §43). The UI says so
 * plainly, because "Save" would imply otherwise.
 */
export default function TestDetailPage({ params }: { params: Promise<{ testId: string }> }) {
  const { testId } = use(params);
  const { can } = useAuth();
  const canManage = can("masterdata:manage");

  const [test, setTest] = useState<TestDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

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
    let active = true;

    apiData<TestDetail>(`/api/v1/tests/${testId}`)
      .then((detail) => {
        if (!active) return;
        setTest(detail);
        setError(null);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setError(caught instanceof ApiError ? caught.message : "Could not load this test.");
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [testId, refreshToken]);

  /**
   * `booleans` names fields the form holds as strings but the API expects
   * as booleans. The server's ValidationPipe runs with implicit conversion
   * off on purpose — "0" quietly becoming `false` is worse than a rejected
   * request — so the conversion is made here, deliberately.
   */
  async function submit(event: React.FormEvent, path: string, booleans: readonly string[] = []) {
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
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="text-body text-ink-muted">Loading…</p>;
  if (error) {
    return (
      <p role="alert" className="rounded-sm bg-error-soft px-md py-sm text-small text-error">
        {error}
      </p>
    );
  }
  if (!test) return null;

  return (
    <div className="flex flex-col gap-xl">
      <div>
        <Link href="/master-data/tests" className="text-small text-primary hover:underline">
          ← Tests
        </Link>
      </div>

      <PageHeader
        title={test.name}
        description={[
          test.code,
          RESULT_TYPE_LABEL[test.resultType],
          test.method,
          `${String(test.parameters.length)} parameter(s)`,
        ]
          .filter(Boolean)
          .join(" · ")}
        action={
          canManage ? (
            <Button
              type="button"
              variant="primary"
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

      {test.parameters.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface px-xxl py-huge text-center">
          <p className="text-body text-ink-secondary">
            This test has no parameters yet, so there is nothing to enter a result against.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-lg">
          {test.parameters.map((parameter) => (
            <section
              key={parameter.id}
              className="rounded-lg border border-border bg-surface"
              aria-labelledby={`parameter-${parameter.id}`}
            >
              <header className="flex flex-wrap items-center justify-between gap-md border-b border-border px-xl py-md">
                <div className="flex items-center gap-md">
                  <h2 id={`parameter-${parameter.id}`} className="text-card-title text-ink">
                    {parameter.name}
                  </h2>
                  <span className="font-mono text-small text-ink-muted">{parameter.code}</span>
                  <StatusBadge tone="neutral">{parameter.dataType}</StatusBadge>
                  {parameter.isCalculated ? (
                    <StatusBadge tone="processing">Calculated</StatusBadge>
                  ) : null}
                  {parameter.unit ? (
                    <span className="text-small text-ink-secondary">{parameter.unit}</span>
                  ) : null}
                </div>

                {canManage && parameter.dataType === "NUMERIC" ? (
                  <Button
                    type="button"
                    onClick={() => {
                      setForm({ gender: "ANY", ageUnit: "YEAR" });
                      setFormError(null);
                      setRangeFor(parameter);
                    }}
                  >
                    Publish reference range
                  </Button>
                ) : null}
              </header>

              <div className="flex flex-col gap-md px-xl py-lg">
                {parameter.isCalculated && parameter.formula ? (
                  <p className="text-small text-ink-secondary">
                    Computed as <code className="font-mono text-ink">{parameter.formula}</code> —
                    never keyed in. Evaluated by the database, so the arithmetic is exact.
                  </p>
                ) : null}

                {parameter.dataType === "OPTION" ? (
                  <div className="flex flex-wrap items-center gap-sm">
                    <span className="text-small text-ink-muted">Allowed values:</span>
                    {parameter.options.length === 0 ? (
                      <span className="text-small text-ink-secondary">None configured</span>
                    ) : (
                      parameter.options.map((option) => (
                        <StatusBadge key={option.id} tone="neutral">
                          {option.label ?? option.value}
                        </StatusBadge>
                      ))
                    )}
                  </div>
                ) : parameter.referenceRanges.length === 0 ? (
                  <p className="text-small text-ink-secondary">
                    No reference range in force — results will have no normal band to compare
                    against.
                  </p>
                ) : (
                  <table className="w-full border-collapse text-small">
                    <caption className="sr-only-label">
                      Reference ranges currently in force for {parameter.name}
                    </caption>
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
                          Version
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {parameter.referenceRanges.map((range) => (
                        <tr key={range.id} className="border-t border-border">
                          <td className="py-sm text-ink-secondary">
                            {range.gender === "ANY" ? "All patients" : range.gender}
                            {range.ageMin !== null || range.ageMax !== null
                              ? ` · ${String(range.ageMin ?? 0)}–${String(range.ageMax ?? "∞")} ${range.ageUnit.toLowerCase()}s`
                              : ""}
                          </td>
                          <td className="py-sm text-ink" data-numeric>
                            {formatDecimal(range.lowValue)} to {formatDecimal(range.highValue)}
                          </td>
                          <td className="py-sm text-ink-secondary" data-numeric>
                            {formatDecimal(range.criticalLow)} / {formatDecimal(range.criticalHigh)}
                          </td>
                          <td className="py-sm text-ink-muted" data-numeric>
                            v{range.version}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>
          ))}
        </div>
      )}

      <TestTemplates testId={testId} canManage={canManage} />

      <Drawer
        open={addingParameter}
        title="Add parameter"
        onClose={() => setAddingParameter(false)}
        footer={
          <>
            <Button type="button" onClick={() => setAddingParameter(false)}>
              Cancel
            </Button>
            <Button type="submit" form="parameter-form" variant="primary" disabled={saving}>
              {saving ? "Saving…" : "Add parameter"}
            </Button>
          </>
        }
      >
        <form
          id="parameter-form"
          noValidate
          onSubmit={(event) =>
            submit(event, `/api/v1/tests/${testId}/parameters`, ["isCalculated"])
          }
          className="flex flex-col gap-lg"
        >
          {formError ? (
            <p role="alert" className="rounded-sm bg-error-soft px-md py-sm text-small text-error">
              {formError}
            </p>
          ) : null}

          <TextField
            label="Name"
            required
            value={form.name ?? ""}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />
          <TextField
            label="Code"
            required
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

          <label className="flex items-start gap-sm rounded-sm border border-border px-md py-sm">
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
                })
              }
              className="mt-xs"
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
            <Button type="submit" form="range-form" variant="primary" disabled={saving}>
              {saving ? "Publishing…" : "Publish"}
            </Button>
          </>
        }
      >
        <form
          id="range-form"
          noValidate
          onSubmit={(event) =>
            submit(
              event,
              `/api/v1/tests/${testId}/parameters/${rangeFor?.id ?? ""}/reference-ranges`,
            )
          }
          className="flex flex-col gap-lg"
        >
          <p className="rounded-sm bg-info-soft px-md py-sm text-small text-info">
            Publishing supersedes the current range for this group. The previous range is kept so
            existing results keep the interpretation they were given.
          </p>

          {formError ? (
            <p role="alert" className="rounded-sm bg-error-soft px-md py-sm text-small text-error">
              {formError}
            </p>
          ) : null}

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
