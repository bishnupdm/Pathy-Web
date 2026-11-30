"use client";

import { useCallback, useEffect, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { StatusBadge } from "@/components/status-badge";

export type TestTemplateKind = "INTERPRETATION" | "COMMENT";

export interface TestTemplate {
  id: string;
  kind: TestTemplateKind;
  title: string;
  body: string;
  displayOrder: number;
}

const KIND_LABEL: Record<TestTemplateKind, string> = {
  INTERPRETATION: "Interpretation",
  COMMENT: "Comment",
};

/**
 * Interpretation and comment templates for one test — docs/PHASES.md
 * Phase 11.1.
 *
 * Prose a technician starts from rather than retypes: an interpretation
 * prints under the values it explains, a comment at the foot of the report.
 *
 * Applying one **copies** its text into the result, so editing a template
 * never changes a report that has already been issued — which is also why
 * there is no retire/reinstate here, only edit and delete. Nothing
 * references a template once it has been used (docs/DATABASE.md §43).
 */
export function TestTemplates({ testId, canManage }: { testId: string; canManage: boolean }) {
  const [templates, setTemplates] = useState<TestTemplate[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<TestTemplate | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);

  const reload = useCallback(() => setRefreshToken((token) => token + 1), []);

  useEffect(() => {
    let active = true;

    apiData<TestTemplate[]>(`/api/v1/tests/${testId}/templates`)
      .then((rows) => {
        if (!active) return;
        setTemplates(rows);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setError(caught instanceof ApiError ? caught.message : "Could not load templates.");
      });

    return () => {
      active = false;
    };
  }, [testId, refreshToken]);

  function openAdd() {
    setEditing(null);
    setForm({ kind: "INTERPRETATION", title: "", body: "" });
    setFormError(null);
    setAdding(true);
  }

  function openEdit(template: TestTemplate) {
    setAdding(false);
    setForm({ kind: template.kind, title: template.title, body: template.body });
    setFormError(null);
    setEditing(template);
  }

  function close() {
    setAdding(false);
    setEditing(null);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError(null);

    try {
      if (editing) {
        await apiData(`/api/v1/tests/${testId}/templates/${editing.id}`, {
          method: "PATCH",
          body: form,
        });
      } else {
        await apiData(`/api/v1/tests/${testId}/templates`, { method: "POST", body: form });
      }
      close();
      reload();
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(template: TestTemplate) {
    try {
      await apiData(`/api/v1/tests/${testId}/templates/${template.id}`, { method: "DELETE" });
    } finally {
      // Refetch either way, so a failure leaves the list showing what the
      // server actually holds.
      reload();
    }
  }

  return (
    <section aria-labelledby="templates-heading" className="flex flex-col gap-md">
      <div className="flex flex-wrap items-center justify-between gap-md">
        <div className="flex flex-col gap-xs">
          <h2 id="templates-heading" className="text-section-title text-ink">
            Report templates
          </h2>
          <p className="text-small text-ink-secondary">
            Wording a technician can start from. Applying one copies its text into the result, so
            editing here never changes a report already issued.
          </p>
        </div>

        {canManage ? (
          <Button type="button" onClick={openAdd}>
            Add template
          </Button>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="rounded-sm bg-error-soft px-md py-sm text-small text-error">
          {error}
        </p>
      ) : null}

      {templates.length === 0 ? (
        <p className="rounded-lg border border-border bg-surface px-xl py-lg text-small text-ink-secondary">
          No templates yet. Every interpretation will be typed from scratch.
        </p>
      ) : (
        <ul className="flex flex-col gap-sm">
          {templates.map((template) => (
            <li
              key={template.id}
              className="flex flex-wrap items-start justify-between gap-md rounded-lg border border-border bg-surface px-xl py-md"
            >
              <div className="flex min-w-0 flex-col gap-xs">
                <div className="flex items-center gap-sm">
                  <StatusBadge tone="neutral">{KIND_LABEL[template.kind]}</StatusBadge>
                  <span className="text-body text-ink">{template.title}</span>
                </div>
                {/* Paragraph breaks are meaningful — the body is plain text
                    with explicit breaks, never rich text. */}
                <p className="text-small whitespace-pre-line text-ink-secondary">{template.body}</p>
              </div>

              {canManage ? (
                <div className="flex gap-sm">
                  <button
                    type="button"
                    onClick={() => openEdit(template)}
                    className="rounded-xs px-sm py-xs text-small text-primary hover:bg-primary-soft"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove(template)}
                    className="rounded-xs px-sm py-xs text-small text-ink-secondary hover:bg-surface-subtle"
                  >
                    Delete
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <Drawer
        open={adding || editing !== null}
        title={editing ? `Edit ${editing.title}` : "Add template"}
        onClose={close}
        footer={
          <>
            <Button type="button" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" form="template-form" variant="primary" disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </>
        }
      >
        <form id="template-form" noValidate onSubmit={save} className="flex flex-col gap-lg">
          {formError ? (
            <p role="alert" className="rounded-sm bg-error-soft px-md py-sm text-small text-error">
              {formError}
            </p>
          ) : null}

          <SelectField
            label="Kind"
            hint="An interpretation prints under the values; a comment at the foot."
            value={form.kind ?? "INTERPRETATION"}
            onChange={(event) => setForm({ ...form, kind: event.target.value })}
          >
            <option value="INTERPRETATION">Interpretation</option>
            <option value="COMMENT">Comment</option>
          </SelectField>

          <TextField
            label="Title"
            required
            hint="What the technician picks from a list. Never printed."
            value={form.title ?? ""}
            onChange={(event) => setForm({ ...form, title: event.target.value })}
          />

          <TextAreaField
            label="Text"
            required
            rows={7}
            hint="Plain text. Blank lines separate paragraphs on the report."
            value={form.body ?? ""}
            onChange={(event) => setForm({ ...form, body: event.target.value })}
          />
        </form>
      </Drawer>
    </section>
  );
}
