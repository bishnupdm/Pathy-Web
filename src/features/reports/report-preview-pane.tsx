"use client";

import { useEffect, useState } from "react";
import { Download, FileWarning } from "lucide-react";

import { apiBlob } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FILTER_CONTROL } from "@/components/ui/filter-bar";
import { Surface } from "@/components/ui/surface";
import { renderFailure, versionState } from "./types";
import type { RenderFailure, Report, ReportVersion } from "./types";

/**
 * The document itself, on the screen that acts on it.
 *
 * ## Why it embeds the PDF rather than re-drawing the report
 *
 * The obvious implementation is a React component that lays the report out
 * from `GET /orders/:id/report/preview` — the flat document model — exactly
 * as `bill-preview.tsx` lays out a `BillDocument`. It would be faster and
 * it would be wrong here, and `docs/UI_IMPLEMENTATION_PLAN.md` §T.1 says
 * why: *the preview and the paper are one document*. The bill satisfies
 * that by having the browser render both. A report cannot — the paper is
 * rendered by `ReportHtmlService` through Chromium, server-side, and a
 * second layout in the browser would be two renderings of one model, free
 * to disagree about a page break, a reference range or a footnote. That is
 * the defect §T.1 exists to prevent, re-created.
 *
 * So this shows the **actual artifact**. There is one document, and what is
 * on this screen is it.
 *
 * ## A released version is never re-rendered
 *
 * `GET /reports/:id/versions/:versionId/pdf` hands back the stored bytes.
 * That is the whole of Phase 12.2's "a released report renders identically
 * on every later retrieval", and it is why switching versions here can
 * never change what a patient is holding. The only live render is the
 * preview of an order that has no report yet, which is labelled as such.
 *
 * ## 503 is not an error in the request
 *
 * Rendering needs Chromium; with none the server answers 503 precisely
 * because the request was fine and a dependency was not. `renderFailure`
 * already draws that distinction and passes the server's own message
 * through — it names both fixes, and whoever reads it is deploying.
 */
export function ReportPreviewPane({
  report,
  versions,
  selected,
  onSelect,
}: {
  report: Report;
  versions: readonly ReportVersion[];
  /** The version being shown. Null means "the live preview of the order". */
  selected: ReportVersion | null;
  onSelect: (version: ReportVersion | null) => void;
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

  const path =
    selected === null
      ? `/api/v1/orders/${report.orderId}/report/preview.pdf`
      : `/api/v1/reports/${report.id}/versions/${selected.id}/pdf`;

  useEffect(() => {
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

  const live = selected === null;

  return (
    <Surface level="outline" className="flex min-h-0 flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-md border-b border-border px-lg py-md">
        <div className="flex flex-wrap items-center gap-md">
          <label className="flex items-center gap-sm text-small text-ink-secondary">
            <span className="sr-only-label">Version shown</span>
            <select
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
                  {version.id === report.currentVersionId ? " — current" : ""}
                </option>
              ))}
              {/* Only offered where it means something: an order with no
                  report yet, or one whose results have moved on since the
                  last version was stored. */}
              <option value="live">Live preview of current results</option>
            </select>
          </label>

          <VersionNote report={report} version={selected} />
        </div>

        {source === null ? null : (
          <Button
            type="button"
            size="sm"
            icon={<Download aria-hidden="true" className="size-4" />}
            onClick={() => window.open(source, "_blank", "noopener")}
          >
            Open in a new tab
          </Button>
        )}
      </div>

      {failure ? (
        <div className="p-lg">
          <Alert tone={failure.tone} title={failure.title}>
            {failure.message}
          </Alert>
        </div>
      ) : loading ? (
        <div
          role="status"
          aria-live="polite"
          className="flex min-h-100 items-center justify-center p-lg text-small text-ink-muted"
        >
          {live ? "Rendering the document…" : "Fetching the stored document…"}
        </div>
      ) : source === null ? (
        <div className="flex min-h-100 items-center justify-center gap-sm p-lg text-small text-ink-muted">
          <FileWarning aria-hidden="true" className="size-5" />
          Nothing to show.
        </div>
      ) : (
        // A real embedded PDF, not a picture of one: it keeps the browser's
        // own zoom, search and print, which is what somebody checking a
        // reference range before signing actually needs.
        <iframe
          key={source}
          src={source}
          title={
            live
              ? `Live preview of ${report.reportNumber}`
              : `${report.reportNumber}, version ${String(selected?.versionNumber ?? "")}`
          }
          className="min-h-150 w-full flex-1 border-0 bg-surface-subtle"
        />
      )}
    </Surface>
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
        Rendered now from current results. Not a stored document.
      </span>
    );
  }

  const state = versionState(report, version);

  if (state === "SEALED") {
    return (
      <span className="text-caption text-ink-muted">
        Released {formatDateTime(version.releasedAt)}. Sealed — these are the stored bytes.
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
