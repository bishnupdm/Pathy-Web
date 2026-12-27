"use client";

import { useEffect, useState } from "react";
import { ExternalLink, FileWarning, Lock, Printer } from "lucide-react";

import { apiBlob } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FILTER_CONTROL } from "@/components/ui/filter-bar";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { Select } from "@/components/ui/select";
import { ReportPaper } from "./report-paper";
import { ReportSheet } from "./report-sheet";
import { renderFailure, versionState } from "./types";
import type { ReportDocument } from "./document-model";
import type { RenderFailure, Report, ReportVersion } from "./types";

/**
 * The document itself, on the screen that acts on it.
 *
 * ## Two things on one screen, and the line between them
 *
 * **The live document is drawn here**, by `ReportSheet`, from the same
 * `ReportDocument` the PDF is rendered from — asked for directly on
 * 2026-12-21. It needs no Chromium, it shows the pending form of a test
 * nobody has reported yet, and it is what the browser's own Print produces.
 *
 * **A version is what it held when it was made.** `GET
 * /reports/:id/versions/:id/pdf` draws it from the details and design locked
 * into that version, and this pane embeds that PDF. Drawing it here from
 * current results would put a document on screen that nobody was ever given:
 * the results may have been amended since, and the patient holds the old one.
 *
 * So the selector switches between a *rendering of now* and an *artifact
 * from then*, and the note beside it says which is on screen.
 *
 * **The live document carries the laboratory's template**, because
 * `GET /orders/:id/report/preview` resolves the chrome live rather than
 * from a stamp. Editing a template in Settings therefore shows here on the
 * next load, while every version keeps the chrome it was made with. This pane drew the live document *without* `chrome` until
 * 2026-12-24, so the screen showed the unbranded fallback letterhead while
 * its own hidden print copy — and the PDF — showed the template.
 *
 * ## 503 is not an error in the request
 *
 * Rendering needs Chromium; with none the server answers 503 precisely
 * because the request was fine and a dependency was not. `renderFailure`
 * already draws that distinction and passes the server's own message
 * through — it names both fixes, and whoever reads it is deploying. It now
 * only reaches a version and the optional PDF of the live document:
 * reading the report on screen no longer depends on a browser binary.
 */
export function ReportPreviewPane({
  report,
  versions,
  selected,
  onSelect,
  document: model,
  documentError,
}: {
  report: Report;
  versions: readonly ReportVersion[];
  /** The version being shown. Null means "the live document of the order". */
  selected: ReportVersion | null;
  onSelect: (version: ReportVersion | null) => void;
  /**
   * The live document, which the page asks for only while it is the one
   * shown. Null while it is in flight, or where the `reports` feature is off — the pane says so
   * rather than showing an empty sheet.
   */
  document: ReportDocument | null;
  /**
   * Why there is no document, where there is none.
   *
   * A laboratory with the `reports` feature off gets a refusal here and
   * never a model, and a pane that only knew "null" would wait for it for
   * ever.
   */
  documentError: string | null;
}) {
  /**
   * What has settled, and for which document.
   *
   * One state rather than three, keyed by the path it was fetched for, so
   * "still loading" is **derived** — `settled.path !== path` — instead of a
   * `setLoading(true)` in the effect body. That matters beyond the lint
   * rule: a flag set synchronously and cleared asynchronously can be left
   * standing by an abort, and this cannot get out of step with the request
   * it describes because it *is* the request it describes.
   */
  const [settled, setSettled] = useState<{
    path: string;
    url: string | null;
    failure: RenderFailure | null;
  } | null>(null);

  const live = selected === null;

  /**
   * The bytes to embed, or null when the document is being drawn here.
   *
   * A live document is React; only a version is fetched. That is
   * also what makes this screen readable with no Chromium on the host —
   * the render is a deployment dependency of the *artifact*, not of
   * reading a result.
   */
  const path = live ? null : `/api/v1/reports/${report.id}/versions/${selected.id}/pdf`;

  useEffect(() => {
    if (path === null) return;

    const controller = new AbortController();
    let url: string | null = null;

    apiBlob(path, { signal: controller.signal })
      .then((blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setSettled({ path, url, failure: null });
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        // An abort is this pane moving on, not a failure to show.
        if (caught instanceof DOMException && caught.name === "AbortError") return;
        setSettled({
          path,
          url: null,
          failure: renderFailure(caught, "The document could not be fetched."),
        });
      });

    return () => {
      controller.abort();
      // Revoked as soon as this pane stops pointing at it. Without this a
      // pathologist stepping through six versions leaves six whole PDFs
      // alive for as long as the tab is open.
      if (url !== null) URL.revokeObjectURL(url);
    };
  }, [path]);

  const current = settled?.path === path ? settled : null;
  const loading = current === null;
  const source = current?.url ?? null;
  const failure = current?.failure ?? null;

  return (
    <Surface level="outline" className="flex min-h-0 flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-md border-b border-border bg-card-header px-lg py-md">
        <div className="flex flex-wrap items-center gap-md">
          <label className="flex items-center gap-sm text-small text-ink-secondary">
            <span className="sr-only-label">Version shown</span>
            <Select
              aria-label="Version shown"
              value={selected?.id ?? "live"}
              onChange={(event) => {
                const next = event.target.value;
                onSelect(next === "live" ? null : (versions.find((v) => v.id === next) ?? null));
              }}
              className={FILTER_CONTROL}
            >
              {versions.map((version) => (
                <option key={version.id} value={version.id}>
                  Version {version.versionNumber}
                  {version.id === report.currentVersionId ? " (current)" : ""}
                </option>
              ))}
              {/* Only offered where it means something: an order with no
                  report yet, or one whose results have moved on since the
                  last version was made. */}
              <option value="live">Preview of current results</option>
            </Select>
          </label>

          <VersionNote report={report} version={selected} />
        </div>

        {live ? (
          <div className="flex items-center gap-sm">
            {/* The browser's own pipeline over the sheet on this page, so
                it works with nothing installed. `@media print` in
                `globals.css` swaps the framed copy for the print one. */}
            <Button
              type="button"
              size="sm"
              icon={<Printer aria-hidden="true" className="size-4" />}
              disabled={model === null}
              onClick={() => {
                window.print();
              }}
            >
              Print
            </Button>
            <PdfButton orderId={report.orderId} />
          </div>
        ) : source === null ? null : (
          <Button
            type="button"
            size="sm"
            icon={<ExternalLink aria-hidden="true" className="size-4" />}
            onClick={() => window.open(source, "_blank", "noopener")}
          >
            Open PDF
          </Button>
        )}
      </div>

      {live ? (
        documentError !== null ? (
          <div className="p-lg">
            <Alert tone="warning" title="The document could not be assembled">
              {documentError}
            </Alert>
          </div>
        ) : model === null ? (
          <PaperSkeleton label="Assembling the document" />
        ) : (
          <div className="min-h-0 flex-1 overflow-auto bg-surface-subtle p-lg">
            <ReportPaper>
              <ReportSheet document={model} chrome={model.chrome} />
            </ReportPaper>
          </div>
        )
      ) : failure ? (
        <div className="p-lg">
          <Alert tone={failure.tone} title={failure.title}>
            {failure.message}
          </Alert>
        </div>
      ) : loading ? (
        <PaperSkeleton label="Making the PDF" />
      ) : source === null ? (
        <div className="flex min-h-100 items-center justify-center gap-sm p-lg text-small text-ink-muted">
          <FileWarning aria-hidden="true" className="size-5" />
          Nothing to show.
        </div>
      ) : (
        // A real embedded PDF, not a picture of one: it keeps the browser's
        // own zoom, search and print, which is what somebody checking a
        // reference range before signing actually needs. The fragment asks the
        // viewer to leave its page list closed, which took a third of the width,
        // and to fit the page to what is left.
        <iframe
          key={source}
          src={`${source}#navpanes=0&view=FitH`}
          title={`${report.reportNumber}, version ${String(selected?.versionNumber ?? "")}`}
          className={`w-full border-0 bg-surface-subtle ${PAPER_HEIGHT}`}
        />
      )}
    </Surface>
  );
}

/** What is left of the window under the page's header, so the document scrolls and the page does not. */
const PAPER_HEIGHT = "h-[calc(100dvh-310px)] min-h-150";

/** The document's own size while it loads, so nothing moves when it arrives. */
function PaperSkeleton({ label }: { label: string }) {
  return (
    <SkeletonRegion
      label={label}
      className={`flex justify-center overflow-hidden bg-surface-subtle p-lg ${PAPER_HEIGHT}`}
    >
      <div className="flex h-full w-full max-w-[794px] flex-col gap-lg bg-surface p-xxl">
        <Skeleton className="h-10 w-2/5" />
        <Skeleton className="h-20 w-full" />
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-4 w-full" />
        ))}
      </div>
    </SkeletonRegion>
  );
}

/**
 * The server's rendering of the same document, on demand.
 *
 * The sheet on this page and `ReportHtmlService` lay out one
 * `ReportDocument`, so this cannot say anything the screen does not. It
 * exists because a browser print depends on the operator's own page setup —
 * margins, headers, scale — and a laboratory handing a patient paper wants
 * geometry it fixed rather than whatever that machine was last set to.
 *
 * Not an `<a href>`: the route needs an `Authorization` header and the
 * access token lives in a module variable rather than a cookie, so a
 * browser following a link would send neither (docs/API.md §9).
 *
 * A 503 here is a deployment fact — no Chromium — and is reported as one.
 * The screen and its Print button are unaffected by it, which is why this
 * is the second control rather than the first.
 */
function PdfButton({ orderId }: { orderId: string }) {
  const [failure, setFailure] = useState<RenderFailure | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        loading={busy}
        loadingLabel="Rendering…"
        icon={<ExternalLink aria-hidden="true" className="size-4" />}
        onClick={() => {
          setBusy(true);
          setFailure(null);

          apiBlob(`/api/v1/orders/${orderId}/report/preview.pdf`)
            .then((blob) => {
              const url = URL.createObjectURL(blob);
              window.open(url, "_blank", "noopener");
              // Revoked once the new tab has had time to read it.
              setTimeout(() => {
                URL.revokeObjectURL(url);
              }, 60_000);
            })
            .catch((caught: unknown) => {
              setFailure(renderFailure(caught, "The document could not be rendered."));
            })
            .finally(() => {
              setBusy(false);
            });
        }}
      >
        Open PDF
      </Button>

      {failure === null ? null : (
        <span role="alert" className="text-caption text-error">
          {failure.title}
        </span>
      )}
    </>
  );
}

/**
 * What the version on screen *is*, in words.
 *
 * Four states and the distinction that matters is between the two released
 * ones — the document the patient holds now, and one they may still be
 * holding. `versionState` already draws it; this says it beside the
 * selector so nobody has to scroll to the history to find out which they
 * are reading.
 */
function VersionNote({ report, version }: { report: Report; version: ReportVersion | null }) {
  if (version === null) {
    return (
      <span className="text-caption text-ink-muted">
        Drawn from the results as they are now. Not a saved version.
      </span>
    );
  }

  const state = versionState(report, version);

  if (state === "SEALED") {
    return (
      <span className="flex items-center gap-xs text-caption text-ink-secondary">
        <Lock aria-hidden="true" className="size-3.5 shrink-0" />
        Released {formatDateTime(version.releasedAt)}. Its details are locked, and the PDF is always
        made from them.
      </span>
    );
  }

  if (state === "SUPERSEDED") {
    return (
      <span className="text-caption font-semibold text-error">
        Superseded. The patient may still be holding this.
      </span>
    );
  }

  if (state === "SUPERSEDING") {
    return (
      <span className="text-caption font-semibold text-error">
        A correction that has not been released.
      </span>
    );
  }

  return <span className="text-caption text-ink-muted">Generated, not yet released.</span>;
}
