"use client";

import { useState } from "react";

import { apiData } from "@/lib/api-client";
import { formatMoney } from "@/lib/money";
import { useToast } from "@/lib/use-toast";
import { DescriptionList, Fact } from "@/components/ui/description-list";
import { EditablePanel } from "@/components/ui/editable-panel";
import { TestFields } from "./test-fields";
import { Problem } from "./test-problem";
import {
  RESULT_TYPE_LABEL,
  bodyOf,
  formOf,
  formatReportTime,
  hasNoPrice,
  lacksSpecimen,
  problemsOf,
  reasonOf,
} from "./test-record";
import type { Problems, TestForm, TestRecord } from "./test-record";
import { useTestOptions } from "./use-test-options";

/**
 * A test's own facts, edited in place. Its name and code are in the page's head,
 * and whether it is in use is the Retire button beside them, which asks first.
 */
export function TestDetails({ test, canManage }: { test: TestRecord; canManage: boolean }) {
  const toast = useToast();
  const options = useTestOptions();
  const [form, setForm] = useState<TestForm | null>(null);
  const [problems, setProblems] = useState<Problems>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function open(draft: TestForm | null): void {
    setProblems({});
    setError(null);
    setForm(draft);
  }

  async function save(): Promise<void> {
    if (!form) return;
    const found = problemsOf(form);
    setProblems(found);
    setError(null);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      await apiData(`/api/v1/tests/${test.id}`, { method: "PATCH", body: bodyOf(form) });
      toast.success(`${form.name.trim()} saved`);
      open(null);
    } catch (caught) {
      setError(reasonOf(caught));
    } finally {
      setSaving(false);
    }
  }

  const { departments, sampleTypes, containers } = options.names;
  const nameIn = (names: ReadonlyMap<string, string>, id: string | null) =>
    id === null ? undefined : names.get(id);

  return (
    <EditablePanel
      title="Details"
      canEdit={canManage}
      editing={form !== null}
      onEdit={() => open(formOf(test))}
      onCancel={() => open(null)}
      onSave={() => void save()}
      saving={saving}
      error={error}
    >
      {form ? (
        <TestFields
          form={form}
          problems={problems}
          options={options}
          onChange={(changes) =>
            setForm((current) => (current ? { ...current, ...changes } : null))
          }
        />
      ) : (
        <div className="flex flex-col gap-lg">
          <DescriptionList columns={4}>
            <Fact label="Price">
              {hasNoPrice(test) ? (
                <Problem>No price, so it is billed at ₹0</Problem>
              ) : (
                formatMoney(test.price)
              )}
            </Fact>
            <Fact label="Department">{nameIn(departments, test.departmentId)}</Fact>
            <Fact label="Specimen type">
              {!test.requiresSpecimen ? (
                "None needed"
              ) : lacksSpecimen(test) ? (
                <Problem>Not chosen, so it cannot be ordered</Problem>
              ) : (
                nameIn(sampleTypes, test.sampleTypeId)
              )}
            </Fact>
            <Fact label="Container">{nameIn(containers, test.containerId)}</Fact>
            <Fact label="Result type">{RESULT_TYPE_LABEL[test.resultType]}</Fact>
            <Fact label="Method">{test.method ?? undefined}</Fact>
            <Fact label="Report ready in">
              {test.turnaroundTime === null ? undefined : formatReportTime(test.turnaroundTime)}
            </Fact>
          </DescriptionList>
          {test.description ? (
            <DescriptionList columns={2}>
              <Fact label="Description">{test.description}</Fact>
            </DescriptionList>
          ) : null}
        </div>
      )}
    </EditablePanel>
  );
}
