"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Printer } from "lucide-react";

import { ApiError, apiData } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { LABELS_PER_SHEET, SHEET, SampleLabel } from "@/features/samples/sample-label";
import type { Sample } from "@/features/samples/types";

/**
 * Printable A4 label sheet — docs/PHASES.md Phase 10.1.
 *
 * Reached with `?orderId=…` (every specimen an order needs, the common case
 * right after placing one) or `?ids=a,b,c` — one sample from its detail
 * screen, or a tray's worth selected on the worklist.
 *
 * ## Why it chunks
 *
 * A selection is not bounded by a sheet. Twenty-two labels laid into one
 * grid would run past the bottom of the A4 and break wherever the printer
 * chose — through the middle of a label, which wastes the whole sheet. So
 * the labels are cut into sheet-sized groups and each group is told to end
 * the page.
 *
 * ## Why there is a start position
 *
 * This is the one thing an A4 label sheet needs that a thermal roll does
 * not. A sheet holds twenty-one labels and an order rarely needs twenty-one
 * specimens, so without an offset every print throws away most of a sheet.
 * Choosing where to start lets the same part-used sheet go back in the
 * printer until it is empty. The blanks before the start position are
 * rendered as empty cells, which is what pushes the real labels down into
 * the unused part of the page.
 *
 * ## Why the page prints itself rather than producing a PDF
 *
 * Server-side PDF generation is Phase 12, and it arrives with file storage
 * and report layouts. A label needs none of that: the browser's own print
 * pipeline renders the same SVG at device resolution, and `@page` fixes the
 * physical geometry. Waiting for Phase 12 would leave a collection room
 * unable to label a tube for no benefit.
 */
export default function SampleLabelsPage() {
  const params = useSearchParams();
  const { can } = useAuth();

  const orderId = params.get("orderId");
  const ids = params.get("ids");

  const [samples, setSamples] = useState<Sample[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  /** 1-based position of the first label on a part-used sheet. */
  const [startAt, setStartAt] = useState(1);

  useEffect(() => {
    const controller = new AbortController();

    const load = async (): Promise<Sample[]> => {
      if (orderId) {
        return apiData<Sample[]>(`/api/v1/orders/${orderId}/samples`, {
          signal: controller.signal,
        });
      }
      if (!ids) return [];

      // One request per id rather than a bulk endpoint: a label sheet is a
      // handful of specimens, and inventing a filter the API does not have
      // would be building ahead for a case that has not appeared.
      return Promise.all(
        ids
          .split(",")
          .filter(Boolean)
          .map((id) => apiData<Sample>(`/api/v1/samples/${id}`, { signal: controller.signal })),
      );
    };

    load()
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setSamples(loaded);
        setError(null);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          caught instanceof ApiError && caught.status === 404
            ? "Those samples do not exist in this laboratory."
            : "Could not load the samples to label.",
        );
        setLoading(false);
      });

    return () => controller.abort();
  }, [orderId, ids]);

  if (!can("sample:read")) {
    return (
      <Alert tone="info" title="No access to samples">
        You do not have permission to view samples. An administrator can grant it.
      </Alert>
    );
  }

  if (loading) return <p className="text-body text-ink-secondary">Preparing labels…</p>;

  if (error) {
    return (
      <Alert tone="error" title="Labels could not be prepared">
        {error}
      </Alert>
    );
  }

  if (samples.length === 0) {
    return (
      <Alert tone="info" title="Nothing to label">
        There are no samples in this selection.
      </Alert>
    );
  }

  // Blank cells before the first label, so a part-used sheet is not wasted.
  // Only the first sheet is part-used; anything after it is fresh stock and
  // starts at label one, which falling out of the chunking below is exactly
  // what should happen.
  const offset = Math.max(0, Math.min(startAt - 1, LABELS_PER_SHEET - 1));
  const cells: (Sample | null)[] = [...Array<null>(offset).fill(null), ...samples];

  const sheets: (Sample | null)[][] = [];
  for (let index = 0; index < cells.length; index += LABELS_PER_SHEET) {
    sheets.push(cells.slice(index, index + LABELS_PER_SHEET));
  }

  return (
    <div className="labels-page flex flex-col gap-xl">
      {/* Controls, and nothing else, are hidden from the printer. */}
      <div className="no-print flex flex-wrap items-end justify-between gap-md">
        <div className="flex flex-col gap-xs">
          <h1 className="text-page-title text-ink">
            {samples.length} label{samples.length === 1 ? "" : "s"}
          </h1>
          <p className="text-small text-ink-secondary">
            Avery L7160 and equivalents — {SHEET.columns} × {SHEET.rows} on A4. Check the printer is
            set to 100% scale, not &ldquo;fit to page&rdquo;.
          </p>
        </div>

        <div className="flex items-end gap-md">
          <label className="flex flex-col gap-xs">
            <span className="text-label text-ink">Start at label</span>
            <input
              type="number"
              min={1}
              max={LABELS_PER_SHEET}
              value={startAt}
              onChange={(event) => setStartAt(Number(event.target.value) || 1)}
              className="h-(--control-height-desktop) w-27.5 rounded-md border border-border-strong bg-surface px-md text-body text-ink"
            />
          </label>

          <Button
            type="button"
            variant="primary"
            icon={<Printer aria-hidden="true" className="size-4" />}
            onClick={() => window.print()}
          >
            Print
          </Button>
        </div>
      </div>

      <p className="no-print text-caption text-ink-muted">
        Counting left to right, top to bottom. Set this to the first unused label so a part-used
        sheet can go back in the printer.
      </p>

      {sheets.map((sheet, sheetIndex) => (
        <div key={`sheet-${String(sheetIndex)}`} className="label-sheet-page">
          {sheets.length > 1 ? (
            <p className="no-print mb-sm text-caption text-ink-muted">
              Sheet {sheetIndex + 1} of {sheets.length}
            </p>
          ) : null}

          <div
            className="label-sheet"
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${String(SHEET.columns)}, ${String(SHEET.labelWidthMm)}mm)`,
              gridAutoRows: `${String(SHEET.labelHeightMm)}mm`,
              columnGap: `${String(SHEET.horizontalGapMm)}mm`,
              rowGap: `${String(SHEET.verticalGapMm)}mm`,
              paddingTop: `${String(SHEET.marginTopMm)}mm`,
              paddingLeft: `${String(SHEET.marginLeftMm)}mm`,
              background: "#ffffff",
            }}
          >
            {sheet.map((sample, index) =>
              sample ? (
                <SampleLabel key={sample.id} sample={sample} />
              ) : (
                // A blank cell, not a gap: it has to occupy a grid slot to
                // push the real labels past the part of the sheet already
                // used.
                <div key={`blank-${String(index)}`} aria-hidden="true" />
              ),
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
