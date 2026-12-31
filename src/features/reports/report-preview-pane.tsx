"use client";

import type { ReactNode } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { ReportPaper } from "./report-paper";
import { ReportSheet } from "./report-sheet";
import { LIVE } from "./report-tools";
import { versionState } from "./types";
import type { ReportDocument } from "./document-model";
import type { Report, ReportVersion } from "./types";
import type { VersionPdf } from "./use-version-pdf";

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
 * /reports/:id/versions/:id/pdf` draws it from the details locked into that
 * version, and this pane embeds that PDF. Drawing it here from
 * current results would put a document on screen that nobody was ever given:
 * the results may have been amended since, and the patient holds the old one.
 *
 * **Every version is in the template as it is now** (§BO), here and in what the patient
 * opens, so that a new letterhead is seen without choosing anything. What it says is
 * what it held when it was made.
 *
 * **The live document carries the laboratory's template**, because
 * `GET /orders/:id/report/preview` resolves the chrome live rather than
 * from a stamp. This pane drew it *without* `chrome` until
 * 2026-12-24, so the screen showed the unbranded fallback letterhead while
 * its own hidden print copy — and the PDF — showed the template.
 *
 * ## 503 is not an error in the request
 *
 * Rendering needs Chromium; with none the server answers 503 precisely
 * because the request was fine and a dependency was not. `renderFailure`
 * already draws that distinction and passes the server's own message
 * through — it names both fixes, and whoever reads it is deploying. The live
 * document needs no such thing, so it is offered in its place.
 */
export function ReportPreviewPane({
  report,
  selected,
  pdf,
  onSelect,
  document: model,
  documentError,
}: {
  report: Report;
  /** The version being shown. Null means "the live document of the order". */
  selected: ReportVersion | null;
  /** That version's PDF. */
  pdf: VersionPdf;
  /** A version's id, `LIVE`, or null for the current one. */
  onSelect: (choice: string | null) => void;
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
  if (selected === null) {
    if (documentError !== null) {
      return (
        <Alert tone="warning" title="The document could not be assembled">
          {documentError}
        </Alert>
      );
    }

    return (
      <div className="flex flex-col gap-md">
        <Another onBack={() => onSelect(null)}>A preview of the results as they are now.</Another>
        {model === null ? (
          <PaperSkeleton label="Assembling the document" />
        ) : (
          <div className="overflow-auto rounded-xl border border-border bg-surface-subtle p-lg">
            <ReportPaper>
              <ReportSheet document={model} chrome={model.chrome} />
            </ReportPaper>
          </div>
        )}
      </div>
    );
  }

  if (pdf.failure !== null) {
    return (
      <Alert
        tone={pdf.failure.tone}
        title={pdf.failure.title}
        action={
          <Button type="button" size="sm" onClick={() => onSelect(LIVE)}>
            Show a preview
          </Button>
        }
      >
        {pdf.failure.message}
      </Alert>
    );
  }

  return (
    <div className="flex flex-col gap-md">
      {versionState(report, selected) === "SUPERSEDED" ? (
        <Another tone="warning" onBack={() => onSelect(null)}>
          Version {selected.versionNumber}, an earlier one. The patient may still have it.
        </Another>
      ) : null}

      {pdf.url === null ? (
        <PaperSkeleton label="Making the PDF" />
      ) : (
        // A real embedded PDF, not a picture of one, so that its words can be found
        // and copied. The fragment asks the browser to leave its own bar away: the page
        // prints it, and opened from there it has every tool the browser has. No
        // wider than is read easily, or a page would fill a wide screen many times over.
        <iframe
          key={pdf.url}
          src={`${pdf.url}#toolbar=0&navpanes=0&view=FitH`}
          title={`${report.reportNumber}, version ${String(selected.versionNumber)}`}
          className={`mx-auto block w-full max-w-250 rounded-lg border-0 ${PAPER_HEIGHT}`}
        />
      )}
    </div>
  );
}

/**
 * What is on screen is not the report as it stands. The choice is made in a menu that is
 * closed again, so the page has to say it, and lead back.
 */
function Another({
  tone = "info",
  onBack,
  children,
}: {
  tone?: "info" | "warning";
  onBack: () => void;
  children: ReactNode;
}) {
  return (
    <Alert
      tone={tone}
      action={
        <Button type="button" size="sm" onClick={onBack}>
          Show current report
        </Button>
      }
    >
      {children}
    </Alert>
  );
}

/** What is left of the window under the page's header, so the document scrolls and the page does not. */
const PAPER_HEIGHT = "h-[calc(100dvh-230px)] min-h-150";

/** The document's own size while it loads, so nothing moves when it arrives. */
function PaperSkeleton({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label} className={`flex justify-center overflow-hidden ${PAPER_HEIGHT}`}>
      <div className="flex h-full w-full max-w-250 flex-col gap-lg rounded-lg bg-surface p-xxl">
        <Skeleton className="h-10 w-2/5" />
        <Skeleton className="h-20 w-full" />
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-4 w-full" />
        ))}
      </div>
    </SkeletonRegion>
  );
}
