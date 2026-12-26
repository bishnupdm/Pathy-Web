"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PanelLeftClose, PanelLeftOpen, RotateCcw } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SelectField } from "@/components/ui/field";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { ConfigPanel } from "./config-panel";
import { Inspector } from "./inspector";
import { PreviewPane } from "./preview-pane";
import { PreviewPdfButton } from "./preview-pdf-button";
import { DOCUMENT_LABELS, DOCUMENT_TYPES } from "./types";
import type { DocumentTemplate, DocumentType } from "./types";
import { useEditor } from "./use-editor";
import { useLeaveGuard } from "./use-leave-guard";
import { useWorkspace } from "./use-workspace";

/**
 * Settings → Document Templates
 * (docs/UI_IMPLEMENTATION_PLAN.md §AD.9, §AE.4).
 *
 * ## The document is the editor
 *
 * §AD shipped a configuration column beside a preview. That was reversed
 * **by explicit instruction**: a laboratory should feel it is editing its
 * actual report, so the name on the page is typed over on the page, and
 * clicking a band opens that band's controls beside it.
 *
 * Three surfaces, in order of how often they are used:
 *
 * - **The document**, which fills the window. Text is edited in place;
 *   every other element selects.
 * - **The inspector**, which appears only when something is selected and
 *   carries only that thing's settings.
 * - **The panel**, closed by default and one click away, for the settings
 *   no element on the page can carry — page size, margins, signatories,
 *   reset. It is also the route for anyone who cannot comfortably click a
 *   40mm band on a sheet scaled to 65%.
 *
 * ## It is one screen for three documents
 *
 * A segmented control, not three routes. The three templates are
 * configured in one sitting and compared against each other; three pages
 * would mean three loads of the same branding.
 */
export function DocumentTemplatesWorkspace() {
  const { user, can } = useAuth();
  const branches = useMemo(() => user?.activeTenant?.branches ?? [], [user]);

  const [documentType, setDocumentType] = useState<DocumentType>("REPORT");
  // `null` is the laboratory default. A branch is chosen only to override.
  const [branchId, setBranchId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);

  /*
   * The page is locked to the viewport by `globals.css`, so a scroll
   * position the browser restored from a previous visit can never be
   * scrolled back out of — the reader would be left looking at blank space
   * below the shell with no way to return. Cleared once, on arrival.
   */
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const workspace = useWorkspace(documentType, branchId);
  const editable = can("tenant:manage");

  const closePanel = useCallback(() => {
    setPanelOpen(false);
  }, []);

  const editor = useEditor({
    branding: workspace.branding,
    template: workspace.template,
    resolution: workspace.preview?.resolution ?? null,
    onBranding: workspace.editBranding,
    onTemplate: workspace.editTemplate,
    onOpen: closePanel,
  });

  const [confirmingReset, setConfirmingReset] = useState(false);
  const leaving = useLeaveGuard(workspace.dirty);

  /** Show another document or branch, asking first if edits would be lost. */
  const switchTo = (show: () => void) => {
    if (workspace.saving) return;
    leaving.guard(() => {
      workspace.discard();
      editor.select(null);
      show();
    });
  };

  const scopeQuery = branchId === null ? "" : `?branchId=${encodeURIComponent(branchId)}`;

  /**
   * Whose signatories the panel lists.
   *
   * A signatory belongs to a location, so there is no laboratory-wide
   * list. On the laboratory default this falls back to the caller's own
   * branch — which is also the branch the preview is resolved against.
   */
  const signatoryBranchId = branchId ?? branches[0]?.id ?? null;

  if (!can("tenant:read")) {
    return (
      <Alert tone="info" title="No access to laboratory settings">
        You do not have permission to view document templates. An administrator can grant it.
      </Alert>
    );
  }

  const { branding, template, preview, loading, refreshing, error, dirty, saving } = workspace;
  const missing = template === null ? null : missingArtwork(template);
  const inherits = branchId !== null && template !== null && !template.isOverride;

  return (
    <div className="flex flex-col gap-lg">
      <div className="flex flex-wrap items-end justify-between gap-md">
        <div className="flex flex-col gap-xs">
          <h1 className="text-page-title text-ink">Document templates</h1>
          <p className="text-small text-ink-secondary">
            {editable
              ? "Click the header, the footer or the text in them to change it. Everything else is under All settings. "
              : ""}
            Documents already issued keep the design they were issued with.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-md">
          <div className="relative max-w-full overflow-x-auto">
            <SegmentedControl
              label="Document"
              value={documentType}
              segments={DOCUMENT_TYPES.map((type) => ({
                value: type,
                label: DOCUMENT_LABELS[type].label,
              }))}
              onChange={(value) => {
                if (value === documentType) return;
                switchTo(() => {
                  setDocumentType(value);
                });
              }}
            />
          </div>

          {branches.length > 1 ? (
            <SelectField
              label="Applies to"
              value={branchId ?? ""}
              onChange={(event) => {
                const next = event.target.value === "" ? null : event.target.value;
                if (next === branchId) return;
                switchTo(() => {
                  setBranchId(next);
                });
              }}
            >
              <option value="">Whole laboratory</option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </SelectField>
          ) : null}
        </div>
      </div>

      {editable ? null : (
        <Alert tone="info" title="You can see these templates but not change them">
          Changing what the laboratory prints needs the &ldquo;Change laboratory settings&rdquo;
          permission. An administrator can grant it.
        </Alert>
      )}

      {error === null ? null : (
        <Alert tone="error" title="Something went wrong">
          {error}
        </Alert>
      )}

      {inherits ? (
        <Alert tone="info" title="This branch uses the laboratory default">
          Nothing is configured for this branch, so it prints the laboratory&rsquo;s template.
          Change the layout and save, and this branch gets a template of its own. The name, logo and
          colours are shared by every branch.
        </Alert>
      ) : null}

      {workspace.failed && (loading || preview === null) ? (
        <div>
          <Button type="button" variant="secondary" onClick={workspace.reload}>
            Try again
          </Button>
        </div>
      ) : loading || template === null || branding === null ? (
        <DetailSkeleton label="Loading this template" />
      ) : (
        // Two columns from 1024px up, stacked below it. A panel beside an
        // A4 sheet does not fit a tablet, and a sheet scaled to what is
        // left would be too small to judge a 4mm band by.
        <div
          className={
            "flex flex-col overflow-hidden rounded-xl border border-border bg-surface " +
            // Bounded at **every** width, not just desktop.
            //
            // The height used to be a `desktop:` rule, so below 1024px the
            // card had no height at all and the preview column grew to the
            // full height of an A4 sheet — measured at 1146px inside a
            // 1719px card, on an 819px viewport. The page then scrolled,
            // and every click that moved focus scrolled it.
            //
            // `min(…)` as well as `max(…)`: the 560px floor keeps the
            // workspace usable on a short window without pushing the card
            // past the scrollport.
            "h-[min(calc(100dvh-11rem),max(560px,calc(100dvh-15rem)))] desktop:flex-row"
          }
        >
          {panelOpen ? (
            <div
              className={
                // Below the document on a small screen, beside it on a wide one.
                "order-last flex h-[45%] shrink-0 flex-col border-t border-border " +
                "desktop:order-none desktop:h-auto desktop:w-[380px] desktop:border-t-0 desktop:border-r"
              }
            >
              <div className="min-h-0 flex-1 overflow-y-auto">
                <ConfigPanel
                  documentType={documentType}
                  template={template}
                  branding={branding}
                  editable={editable}
                  scopeQuery={scopeQuery}
                  signatoryBranchId={signatoryBranchId}
                  onTemplate={workspace.editTemplate}
                  onBranding={workspace.editBranding}
                  prepareImage={workspace.ensureOverride}
                  onImageChanged={workspace.mergeUpload}
                />
              </div>
            </div>
          ) : null}

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {/* The one bar above the document: the panel toggle, what state
                the drawing is in, and the two actions. Pinned here rather
                than at the foot of a column, because the column it used to
                sit in is now closed by default. */}
            <div className="flex flex-wrap items-center justify-between gap-x-md gap-y-xs border-b border-border px-lg py-sm">
              <div className="flex min-w-0 items-center gap-sm">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-expanded={panelOpen}
                  icon={
                    panelOpen ? (
                      <PanelLeftClose aria-hidden="true" className="size-4" />
                    ) : (
                      <PanelLeftOpen aria-hidden="true" className="size-4" />
                    )
                  }
                  onClick={() => {
                    // One set of settings at a time: with both open the
                    // document between them is too narrow to judge.
                    editor.select(null);
                    setPanelOpen((open) => !open);
                  }}
                >
                  {panelOpen ? "Hide settings" : "All settings"}
                </Button>
                <span className="truncate text-caption text-ink-muted">
                  {dirty
                    ? "Unsaved changes"
                    : `Version ${String(template.currentVersionNumber ?? 1)}`}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-sm">
                <PreviewPdfButton documentType={documentType} scopeQuery={scopeQuery} />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  icon={<RotateCcw aria-hidden="true" className="size-4" />}
                  disabled={!editable || saving || inherits}
                  onClick={() => {
                    setConfirmingReset(true);
                  }}
                >
                  Reset
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  loading={saving}
                  loadingLabel="Saving…"
                  disabled={!editable || !dirty || missing !== null}
                  onClick={() => void workspace.save()}
                >
                  Save
                </Button>
              </div>
            </div>

            {missing === null ? null : (
              <p
                role="status"
                className="border-b border-border bg-warning-soft px-lg py-sm text-caption text-warning"
              >
                {missing}
              </p>
            )}

            {preview === null ? (
              <div className="flex flex-1 items-center justify-center bg-canvas">
                <p className="text-small text-ink-muted">Drawing the document…</p>
              </div>
            ) : (
              <PreviewPane
                documentType={documentType}
                chrome={preview.chrome}
                document={preview.document}
                refreshing={refreshing}
                compact={panelOpen || editor.target !== null}
                edit={editable ? editor : undefined}
              />
            )}
          </div>

          {/* Only while something is selected, and only beside the document
              rather than over it — a popover anchored to a band would
              cover the band being adjusted. */}
          {editable ? (
            <Inspector
              editor={editor}
              documentType={documentType}
              template={template}
              branding={branding}
              editable={editable}
              scopeQuery={scopeQuery}
              onTemplate={workspace.editTemplate}
              onBranding={workspace.editBranding}
              prepareImage={workspace.ensureOverride}
              onImageChanged={workspace.mergeUpload}
            />
          ) : null}
        </div>
      )}

      <ConfirmDialog
        open={confirmingReset}
        title={branchId === null ? "Reset this template?" : "Go back to the laboratory’s template?"}
        consequence={
          branchId === null
            ? "This puts back the built-in layout and removes any header, footer or full-page artwork from this document. Your laboratory’s saved name, logo and colours stay. Unsaved changes are lost. Documents already issued do not change."
            : "This branch will print the laboratory’s template instead of its own. Unsaved changes are lost. Documents already issued do not change."
        }
        confirmLabel={branchId === null ? "Reset template" : "Use the laboratory’s template"}
        tone="destructive"
        busy={saving}
        busyLabel="Resetting…"
        onConfirm={() => {
          void workspace.reset().then(() => {
            setConfirmingReset(false);
          });
        }}
        onClose={() => {
          setConfirmingReset(false);
        }}
      />

      <ConfirmDialog
        open={leaving.asking}
        title="Discard unsaved changes?"
        consequence="Changes you have not saved on this template will be lost."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        tone="destructive"
        onConfirm={leaving.confirm}
        onClose={leaving.cancel}
      />
    </div>
  );
}

/** What has to be uploaded before the server will take these settings. */
function missingArtwork(template: DocumentTemplate): string | null {
  const needs =
    template.headerMode === "UPLOAD" && template.headerFileId === null
      ? "a header image"
      : template.headerMode === "FULL_PAGE" && template.pageImageFileId === null
        ? "a full-page letterhead"
        : template.footerMode === "UPLOAD" && template.footerFileId === null
          ? "a footer image"
          : null;

  return needs === null
    ? null
    : `Upload ${needs} under All settings before saving, or choose another option there.`;
}
