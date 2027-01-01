"use client";

import { useLayoutEffect, useState } from "react";
import type { CSSProperties, RefObject } from "react";

import { BillPreview } from "@/features/billing/bill-preview";
import { ReceiptPreview } from "@/features/billing/receipt-preview";
import { ReportSheet } from "@/features/reports/report-sheet";
import type { BillDocument } from "@/features/billing/bill-document";
import type { ReceiptDocument } from "@/features/billing/receipt-document";
import type { ReportDocument } from "@/features/reports/document-model";
import type { ChromeEdit } from "./editable";
import type { DocumentChrome, DocumentType, PageSize } from "./types";
import type { SampleDocument } from "./use-workspace";

/** 1 CSS px = 1/96 in; 1 CSS mm = 1/25.4 in. Both exact, by definition. */
const MM_TO_PX = 96 / 25.4;

/**
 * How far a sheet has to shrink to fit the tray it lies in, and never more
 * than its own size. `gutter` is what the tray keeps free at its two sides.
 */
export function useSheetFit(
  tray: RefObject<HTMLElement | null>,
  size: PageSize,
  gutter: number,
): number {
  const [fit, setFit] = useState(1);
  const widthMm = size === "A4" ? 210 : 148;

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
      setFit(Math.min(1, (available - gutter) / natural));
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
  }, [gutter, tray, widthMm]);

  return fit;
}

/**
 * The sample document in a template, on its paper.
 *
 * The real component of each, given the sample and the resolved chrome. The
 * editor and the cards that lead to it draw the same one.
 */
export function SampleSheet({
  documentType,
  chrome,
  document,
  scale,
  dimmed = false,
  edit,
}: {
  documentType: DocumentType;
  chrome: DocumentChrome;
  document: SampleDocument;
  scale: number;
  /** A newer drawing is on its way. */
  dimmed?: boolean;
  /** Editing, where the sheet is the editor. */
  edit?: ChromeEdit;
}) {
  return (
    <div
      className="template-paper"
      style={{ "--template-fit": scale, opacity: dimmed ? 0.75 : 1 } as CSSProperties}
    >
      {documentType === "REPORT" ? (
        <ReportSheet document={document as ReportDocument} chrome={chrome} edit={edit} />
      ) : documentType === "INVOICE" ? (
        <BillPreview document={document as BillDocument} chrome={chrome} edit={edit} />
      ) : (
        <ReceiptPreview document={document as ReceiptDocument} chrome={chrome} edit={edit} />
      )}
    </div>
  );
}
