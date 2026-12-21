"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

/**
 * The frame the report sheet sits in, scaled to the width it actually has.
 *
 * The sheet is laid out in millimetres because it is going on paper, and A4
 * is 210mm — 794px, wider than the document column at every width this page
 * lays out for. Letting it reflow would make the preview break its lines
 * somewhere the printed page does not, which is the one thing a preview
 * must never do; so it keeps its millimetres and is scaled, as every print
 * preview is.
 *
 * `zoom`, not `transform: scale()`: a transform leaves the layout box at
 * full size, so a sheet painted at 70% would still reserve 297mm of page
 * beneath it.
 *
 * The same arrangement as `BillPaper`, which did this first and carries the
 * fuller argument. A4 only here — a report is not printed on A5.
 */

/** 1 CSS px = 1/96 in; 1 CSS mm = 1/25.4 in. Both are exact, by definition. */
const MM_TO_PX = 96 / 25.4;
const SHEET_WIDTH_MM = 210;

export function ReportPaper({ children }: { children: ReactNode }) {
  const tray = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);

  /**
   * `useLayoutEffect`, so the first paint is already at the right scale.
   * Safe despite the server render: the page holds the document at null
   * until its fetch resolves, so this subtree only ever mounts in a browser.
   */
  useLayoutEffect(() => {
    const element = tray.current;
    if (element === null) return;

    const natural = SHEET_WIDTH_MM * MM_TO_PX;

    const measure = (available: number) => {
      // Guarded: a tray inside a `display: none` ancestor measures 0, and a
      // zero scale would make the sheet vanish rather than wait.
      if (available <= 0) return;
      setFit(Math.min(1, available / natural));
    };

    measure(element.clientWidth);

    // Feature-detected rather than assumed: jsdom has no `ResizeObserver`,
    // and a preview frame is not worth a crash in anything that lacks it.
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
      for (const entry of entries) measure(entry.contentRect.width);
    });

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <div ref={tray} className="report-paper" style={{ "--report-fit": fit } as CSSProperties}>
      {children}
    </div>
  );
}
