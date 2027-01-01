"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import type { BillDocument } from "@/features/billing/bill-document";
import type { ReceiptDocument } from "@/features/billing/receipt-document";
import type { ReportDocument } from "@/features/reports/document-model";
import { applyDraft } from "./apply-draft";
import type { DraftResolution } from "./apply-draft";
import type { Branding, DocumentChrome, DocumentTemplate, DocumentType } from "./types";

/** The sample the preview is drawn from, by document type. */
export type SampleDocument = ReportDocument | BillDocument | ReceiptDocument;

export interface Preview {
  chrome: DocumentChrome;
  document: SampleDocument;
  /** The precedence the server decides, stated once. */
  resolution: DraftResolution;
}

export interface Workspace {
  branding: Branding | null;
  template: DocumentTemplate | null;
  preview: Preview | null;
  loading: boolean;
  /** True while a preview is being re-fetched for an edit already applied. */
  refreshing: boolean;
  error: string | null;
  /** True when that error left nothing to show, so trying again is all there is. */
  failed: boolean;
  /** Set once a change has been made and not yet saved. */
  dirty: boolean;
  saving: boolean;
  editTemplate: (changes: Partial<DocumentTemplate>) => void;
  editBranding: (changes: Partial<Branding>) => void;
  /** Merge the file ids an upload returned, keeping unsaved edits. */
  mergeUpload: (updated: unknown) => void;
  /** Give this branch its own template, when it is still using the default. */
  ensureOverride: () => Promise<void>;
  /** Forget unsaved edits, before showing another document or branch. */
  discard: () => void;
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
  const [drawn, setDrawn] = useState<{ key: string; preview: Preview } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [templateDirty, setTemplateDirty] = useState(false);
  const [brandingDirty, setBrandingDirty] = useState(false);
  /** Loading, or drawing, failed and there is nothing to show instead. */
  const [failed, setFailed] = useState(false);
  /*
   * Counts edits. A save, and the read that follows it, both take a moment,
   * and somebody may go on typing through it. If this has moved since either
   * began, what is on screen is newer than what came back and is kept.
   */
  const edits = useRef(0);
  const [token, setToken] = useState(0);
  /*
   * Bumped when an upload changes bytes, and watched by the preview only.
   *
   * New artwork reaches the document as a data URI inside the resolved
   * chrome, so the preview genuinely has to be refetched — but reusing
   * `token` would re-run the loader too, and that replaces the form with
   * saved values. Uploading a logo would once again throw away whatever
   * had been typed and not yet saved.
   */
  const [previewToken, setPreviewToken] = useState(0);

  const scope = useMemo(
    () => (branchId === null ? "" : `?branchId=${encodeURIComponent(branchId)}`),
    [branchId],
  );

  const reload = useCallback(() => {
    setFailed(false);
    setError(null);
    setToken((value) => value + 1);
  }, []);

  const loading = loaded === null || loaded.key !== key;
  // The document is resolved locally, so it is never behind the typing.
  // This is only true while the first fetch for a scope is in flight.
  const refreshing = drawn === null || drawn.key !== key;

  // --- load ----------------------------------------------------------------

  useEffect(() => {
    const controller = new AbortController();
    const startedAt = edits.current;

    Promise.all([
      apiData<Branding>("/api/v1/branding", { signal: controller.signal }),
      apiData<DocumentTemplate>(`/api/v1/document-templates/${documentType}${scope}`, {
        signal: controller.signal,
      }),
    ])
      .then(([branding, template]) => {
        if (controller.signal.aborted || edits.current !== startedAt) return;
        setLoaded({ key, branding, template });
        setTemplateDirty(false);
        setBrandingDirty(false);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setFailed(true);
        setError(message(caught, "Could not load this template."));
      });

    return () => {
      controller.abort();
    };
  }, [documentType, key, scope, token]);

  // --- preview ------------------------------------------------------------

  /*
   * Fetched **once per document and branch**, not per edit.
   *
   * It brings the saved chrome, the sample document, and the precedence
   * the server decides — which of a branch's or a laboratory's values
   * wins. None of that changes while somebody types, so asking again per
   * keystroke was two database reads and a base64 of every image for an
   * answer that could not have moved.
   */
  useEffect(() => {
    const controller = new AbortController();

    apiData<Preview>(`/api/v1/document-templates/${documentType}/preview${scope}`, {
      signal: controller.signal,
    })
      .then((preview) => {
        if (controller.signal.aborted) return;
        setDrawn({ key, preview });
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        // A failed preview is not a failed screen: the configuration is
        // still readable and still saveable.
        setFailed(true);
        setError(message(caught, "Could not draw the preview."));
      });

    return () => {
      controller.abort();
    };
  }, [documentType, key, scope, token, previewToken]);

  /**
   * The document as it stands **right now**, including unsaved edits.
   *
   * Applied in the browser so the page updates as it is typed on. The
   * precedence still comes from the server — `applyDraft` reads it rather
   * than re-deriving it — and a save re-resolves everything server-side,
   * so nothing local can reach a real document.
   */
  const preview = useMemo(() => {
    if (drawn === null || drawn.key !== key) return null;
    if (loaded === null || loaded.key !== key) return drawn.preview;

    /*
     * A preview must never be able to take the screen down.
     *
     * This runs during render, so anything it throws unmounts the whole
     * workspace and leaves a blank page — a drawing aid breaking the
     * screen it was meant to help with. An older response with no
     * `resolution`, or a shape this does not expect, degrades to the
     * document the server resolved instead.
     *
     * The error is still reported, because silently drawing stale values
     * would be its own defect.
     */
    if (drawn.preview.resolution === undefined) return drawn.preview;

    try {
      return {
        ...drawn.preview,
        chrome: applyDraft(
          drawn.preview.chrome,
          drawn.preview.resolution,
          loaded.branding,
          loaded.template,
        ),
      };
    } catch (caught: unknown) {
      console.error("Could not apply unsaved edits to the preview.", caught);
      return drawn.preview;
    }
  }, [drawn, key, loaded]);

  // --- edits --------------------------------------------------------------

  const editTemplate = useCallback((changes: Partial<DocumentTemplate>) => {
    setLoaded((current) =>
      current === null ? current : { ...current, template: { ...current.template, ...changes } },
    );
    edits.current += 1;
    setTemplateDirty(true);
  }, []);

  /**
   * Take the file ids the server just minted, and nothing else.
   *
   * An upload answers with the whole updated row, and merging all of it —
   * or reloading, which is what this used to do — would overwrite every
   * unsaved edit on the screen with saved values. Uploading a logo wiped
   * the name somebody had just typed.
   *
   * Only the four id fields are read, because they are the only ones the
   * upload actually changed. `dirty` is deliberately left alone: the
   * unsaved edits are still unsaved.
   */
  const mergeUpload = useCallback((updated: unknown) => {
    const row = updated as Partial<DocumentTemplate> & Partial<Branding>;

    setLoaded((current) => {
      if (current === null) return current;

      const template = { ...current.template };
      const branding = { ...current.branding };

      if ("headerFileId" in row) template.headerFileId = row.headerFileId ?? null;
      if ("footerFileId" in row) template.footerFileId = row.footerFileId ?? null;
      if ("pageImageFileId" in row) template.pageImageFileId = row.pageImageFileId ?? null;
      if ("logoFileId" in row) branding.logoFileId = row.logoFileId ?? null;
      if ("secondaryLogoFileId" in row) {
        branding.secondaryLogoFileId = row.secondaryLogoFileId ?? null;
      }
      // An uploaded band switches to UPLOAD and a cleared one back to
      // BUILT, which the server decided — so it is read back with the ids
      // rather than guessed at here.
      if (typeof row.headerMode === "string") template.headerMode = row.headerMode;
      if (typeof row.designHeaderMode === "string") {
        template.designHeaderMode = row.designHeaderMode;
      }
      if (typeof row.footerMode === "string") template.footerMode = row.footerMode;

      return { ...current, template, branding };
    });

    // The bytes are new, and they only reach the document through the
    // resolved chrome — so this is the one edit that does need the server.
    setPreviewToken((value) => value + 1);
  }, []);

  const editBranding = useCallback((changes: Partial<Branding>) => {
    setLoaded((current) =>
      current === null ? current : { ...current, branding: { ...current.branding, ...changes } },
    );
    edits.current += 1;
    setBrandingDirty(true);
  }, []);

  const discard = useCallback(() => {
    setLoaded(null);
    setTemplateDirty(false);
    setBrandingDirty(false);
    setFailed(false);
    setError(null);
  }, []);

  // --- save ---------------------------------------------------------------

  const inherits = branchId !== null && loaded !== null && !loaded.template.isOverride;

  /*
   * The server refuses to change a branch's template until the branch has
   * one, and creating it is a request of its own (docs/API.md §22). It
   * starts as a copy of the default, so the edits on screen still apply.
   */
  const ensureOverride = useCallback(async () => {
    if (!inherits) return;

    await apiData<DocumentTemplate>(`/api/v1/document-templates/${documentType}/override${scope}`, {
      method: "POST",
    });

    setLoaded((current) =>
      current === null
        ? current
        : { ...current, template: { ...current.template, isOverride: true } },
    );
  }, [documentType, inherits, scope]);

  const save = useCallback(async () => {
    if (loaded === null) return;

    const startedAt = edits.current;
    setSaving(true);
    setError(null);

    try {
      // Before anything is written, so a refusal here changes nothing.
      if (templateDirty) await ensureOverride();

      // Branding before the template: the template's snapshot folds the
      // branding in, so a template saved first would freeze a version naming
      // the old logo beside the new layout. Only when it was edited — it is
      // the whole laboratory's.
      if (brandingDirty) {
        await apiData<Branding>("/api/v1/branding", {
          method: "PUT",
          body: brandingBody(loaded.branding),
        });
        if (edits.current === startedAt) setBrandingDirty(false);
      }

      if (templateDirty || !inherits) {
        await apiData<DocumentTemplate>(`/api/v1/document-templates/${documentType}${scope}`, {
          method: "PUT",
          body: templateBody(loaded.template),
        });
      } else {
        // Only the branding changed, on a branch that uses the default. The
        // default still needs a new version, because that is what a new bill
        // is stamped with; the branch must not gain a template nobody asked
        // for. An empty body writes the version and changes nothing.
        await apiData<DocumentTemplate>(`/api/v1/document-templates/${documentType}`, {
          method: "PUT",
          body: {},
        });
      }

      // Anything typed since is still to be saved.
      if (edits.current === startedAt) {
        setTemplateDirty(false);
        reload();
      }
    } catch (caught: unknown) {
      setError(message(caught, "Could not save this template."));
    } finally {
      setSaving(false);
    }
  }, [brandingDirty, documentType, ensureOverride, inherits, loaded, reload, scope, templateDirty]);

  const reset = useCallback(async () => {
    setSaving(true);
    setError(null);

    try {
      await apiData<DocumentTemplate>(`/api/v1/document-templates/${documentType}/reset${scope}`, {
        method: "POST",
      });
      discard();
      reload();
    } catch (caught: unknown) {
      setError(message(caught, "Could not reset this template."));
    } finally {
      setSaving(false);
    }
  }, [discard, documentType, reload, scope]);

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
    preview,
    loading,
    refreshing,
    error,
    failed,
    dirty: !loading && (templateDirty || brandingDirty),
    saving,
    editTemplate,
    editBranding,
    mergeUpload,
    ensureOverride,
    discard,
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
    tenantId,
    createdAt,
    updatedAt,
    branchId,
    documentType,
    version,
    isOverride,
    currentVersionNumber,
    headerFileId,
    footerFileId,
    pageImageFileId,
    ...body
  } = template;

  // `tenantId`, `createdAt` and `updatedAt` come back because the view
  // extends the entity, and the server runs `forbidNonWhitelisted` — so
  // sending them is a 400, not a field quietly ignored. Leaving them in
  // broke **Save** from the day it was written; it only surfaced once the
  // editor started previewing on every change.
  void id;
  void tenantId;
  void createdAt;
  void updatedAt;
  void branchId;
  void documentType;
  void version;
  void isOverride;
  void currentVersionNumber;
  void headerFileId;
  void footerFileId;
  // Every file id is server-owned and moves on its own multipart route.
  // Echoing one back is a 400, not a field quietly ignored — the third
  // time this list has had to grow, and the reason the type declares them.
  void pageImageFileId;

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
