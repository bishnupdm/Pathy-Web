"use client";

import type { ReactNode } from "react";

import { SelectField, TextAreaField, TextField } from "@/components/ui/field";
import type { ResultType } from "@/features/results/types";
import { RESULT_TYPE_LABEL } from "./test-record";
import type { Problems, TestForm, TimeUnit } from "./test-record";
import type { CatalogueOption } from "./use-catalogue-options";
import type { TestOptions } from "./use-test-options";

/**
 * A test's own fields, in four short groups. A new test and an edit are the same
 * form; whoever shows it holds the draft and the save.
 */
export function TestFields({
  form,
  problems,
  options,
  onChange,
}: {
  form: TestForm;
  problems: Problems;
  options: TestOptions;
  onChange: (changes: Partial<TestForm>) => void;
}) {
  const typed = (field: keyof TestForm) => ({
    value: form[field],
    error: problems[field],
    onChange: (event: { target: { value: string } }) =>
      onChange({ [field]: event.target.value } as Partial<TestForm>),
  });

  return (
    <div className="flex flex-col gap-xl">
      <Group title="Basics">
        <div className="col-span-2">
          <TextField label="Name" required maxLength={200} {...typed("name")} />
        </div>
        <TextField
          label="Code"
          required
          maxLength={50}
          hint="A short name of your own, such as CBC."
          {...typed("code")}
        />
        <SelectField label="Department" {...typed("departmentId")}>
          <option value="">None</option>
          {choices(options.departments, form.departmentId)}
        </SelectField>
        <TextField
          label="Price (₹)"
          inputMode="decimal"
          hint="What a patient pays, such as 250."
          {...typed("price")}
        />
      </Group>

      <Group title="Specimen">
        <SelectField
          label="Is a specimen collected?"
          value={form.needsSpecimen}
          onChange={(event) =>
            onChange({ needsSpecimen: event.target.value === "no" ? "no" : "yes" })
          }
        >
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </SelectField>
        {form.needsSpecimen === "yes" ? (
          <>
            <SelectField
              label="Specimen type"
              required
              hint={
                options.sampleTypes.length === 0
                  ? "There are none yet. Add them under Specimen types first."
                  : undefined
              }
              {...typed("sampleTypeId")}
            >
              <option value="">Choose one</option>
              {choices(options.sampleTypes, form.sampleTypeId)}
            </SelectField>
            <div className="col-span-2">
              <SelectField
                label="Container"
                hint="Tests with the same specimen type and container share one tube."
                {...typed("containerId")}
              >
                <option value="">Any</option>
                {choices(options.containers, form.containerId)}
              </SelectField>
            </div>
          </>
        ) : null}
      </Group>

      <Group title="Report">
        <SelectField
          label="Result type"
          hint="Do not change this once the test has results."
          {...typed("resultType")}
        >
          {(Object.keys(RESULT_TYPE_LABEL) as ResultType[]).map((type) => (
            <option key={type} value={type}>
              {RESULT_TYPE_LABEL[type]}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Method"
          maxLength={200}
          hint="Printed on the report, such as CLIA."
          {...typed("method")}
        />
        <TextField label="Report ready in" inputMode="numeric" {...typed("reportTime")} />
        <SelectField
          label="Hours or days"
          value={form.reportUnit}
          onChange={(event) => onChange({ reportUnit: event.target.value as TimeUnit })}
        >
          <option value="MINUTES">Minutes</option>
          <option value="HOURS">Hours</option>
          <option value="DAYS">Days</option>
        </SelectField>
      </Group>

      <Group title="More">
        <div className="col-span-2">
          <TextAreaField label="Description" rows={2} maxLength={2000} {...typed("description")} />
        </div>
      </Group>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-md text-card-title text-ink">{title}</legend>
      <div className="grid grid-cols-2 items-start gap-lg">{children}</div>
    </fieldset>
  );
}

/**
 * What is in use, and the one this test already names even if it is retired.
 * Elements and not a component, because `Select` reads its own children.
 */
const choices = (options: readonly CatalogueOption[], chosen: string) =>
  options
    .filter((option) => !option.retired || option.value === chosen)
    .map((option) => (
      <option key={option.value} value={option.value}>
        {option.retired ? `${option.label}, retired` : option.label}
      </option>
    ));
