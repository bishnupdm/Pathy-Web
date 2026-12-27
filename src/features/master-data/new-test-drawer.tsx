"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { apiData } from "@/lib/api-client";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { TestFields } from "./test-fields";
import { bodyOf, formOf, problemsOf, reasonOf } from "./test-record";
import type { Problems, TestForm, TestRecord } from "./test-record";
import type { TestOptions } from "./use-test-options";

/** A new test. Saving goes on to its parameters, which is what it needs next. */
export function NewTestDrawer({ options, onClose }: { options: TestOptions; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState<TestForm>(() => formOf(null));
  const [problems, setProblems] = useState<Problems>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const found = problemsOf(form);
    setProblems(found);
    setError(null);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      const test = await apiData<TestRecord>("/api/v1/tests", {
        method: "POST",
        body: bodyOf(form),
      });
      toast.success(`${test.name} added`);
      router.push(
        `/master-data/tests/${test.id}${test.resultType === "QUANTITATIVE" ? "?tab=parameters" : ""}`,
      );
    } catch (caught) {
      setError(reasonOf(caught));
      setSaving(false);
    }
  }

  return (
    <Drawer
      open
      title="New test"
      onClose={onClose}
      footer={
        <>
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="new-test"
            variant="primary"
            loading={saving}
            loadingLabel="Saving…"
          >
            Save
          </Button>
        </>
      }
    >
      <form id="new-test" noValidate onSubmit={(event) => void save(event)}>
        {error ? (
          <Alert tone="error" className="mb-lg">
            {error}
          </Alert>
        ) : null}
        <TestFields
          form={form}
          problems={problems}
          options={options}
          onChange={(changes) => setForm((current) => ({ ...current, ...changes }))}
        />
      </form>
    </Drawer>
  );
}
