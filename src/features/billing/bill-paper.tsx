"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import type { BillPageSize } from "./print-preference";

/**
 * The frame the bill preview sits in, scaled to the width it actually has
 * (docs/UI_IMPLEMENTATION_PLAN.md §T.9).
 *
 * ## Why anything has to measure
 *
 * The sheet is laid out in millimetres, because it is going on paper and a
 * document laid out in pixels is laid out against an assumed screen
 * (`globals.css`, "Why the sheet is sized in millimetres"). A5 is 148mm,
 * which CSS resolves to 559px — wider than the document column at every
 * width this page lays out for, and wider still on A4. What the reader saw
 * was a sheet clipped down its right edge with a horizontal scrollbar under
 * it.
 *
 * The two alternatives are both worse. Letting the sheet **reflow** to the
 * column — percentage widths, a smaller base size — would make the preview
 * break its lines somewhere the printed page does not, which is the one
 * thing a preview must never do (§T.7 note 1). Widening the column until
 * 559px fits would take the width from the money, and would still fail
 * below 1440px where there is no width to take.
 *
 * So the sheet keeps its millimetres and is **scaled**, which is what every
 * print preview does. Nothing about the document changes: this is a view
 * transform on a facsimile, and `.bill-print-only` — the copy that actually
 * prints — is a different element that this never touches.
 *
 * ## The arithmetic is CSS's own, not a guess
 *
 * A CSS millimetre is defined as 1/25.4 inch and a CSS pixel as 1/96 inch,
 * so 148mm is exactly 559.37px in every browser regardless of the physical
 * display. The natural width is therefore derived from the page size rather
 * than measured off the sheet — measuring an element that is *already*
 * zoomed is how this kind of code ends up oscillating.
 *
 * ## It never magnifies
 *
 * `Math.min(1, …)`: a column wider than the sheet shows the sheet at its
 * own size, centred. Blowing an 8.5pt document up to fill a 900px column
 * would make the preview a worse guide to the paper than it is now.
 */

/** 1 CSS px = 1/96 in; 1 CSS mm = 1/25.4 in. Both are exact, by definition. */
const MM_TO_PX = 96 / 25.4;

const SHEET_WIDTH_MM: Record<BillPageSize, number> = { A5: 148, A4: 210 };

export function BillPaper({ pageSize, children }: { pageSize: BillPageSize; children: ReactNode }) {
  const tray = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);

  /**
   * `useLayoutEffect`, so the first paint is already at the right scale.
   *
   * It is safe here despite the server render: the page holds `document` at
   * null until its fetch resolves, so this subtree only ever mounts in a
   * browser.
   */
  useLayoutEffect(() => {
    const element = tray.current;
    if (element === null) return;

    const natural = SHEET_WIDTH_MM[pageSize] * MM_TO_PX;

    const measure = (available: number) => {
      // Guarded: a tray inside a `display: none` ancestor measures 0, and a
      // zero scale would make the sheet vanish rather than wait.
      if (available <= 0) return;
      setFit(Math.min(1, available / natural));
    };

    // Measured once up front: an observer fires on `observe`, but only
    // after layout, and this is what settles the very first paint.
    measure(element.clientWidth);

    // Feature-detected rather than assumed. Every browser this ships to has
    // `ResizeObserver`, but jsdom does not, and a preview frame is not
    // worth a crash in anything that lacks it — the window's own resize is
    // a coarser version of the same signal, since the tray is a grid track
    // and the grid is sized by the viewport.
    if (typeof ResizeObserver === "undefined") {
      const onResize = () => measure(element.clientWidth);
      window.addEventListener("resize", onResize);
      return () => window.removeEventListener("resize", onResize);
    }

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) measure(entry.contentRect.width);
    });

    observer.observe(element);

    return () => observer.disconnect();
  }, [pageSize]);

  return (
    <div
      ref={tray}
      className="bill-paper"
      data-page-size={pageSize}
      style={{ "--bill-fit": fit } as CSSProperties}
    >
      {children}
    </div>
  );
}
