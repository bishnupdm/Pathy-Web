"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import type { BillDocument } from "@/features/billing/bill-document";
import type { ReceiptDocument } from "@/features/billing/receipt-document";
import type { ReportDocument } from "@/features/reports/document-model";
import type { Branding, DocumentChrome, DocumentTemplate, DocumentType } from "./types";

/** The sample the preview is drawn from, by document type. */
export type SampleDocument = ReportDocument | BillDocument | ReceiptDocument;

interface Preview {
  chrome: DocumentChrome;
  document: SampleDocument;
}

export interface Workspace {
  branding: Branding | null;
  template: DocumentTemplate | null;
  preview: Preview | null;
  loading: boolean;
  /** True while a preview is being re-fetched for an edit already applied. */
  refreshing: boolean;
  error: string | null;
  /** Set once a change has been made and not yet saved. */
  dirty: boolean;
  saving: boolean;
  editTemplate: (changes: Partial<DocumentTemplate>) => void;
  editBranding: (changes: Partial<Branding>) => void;
  save: () => Promise<void>;
  reset: () => Promise<void>;
  reload: () => void;
}

/**
 * Everything the Document Templates workspace reads and writes
 * (docs/UI_IMPLEMENTATION_PLAN.md §AD.9).
 *
 * ## Why the preview is a server round trip
 *
 * The obvious alternative is to apply each edit to a locally held
 * `DocumentChrome` and re-draw. That would be faster and it would be a
 * **second resolver**: the browser would decide which branch value beats
 * which tenant value, which claims print and in what order, and whether a
 * `BUILT` header falls back to a branch letterhead. Those decisions live in
 * `DocumentTemplatesService.snapshotOf`, and a copy of them here is a
 * preview that can disagree with the document.
 *
 * So the edit is applied **optimistically to the form** — the controls
 * never wait — and the preview is re-resolved by the server, debounced. The
 * page says which of the two states it is in rather than blocking on the
 * second.
 *
 * ## Nothing is saved until Save
 *
 * Edits accumulate in `template` and `branding` and go up as one `PUT`
 * each. A control that saved on change would write a template version per
 * keystroke, and `document_template_versions` is what an issued invoice is
 * pinned to.
 */
export function useWorkspace(documentType: DocumentType, branchId: string | null): Workspace {
  /**
   * What this hook is currently about.
   *
   * Both pieces of loaded state carry the key they were loaded for, which
   * is what makes `loading` and `refreshing` **derived** rather than two
   * more flags an effect has to remember to set and unset. Switching
   * document type then reads as loading without a render that briefly
   * showed the previous document's settings under the new one's heading.
   */
  const key = `${documentType}|${branchId ?? ""}`;

  const [loaded, setLoaded] = useState<{
    key: string;
    branding: Branding;
    template: DocumentTemplate;
  } | null>(null);
  const [drawn, setDrawn] = useState<{ key: string; token: number; preview: Preview } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [token, setToken] = useState(0);

  const scope = useMemo(
    () => (branchId === null ? "" : `?branchId=${encodeURIComponent(branchId)}`),
    [branchId],
  );

  const reload = useCallback(() => {
    setToken((value) => value + 1);
  }, []);

  const loading = loaded === null || loaded.key !== key;
  const refreshing = drawn === null || drawn.key !== key || drawn.token !== token;

  // --- load ---------------------------------------------------------------

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      apiData<Branding>("/api/v1/branding", { signal: controller.signal }),
      apiData<DocumentTemplate>(`/api/v1/document-templates/${documentType}${scope}`, {
        signal: controller.signal,
      }),
    ])
      .then(([branding, template]) => {
        if (controller.signal.aborted) return;
        setLoaded({ key, branding, template });
        setDirty(false);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(message(caught, "Could not load this template."));
      });

    return () => {
      controller.abort();
    };
  }, [documentType, key, scope, token]);

  // --- preview ------------------------------------------------------------

  // Debounced, because a colour well fires continuously while it is dragged
  // and each change would otherwise be a request. 250ms is below the
  // threshold at which a preview feels disconnected from the control and
  // well above a drag's event rate.
  useEffect(() => {
    const controller = new AbortController();

    const timer = setTimeout(() => {
      apiData<Preview>(`/api/v1/document-templates/${documentType}/preview${scope}`, {
        signal: controller.signal,
      })
        .then((preview) => {
          if (controller.signal.aborted) return;
          setDrawn({ key, token, preview });
        })
        .catch((caught: unknown) => {
          if (controller.signal.aborted) return;
          // A failed preview is not a failed screen: the configuration is
          // still readable and still saveable, and saying so is better
          // than replacing the whole workspace with an error.
          setError(message(caught, "Could not draw the preview."));
        });
    }, 250);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [documentType, key, scope, token]);

  // --- edits --------------------------------------------------------------

  const editTemplate = useCallback((changes: Partial<DocumentTemplate>) => {
    setLoaded((current) =>
      current === null ? current : { ...current, template: { ...current.template, ...changes } },
    );
    setDirty(true);
  }, []);

  const editBranding = useCallback((changes: Partial<Branding>) => {
    setLoaded((current) =>
      current === null ? current : { ...current, branding: { ...current.branding, ...changes } },
    );
    setDirty(true);
  }, []);

  // --- save ---------------------------------------------------------------

  const save = useCallback(async () => {
    if (loaded === null) return;

    setSaving(true);
    setError(null);

    try {
      // Branding first: the template's snapshot folds the branding in, so a
      // template saved before its branding would freeze a version naming
      // the old logo beside the new layout.
      await apiData<Branding>("/api/v1/branding", {
        method: "PUT",
        body: brandingBody(loaded.branding),
      });

      await apiData<DocumentTemplate>(`/api/v1/document-templates/${documentType}${scope}`, {
        method: "PUT",
        body: templateBody(loaded.template),
      });

      setDirty(false);
      reload();
    } catch (caught: unknown) {
      setError(message(caught, "Could not save this template."));
    } finally {
      setSaving(false);
    }
  }, [documentType, loaded, reload, scope]);

  const reset = useCallback(async () => {
    setSaving(true);
    setError(null);

    try {
      await apiData<DocumentTemplate>(`/api/v1/document-templates/${documentType}/reset${scope}`, {
        method: "POST",
      });
      setDirty(false);
      reload();
    } catch (caught: unknown) {
      setError(message(caught, "Could not reset this template."));
    } finally {
      setSaving(false);
    }
  }, [documentType, reload, scope]);

  return {
    branding: loading ? null : (loaded?.branding ?? null),
    template: loading ? null : (loaded?.template ?? null),
    /*
     * Kept across a **refresh**, dropped across a **switch**.
     *
     * Those are two different things and conflating them is wrong in both
     * directions. A refresh is the same document being redrawn after a
     * save: blanking the pane for it would make the preview flicker
     * through every edit. A switch is a different document type or a
     * different branch, and holding the last drawing through one would
     * paint a bill under a heading that says Pathology report — which is
     * precisely the divergence this screen exists to prevent.
     */
    preview: drawn !== null && drawn.key === key ? drawn.preview : null,
    loading,
    refreshing,
    error,
    dirty,
    saving,
    editTemplate,
    editBranding,
    save,
    reset,
    reload,
  };
}

/**
 * What a save sends.
 *
 * Server-owned fields are stripped rather than echoed: `id`, `branchId`,
 * `documentType` and the two version numbers are not the browser's to
 * state, and the file ids move on their own multipart routes.
 */
function templateBody(template: DocumentTemplate): Record<string, unknown> {
  const {
    id,
    branchId,
    documentType,
    version,
    isOverride,
    currentVersionNumber,
    headerFileId,
    footerFileId,
    ...body
  } = template;

  void id;
  void branchId;
  void documentType;
  void version;
  void isOverride;
  void currentVersionNumber;
  void headerFileId;
  void footerFileId;

  return body;
}

function brandingBody(branding: Branding): Record<string, unknown> {
  const { logoFileId, secondaryLogoFileId, version, ...body } = branding;

  void logoFileId;
  void secondaryLogoFileId;
  void version;

  return body;
}

function message(caught: unknown, fallback: string): string {
  return caught instanceof ApiError ? caught.message : fallback;
}
