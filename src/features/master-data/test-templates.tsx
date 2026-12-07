"use client";

import { useCallback, useEffect, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { useToast } from "@/lib/use-toast";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Drawer } from "@/components/ui/drawer";
import { SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { Surface } from "@/components/ui/surface";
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
 * ## Stored, and not printed on anything yet
 *
 * This is the one screen in the application with **no consumer behind it**.
 * Phase 11.1 built the table and this editor; nothing reads it — no result
 * table has a column for this prose, and no report section renders it
 * (docs/UI_IMPLEMENTATION_PLAN.md §R.3 B-17). So the panel says so, plainly
 * and where it cannot be missed: an administrator who writes a thyroid
 * interpretation has every reason to assume a patient will read it, and
 * saying nothing is the dishonest option (§R.2 A-11).
 *
 * The copy here is the only thing holding that line. **Do not soften it to
 * "prints under the values" until something actually prints it** — at which
 * point B-17 is closed and this note comes out with the same commit.
 *
 * Narrative templates are a different table and *are* consumed, through
 * `POST /order-items/:id/narrative-result/apply-template`. Applying one
 * **copies** its text, so editing it never changes an issued report — which
 * is also why nothing here retires: there is no reference to keep resolving
 * (docs/DATABASE.md §43).
 */
export function TestTemplates({ testId, canManage }: { testId: string; canManage: boolean }) {
  const toast = useToast();
  const [templates, setTemplates] = useState<TestTemplate[]>([]);
  const [deleting, setDeleting] = useState<TestTemplate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<TestTemplate | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);

  const reload = useCallback(() => setRefreshToken((token) => token + 1), []);

  useEffect(() => {
    const controller = new AbortController();

    apiData<TestTemplate[]>(`/api/v1/tests/${testId}/templates`, { signal: controller.signal })
      .then((rows) => {
        if (controller.signal.aborted) return;
        setTemplates(rows);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof ApiError ? caught.message : "Could not load templates.");
      });

    return () => controller.abort();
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
      const title = form.title ?? "";
      close();
      reload();
      toast.success(editing ? `${editing.title} saved` : `${title.trim()} added`);
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught.message : "Could not save.");
    } finally {
      setSaving(false);
    }
  }

  /**
   * Delete, not retire — and that is correct here.
   *
   * A template is copied when it is applied, so nothing references one
   * afterwards. There is no history to keep resolving, which is exactly why
   * this is the only master-data record in the application that can be
   * deleted outright (docs/DATABASE.md §43).
   */
  async function remove(template: TestTemplate) {
    setSaving(true);
    setError(null);

    try {
      await apiData(`/api/v1/tests/${testId}/templates/${template.id}`, { method: "DELETE" });
      setDeleting(null);
      toast.success(`${template.title} deleted`);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : `Could not delete ${template.title}.`);
    } finally {
      setSaving(false);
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
            Wording for this test&rsquo;s interpretations and comments.
          </p>
        </div>

        {canManage ? (
          <Button type="button" onClick={openAdd}>
            Add template
          </Button>
        ) : null}
      </div>

      {/* §R.2 A-11. This panel is the only place in the application that
          configures something nothing consumes, and the honest thing is to
          say which — an administrator writing an interpretation would
          otherwise reasonably assume a patient reads it. */}
      <Alert tone="warning" title="Stored, but not printed yet">
        Nothing reads these templates today: no result screen offers them and no report prints them.
        They are kept for when that is built. Prose a patient must actually read belongs in a
        narrative test&rsquo;s own sections, which do reach the report.
      </Alert>

      {error ? <Alert tone="error">{error}</Alert> : null}

      {templates.length === 0 ? (
        <Surface level="outline" padding="md">
          <p className="text-small text-ink-secondary">
            No templates yet. Every interpretation will be typed from scratch.
          </p>
        </Surface>
      ) : (
        <ul className="flex flex-col gap-sm">
          {templates.map((template) => (
            <Surface
              key={template.id}
              level="outline"
              as="li"
              padding="sm"
              className="flex flex-wrap items-start justify-between gap-md"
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
                <div className="flex gap-xs">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => openEdit(template)}
                  >
                    Edit
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setDeleting(template)}
                  >
                    Delete
                  </Button>
                </div>
              ) : null}
            </Surface>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={deleting !== null}
        title={`Delete ${deleting?.title ?? ""}?`}
        tone="destructive"
        consequence="This wording is removed for good. Results that already copied it keep their own copy — a stored result never points back at a template."
        confirmLabel="Delete template"
        busyLabel="Deleting…"
        busy={saving}
        error={error}
        onConfirm={() => deleting && void remove(deleting)}
        onClose={() => {
          setDeleting(null);
          setError(null);
        }}
      />

      <Drawer
        open={adding || editing !== null}
        title={editing ? `Edit ${editing.title}` : "Add template"}
        onClose={close}
        footer={
          <>
            <Button type="button" onClick={close}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="template-form"
              variant="primary"
              loading={saving}
              loadingLabel="Saving…"
            >
              Save
            </Button>
          </>
        }
      >
        <form id="template-form" noValidate onSubmit={save} className="flex flex-col gap-lg">
          {formError ? <Alert tone="error">{formError}</Alert> : null}

          <SelectField
            label="Kind"
            // Where each *would* sit once something prints them. Phrased as
            // intent rather than as fact, which is the A-11 point.
            hint="An interpretation is meant for under the values; a comment for the foot."
            value={form.kind ?? "INTERPRETATION"}
            onChange={(event) => setForm({ ...form, kind: event.target.value })}
          >
            <option value="INTERPRETATION">Interpretation</option>
            <option value="COMMENT">Comment</option>
          </SelectField>

          <TextField
            label="Title"
            required
            hint="How you will recognise this wording in a list. Not part of the text itself."
            value={form.title ?? ""}
            onChange={(event) => setForm({ ...form, title: event.target.value })}
          />

          <TextAreaField
            label="Text"
            required
            rows={7}
            hint="Plain text. Blank lines separate paragraphs."
            value={form.body ?? ""}
            onChange={(event) => setForm({ ...form, body: event.target.value })}
          />
        </form>
      </Drawer>
    </section>
  );
}
