"use client";

import { useEffect, useMemo, useState } from "react";
import { PanelLeftClose, PanelLeftOpen, RotateCcw } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SelectField } from "@/components/ui/field";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { ConfigPanel } from "./config-panel";
import { Inspector } from "./inspector";
import { PreviewPane } from "./preview-pane";
import { PreviewPdfButton } from "./preview-pdf-button";
import { DOCUMENT_LABELS, DOCUMENT_TYPES } from "./types";
import type { DocumentType } from "./types";
import { useEditor } from "./use-editor";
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

  const editor = useEditor({
    branding: workspace.branding,
    template: workspace.template,
    onBranding: workspace.editBranding,
    onTemplate: workspace.editTemplate,
  });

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

  return (
    <div className="flex flex-col gap-lg">
      <div className="flex flex-wrap items-end justify-between gap-md">
        <div className="flex flex-col gap-xs">
          <h1 className="text-page-title text-ink">Document templates</h1>
          <p className="text-small text-ink-secondary">
            Click anything on the page to change it. Changes apply to documents issued from now on —
            anything already issued keeps the template it was issued under.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-md">
          <SegmentedControl
            label="Document"
            value={documentType}
            segments={DOCUMENT_TYPES.map((type) => ({
              value: type,
              label: DOCUMENT_LABELS[type].label,
            }))}
            onChange={(value) => {
              setDocumentType(value);
              editor.select(null);
            }}
          />

          {branches.length > 1 ? (
            <SelectField
              label="Applies to"
              value={branchId ?? ""}
              onChange={(event) => {
                setBranchId(event.target.value === "" ? null : event.target.value);
                editor.select(null);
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

      {branchId !== null && template !== null && !template.isOverride ? (
        <Alert tone="info" title="This branch uses the laboratory default">
          Nothing is configured for this branch, so it prints the laboratory&rsquo;s template.
          Saving here will create an override that only this branch uses.
        </Alert>
      ) : null}

      {loading || template === null || branding === null ? (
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
                "flex max-h-[45%] shrink-0 flex-col border-b border-border " +
                "desktop:max-h-none desktop:w-[380px] desktop:border-b-0 desktop:border-r"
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
            <div className="flex items-center justify-between gap-md border-b border-border px-lg py-sm">
              <div className="flex min-w-0 items-center gap-sm">
                <IconButton
                  label={panelOpen ? "Hide all settings" : "Show all settings"}
                  size="sm"
                  icon={
                    panelOpen ? (
                      <PanelLeftClose aria-hidden="true" className="size-4" />
                    ) : (
                      <PanelLeftOpen aria-hidden="true" className="size-4" />
                    )
                  }
                  onClick={() => {
                    setPanelOpen((open) => !open);
                  }}
                />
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
                  disabled={!editable || saving}
                  onClick={() => void workspace.reset()}
                >
                  Reset
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  loading={saving}
                  loadingLabel="Saving…"
                  disabled={!editable || !dirty}
                  onClick={() => void workspace.save()}
                >
                  Save
                </Button>
              </div>
            </div>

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
                unsaved={dirty}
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
              onImageChanged={workspace.mergeUpload}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
