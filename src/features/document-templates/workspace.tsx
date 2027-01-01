"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen, RotateCcw } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { useLeaveGuard } from "@/lib/use-leave-guard";
import { useUrlFilter } from "@/lib/use-url-filter";
import { Alert } from "@/components/ui/alert";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { SelectField } from "@/components/ui/field";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DetailSkeleton } from "@/components/ui/skeleton";
import { ConfigPanel } from "./config-panel";
import { Inspector } from "./inspector";
import { usesLetterhead } from "./letterhead-controls";
import { NoAccess } from "./no-access";
import { PreviewPane } from "./preview-pane";
import { PreviewPdfButton } from "./preview-pdf-button";
import { TEMPLATES, templateHref } from "./routes";
import { DOCUMENT_LABELS, DOCUMENT_TYPES } from "./types";
import type { DocumentTemplate, DocumentType } from "./types";
import { useEditor } from "./use-editor";
import { useWorkspace } from "./use-workspace";

/** What a change does to the ones that were given out already. */
const GIVEN_OUT: Record<DocumentType, string> = {
  // A report is drawn in the template as it is now (§BO). The others keep their own.
  REPORT: "Reports you already released change too. What they say does not.",
  INVOICE: "Bills you already made keep the design they have.",
  RECEIPT: "Receipts you already gave keep the design they have.",
};

/**
 * The editor of one document
 * (docs/UI_IMPLEMENTATION_PLAN.md §AD.9, §AE.4, §BP).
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
 * - **The panel**, open to begin with, with every setting. It is also the
 *   route for anyone who cannot comfortably click a 40mm band on a sheet
 *   scaled to 65%.
 * - **The inspector**, which takes the panel's place while a band is
 *   selected and carries only that band's settings.
 *
 * ## Each document has an address, and all three are one press apart
 *
 * The cards lead to one of them. The name, the logo and the colours are shared, so
 * the other two are looked at in the same sitting: the control at the top right goes
 * there, on the same branch, without a step back through the cards.
 */
export function DocumentTemplatesWorkspace({ documentType }: { documentType: DocumentType }) {
  const { user, can } = useAuth();
  const branches = useMemo(() => user?.activeTenant?.branches ?? [], [user]);
  const choosesBranch = branches.length > 1;

  const router = useRouter();
  /*
   * Empty is the laboratory default. A branch is chosen only to override. It is in the
   * address so that the next document opens on it too, and in place of the last one so
   * that Back leads to the cards.
   */
  const [branch, setBranch] = useUrlFilter(
    "branch",
    (raw) => (choosesBranch && branches.some(({ id }) => id === raw) && raw) || "",
    { history: "replace" },
  );
  const branchId = branch === "" ? null : branch;
  const [panelOpen, setPanelOpen] = useState(true);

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
    resolution: workspace.preview?.resolution ?? null,
    onBranding: workspace.editBranding,
    onTemplate: workspace.editTemplate,
  });

  const [confirmingReset, setConfirmingReset] = useState(false);
  const leaving = useLeaveGuard(workspace.dirty);

  /** Asks first if edits would be lost. */
  const showDocument = (type: DocumentType) => {
    if (workspace.saving) return;
    leaving.guard(() => {
      router.replace(templateHref(type, branchId));
    });
  };

  const showBranch = (next: string) => {
    if (workspace.saving) return;
    leaving.guard(() => {
      workspace.discard();
      editor.select(null);
      setBranch(next);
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

  if (!can("tenant:read")) return <NoAccess />;

  const { branding, template, preview, loading, refreshing, error, dirty, saving } = workspace;
  const { label } = DOCUMENT_LABELS[documentType];
  /** The full list is what is on screen, not one band's settings. */
  const showingAll = panelOpen && editor.target === null;
  const missing = template === null ? null : missingArtwork(template);
  const inherits = branchId !== null && template !== null && !template.isOverride;

  return (
    <div className="flex flex-col gap-lg">
      <div className="flex flex-wrap items-end justify-between gap-md">
        <div className="flex flex-col gap-xs">
          <Breadcrumbs crumbs={[{ label: "Document templates", href: TEMPLATES }, { label }]} />
          <h1 className="text-page-title text-ink">{label} template</h1>
          <p className="text-small text-ink-secondary">{GIVEN_OUT[documentType]}</p>
        </div>

        <div className="flex max-w-full min-w-0 flex-wrap items-end gap-md">
          <div className="relative max-w-full overflow-x-auto">
            <SegmentedControl
              label="Document"
              value={documentType}
              segments={DOCUMENT_TYPES.map((type) => ({
                value: type,
                label: DOCUMENT_LABELS[type].label,
              }))}
              onChange={(value) => {
                if (value !== documentType) showDocument(value);
              }}
            />
          </div>

          {choosesBranch ? (
            <SelectField
              label="Applies to"
              value={branch}
              onChange={(event) => {
                if (event.target.value !== branch) showBranch(event.target.value);
              }}
            >
              <option value="">Whole laboratory</option>
              {branches.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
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
            "h-[min(calc(100dvh-12rem),max(560px,calc(100dvh-15rem)))] desktop:flex-row"
          }
        >
          {/* A selected band's settings take the panel's place, at the same
              width, so the document does not move under the pointer. Closing
              them brings the panel back. */}
          {editable && editor.target !== null ? (
            <Inspector
              editor={editor}
              documentType={documentType}
              template={template}
              editable={editable}
              scopeQuery={scopeQuery}
              onTemplate={workspace.editTemplate}
              prepareImage={workspace.ensureOverride}
              onImageChanged={workspace.mergeUpload}
            />
          ) : panelOpen ? (
            <div
              className={
                // Below the document on a small screen, beside it on a wide one.
                "order-last flex h-[45%] shrink-0 flex-col border-t border-border " +
                "desktop:order-none desktop:h-auto desktop:w-[380px] desktop:border-t-0 desktop:border-r"
              }
            >
              <div className="slim-scroll min-h-0 flex-1 overflow-y-auto">
                <ConfigPanel
                  documentType={documentType}
                  template={template}
                  branding={branding}
                  editable={editable}
                  scopeQuery={scopeQuery}
                  signatoryBranchId={signatoryBranchId}
                  fallback={preview?.resolution.fallback ?? null}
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
                  aria-expanded={showingAll}
                  icon={
                    showingAll ? (
                      <PanelLeftClose aria-hidden="true" className="size-4" />
                    ) : (
                      <PanelLeftOpen aria-hidden="true" className="size-4" />
                    )
                  }
                  onClick={() => {
                    editor.select(null);
                    setPanelOpen(!showingAll);
                  }}
                >
                  {showingAll ? "Hide settings" : "All settings"}
                </Button>
                <span className="truncate text-caption text-ink-muted">
                  {dirty ? "Unsaved changes" : "All changes saved"}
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
        </div>
      )}

      <ConfirmDialog
        open={confirmingReset}
        title={branchId === null ? "Reset this template?" : "Go back to the laboratory’s template?"}
        consequence={
          (branchId === null
            ? "This puts back the built-in layout and removes any header, footer or full-page artwork from this document. Your laboratory’s saved name, logo and colours stay."
            : "This branch will print the laboratory’s template instead of its own.") +
          ` Unsaved changes are lost. ${GIVEN_OUT[documentType]}`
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
  if (usesLetterhead(template) && template.pageImageFileId === null) {
    return "Upload your letterhead to save, or choose “Design it here”.";
  }

  const needs =
    template.headerMode === "UPLOAD" && template.headerFileId === null
      ? "a header image"
      : template.footerMode === "UPLOAD" && template.footerFileId === null
        ? "a footer image"
        : null;

  return needs === null
    ? null
    : `Upload ${needs} under All settings before saving, or choose another option there.`;
}
