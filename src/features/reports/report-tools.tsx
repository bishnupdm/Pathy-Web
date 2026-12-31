"use client";

import { useState } from "react";
import { FileText, Printer } from "lucide-react";

import { apiBlob } from "@/lib/api-client";
import { showPdf } from "@/lib/open-pdf";
import { printBlob } from "@/lib/print-pdf";
import { Button } from "@/components/ui/button";
import { MenuItem, MenuLabel, MenuSeparator, MenuTick } from "@/components/ui/menu";
import { renderFailure } from "./types";
import type { Report, ReportVersion } from "./types";
import type { VersionPdf } from "./use-version-pdf";

/** What can be chosen besides a version. */
export const LIVE = "live";

export interface ReportTools {
  busy: "print" | "open" | null;
  /** The document is on its way, so there is nothing to print or open yet. */
  waiting: boolean;
  print: () => void;
  open: () => void;
}

/**
 * Printing and opening the copy that is chosen — docs/UI_IMPLEMENTATION_PLAN.md §BN.
 *
 * What the page has already fetched is used again. On the History tab nothing has been,
 * so it is fetched then.
 */
export function useReportTools({
  report,
  pdf,
  waiting,
  onPage,
  onError,
}: {
  report: Report | undefined;
  pdf: VersionPdf;
  waiting: boolean;
  /** The live document is drawn on the page, so the browser prints it from there. */
  onPage: boolean;
  onError: (message: string | null) => void;
}): ReportTools {
  const [busy, setBusy] = useState<ReportTools["busy"]>(null);

  async function run(what: "print" | "open") {
    onError(null);
    // `@media print` swaps in its copy.
    if (what === "print" && onPage) return window.print();

    setBusy(what);
    try {
      const bytes =
        pdf.bytes ??
        (await apiBlob(pdf.path ?? `/api/v1/orders/${report?.orderId ?? ""}/report/preview.pdf`));
      if (what === "print") await printBlob(bytes);
      else showPdf(bytes);
    } catch (caught) {
      onError(renderFailure(caught, "The document could not be made. Try again.").message);
    } finally {
      setBusy(null);
    }
  }

  return { busy, waiting, print: () => void run("print"), open: () => void run("open") };
}

/** Beside the buttons that send it, once it has been released (asked for on 2026-12-31). */
export function PrintReport({ tools }: { tools: ReportTools }) {
  return (
    <Button
      type="button"
      variant="primary"
      aria-label="Print report"
      icon={<Printer aria-hidden="true" className="size-4" />}
      loading={tools.busy === "print"}
      loadingLabel="Preparing…"
      disabled={tools.waiting || tools.busy !== null}
      onClick={tools.print}
    >
      <span>
        Print<span className="max-tablet:hidden"> report</span>
      </span>
    </Button>
  );
}

/**
 * What is seldom wanted about the document, for the `⋯` menu.
 *
 * The versions are there only while there is something to choose: a report that was never
 * corrected has none, and that is nearly every report.
 */
export function ReportMenuItems({
  report,
  versions,
  selected,
  unreported,
  tools,
  onSelect,
}: {
  report: Report;
  versions: readonly ReportVersion[];
  /** The version being shown. Null means the live document. */
  selected: ReportVersion | null;
  /** Tests of the case are not on the report yet, so a preview would show more. */
  unreported: boolean;
  tools: ReportTools;
  /** A version's id, or `LIVE`. */
  onSelect: (choice: string) => void;
}) {
  const live = selected === null;
  const released = report.status === "RELEASED";

  const choices = versions.map(({ id, versionNumber }) => ({
    value: id,
    label:
      `Version ${String(versionNumber)}` +
      (versions.length > 1 && id === report.currentVersionId ? " (current)" : ""),
  }));
  if (live || (unreported && !released)) {
    choices.push({ value: LIVE, label: "Preview of current results" });
  }
  const chosen = live ? LIVE : selected.id;

  return (
    <>
      {/* Before it is released the button is for releasing it. */}
      {released ? null : (
        <MenuItem disabled={tools.waiting || tools.busy !== null} onSelect={tools.print}>
          <Printer aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
          Print report
        </MenuItem>
      )}
      <MenuItem disabled={tools.waiting || tools.busy !== null} onSelect={tools.open}>
        <FileText aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
        Open PDF
      </MenuItem>

      {choices.length > 1 ? (
        <>
          <MenuSeparator />
          <MenuLabel>Version shown</MenuLabel>
          {choices.map(({ value, label }) => (
            <MenuItem key={value} checked={value === chosen} onSelect={() => onSelect(value)}>
              <MenuTick selected={value === chosen} />
              {label}
            </MenuItem>
          ))}
        </>
      ) : null}
    </>
  );
}
