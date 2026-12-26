"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";

import { BillPreview } from "@/features/billing/bill-preview";
import { ReceiptPreview } from "@/features/billing/receipt-preview";
import { ReportSheet } from "@/features/reports/report-sheet";
import type { BillDocument } from "@/features/billing/bill-document";
import type { ReceiptDocument } from "@/features/billing/receipt-document";
import type { ReportDocument } from "@/features/reports/document-model";
import { IconButton } from "@/components/ui/icon-button";
import type { ChromeEdit } from "./editable";
import type { DocumentChrome, DocumentType } from "./types";
import type { SampleDocument } from "./use-workspace";

/** 1 CSS px = 1/96 in; 1 CSS mm = 1/25.4 in. Both exact, by definition. */
const MM_TO_PX = 96 / 25.4;

/** The zoom stops. Coarse on purpose — a continuous slider here is fiddling. */
const STEPS = [0.5, 0.65, 0.8, 1, 1.25, 1.5] as const;

/**
 * The document, at the size it will be printed
 * (docs/UI_IMPLEMENTATION_PLAN.md §AD.10).
 *
 * ## It is the real component, not a picture of one
 *
 * `ReportSheet`, `BillPreview` and `ReceiptPreview` are the components that
 * draw a real report, a real bill and a real receipt. They are given the
 * sample document and the resolved chrome, and that is all that differs
 * between this screen and the live ones. A preview drawn by a fourth
 * component would be a fourth thing to keep in step, and the first
 * divergence would be discovered on paper.
 *
 * ## Fit, then zoom
 *
 * A4 is 210mm — 794px, wider than this column at every width the workspace
 * lays out for. Letting the sheet reflow would make the preview break its
 * lines somewhere the printed page does not, which is the one thing a
 * preview must never do. So it keeps its millimetres and is scaled, as
 * every print preview is: `Fit` measures the tray, the two steppers move
 * through fixed stops, and `zoom` rather than `transform: scale()` because
 * a transform leaves the layout box at full size and a sheet painted at 70%
 * would still reserve 297mm of page beneath it.
 *
 * The same arrangement as `ReportPaper` and `BillPaper`, which did this
 * first; what is added here is the explicit control, because somebody
 * checking a 4mm change to a header band needs to get closer than fit.
 */
export function PreviewPane({
  documentType,
  chrome,
  document,
  refreshing,
  compact,
  edit,
}: {
  documentType: DocumentType;
  chrome: DocumentChrome;
  document: SampleDocument;
  /** A newer preview is in flight. */
  refreshing: boolean;
  /** Editing, when the workspace is in edit mode. */
  edit?: ChromeEdit;
  /** Settings are open below this on a small screen, so room is short. */
  compact: boolean;
}) {
  const tray = useRef<HTMLDivElement>(null);
  /** An explicit zoom, or null to keep fitting the tray. */
  const [zoom, setZoom] = useState<number | null>(null);
  const [fit, setFit] = useState(1);

  const widthMm = chrome.page.size === "A4" ? 210 : 148;

  // `useLayoutEffect`, so the first paint is already at the right scale.
  // Safe despite the server render: the page holds the preview at null
  // until its fetch resolves, so this subtree only ever mounts in a browser.
  useLayoutEffect(() => {
    const element = tray.current;
    if (element === null) return;

    const natural = widthMm * MM_TO_PX;

    const measure = (available: number) => {
      // Guarded: a tray inside a `display: none` ancestor measures 0, and a
      // zero scale would make the sheet vanish rather than wait.
      if (available <= 0) return;
      setFit(Math.min(1, (available - 32) / natural));
    };

    measure(element.clientWidth);

    // Feature-detected rather than assumed: jsdom has no `ResizeObserver`.
    if (typeof ResizeObserver === "undefined") {
      const onResize = () => {
        measure(element.clientWidth);
      };
      window.addEventListener("resize", onResize);
      return () => {
        window.removeEventListener("resize", onResize);
      };
    }

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry !== undefined) measure(entry.contentRect.width);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [widthMm]);

  const scale = zoom ?? fit;

  /** Bands whose contents do not fit the height they were given. */
  const [crowded, setCrowded] = useState<string[]>([]);

  useLayoutEffect(() => {
    const element = tray.current;
    if (element === null) return;

    const next = [...element.querySelectorAll<HTMLElement>("[data-doc-band]")]
      .filter(overflows)
      .map((band) => band.dataset.docBand ?? "");
    setCrowded((current) => (current.join() === next.join() ? current : next));
  }, [chrome, edit, scale]);

  /** The stop nearest the current scale, so `Fit` can be stepped away from. */
  const index = Math.max(
    0,
    STEPS.findIndex((step) => step >= scale - 0.001),
  );

  const stepTo = (next: number) => {
    setZoom(STEPS[Math.min(STEPS.length - 1, Math.max(0, next))] ?? 1);
  };

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col" aria-label="Document preview">
      <div
        className={`${compact ? "hidden desktop:flex" : "flex"} items-center justify-between gap-md border-b border-border px-lg py-sm`}
      >
        <div className="flex min-w-0 items-baseline gap-sm">
          <span className="text-label text-ink">Preview</span>
          <span className="truncate text-caption text-ink-muted">
            {edit === undefined
              ? "Sample patient"
              : "Sample patient · click the header or footer to change it"}
            {/* A full-bleed letterhead is clipped to a page on screen, so
                the pane says which page this is rather than letting a
                reader think the rest of the report went missing. */}
            {chrome.pageImage === null ? "" : " · page 1"}
            {refreshing ? " · updating…" : ""}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-xs">
          <IconButton
            label="Zoom out"
            size="sm"
            icon={<Minus aria-hidden="true" className="size-4" />}
            onClick={() => {
              stepTo(index - 1);
            }}
          />
          <span className="w-12 text-center text-caption text-ink-secondary tabular-nums">
            {Math.round(scale * 100)}%
          </span>
          <IconButton
            label="Zoom in"
            size="sm"
            icon={<Plus aria-hidden="true" className="size-4" />}
            onClick={() => {
              stepTo(index + 1);
            }}
          />
          <IconButton
            label="Fit to width"
            size="sm"
            icon={<Maximize2 aria-hidden="true" className="size-4" />}
            onClick={() => {
              setZoom(null);
            }}
          />
        </div>
      </div>

      {crowded.length === 0 ? null : (
        <p
          role="status"
          className="border-b border-border bg-warning-soft px-lg py-sm text-caption text-warning"
        >
          The {crowded.join(" and the ")} {crowded.length === 1 ? "is" : "are"} too short for what
          is in {crowded.length === 1 ? "it" : "them"}, so it will print over the rest of the page.
          Make the band taller, or show less in it.
        </p>
      )}

      <div
        ref={tray}
        // `contain: content` — layout, paint and style. The tray has a
        // bounded box from the flex column, so this is the element that can
        // carry containment; `.template-paper` cannot size itself and so
        // cannot contain its own scaled child.
        className="slim-scroll [contain:content] min-h-0 flex-1 overflow-auto bg-canvas px-lg py-lg"
        aria-busy={refreshing}
      >
        <div className="flex justify-center">
          <div
            className="template-paper"
            style={{ "--template-fit": scale, opacity: refreshing ? 0.75 : 1 } as CSSProperties}
          >
            {documentType === "REPORT" ? (
              <ReportSheet document={document as ReportDocument} chrome={chrome} edit={edit} />
            ) : documentType === "INVOICE" ? (
              <BillPreview document={document as BillDocument} chrome={chrome} edit={edit} />
            ) : (
              <ReceiptPreview document={document as ReceiptDocument} chrome={chrome} edit={edit} />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * Whether a band's printed contents are taller than the band.
 *
 * Measured on a copy with the "Add a…" prompts taken out, because those are
 * on the page only while it is being edited.
 */
function overflows(band: HTMLElement): boolean {
  const copy = band.cloneNode(true) as HTMLElement;
  for (const prompt of copy.querySelectorAll("[data-doc-empty]")) {
    (prompt.closest("li") ?? prompt).remove();
  }
  copy.style.visibility = "hidden";
  band.after(copy);

  const box = copy.getBoundingClientRect();
  const spills = [...copy.children].some((child) => {
    if (window.getComputedStyle(child).position === "absolute") return false;
    const rect = child.getBoundingClientRect();
    return rect.height > 0 && (rect.top < box.top - 1 || rect.bottom > box.bottom + 1);
  });
  copy.remove();
  return spills;
}
