import type { CSSProperties } from "react";

import { CurveFooter, CurveHeader, CurveWatermark } from "./curve-bands";
import type { ChromeEdit } from "./editable";
import type { DocumentChrome } from "./types";

/**
 * The furniture around a document, drawn in the browser
 * (docs/UI_IMPLEMENTATION_PLAN.md §AD.5).
 *
 * **A deliberate mirror of `document-chrome.html.ts` on the server**, and
 * the pair moves together — the same arrangement `ReportHtmlService` and
 * `report-sheet.tsx` are already in (§Y.4). Two paintings of one model are
 * safe because neither composes anything: every string here —
 * the laboratory's name, its claims, its disclaimer — arrives resolved in
 * `DocumentChrome`, and this file decides only paint.
 *
 * What is mirrored, and must not drift:
 *
 * - **The band heights**, and the page padding they imply. A header that
 *   reserves 30mm on paper and 24mm on screen is a preview that lies.
 * - **The three header arrangements**, and that `LOGO_CENTER` stacks rather
 *   than rows.
 * - **An uploaded band is the whole band.** A laboratory that supplied
 *   artwork has decided what its paper says there, and printing our own
 *   name underneath would contradict it.
 * - **Nothing is inferred into the footer.** An empty claims list renders
 *   an empty footer, which is the correct output for a laboratory that has
 *   claimed nothing.
 *
 * What is deliberately **not** mirrored is page-number drawing. Chromium
 * draws that from Puppeteer's own template into a strip the server
 * reserves; on screen the preview shows the strip and says what will go in
 * it, because a browser preview has one page and "Page 1 of 1" would be a
 * figure the preview invented.
 */

/**
 * The page's own tokens, as inline custom properties.
 *
 * `size` overrides the template's paper. The bill has one caller that needs
 * it: the stock in the tray at the counter is a per-reader print preference
 * and it already wins over the template on paper (`BillService.pdfFor`), so
 * letting the template's size win on screen would put the preview and the
 * printout on different paper.
 */
export function chromeStyle(
  chrome: DocumentChrome,
  size: DocumentChrome["page"]["size"] = chrome.page.size,
): CSSProperties {
  const { page, header, footer, palette } = chrome;

  const headerBand = header === null ? 0 : header.heightMm;
  const footerBand = footer === null ? 0 : footer.heightMm;
  const numbers = footer !== null && footer.showPageNumbers ? PAGE_NUMBER_STRIP_MM : 0;

  return {
    "--doc-primary": palette.primary,
    "--doc-secondary": palette.secondary,
    "--doc-text": palette.text,
    "--doc-rule": palette.secondary,
    fontFamily: chrome.fontStack,
    color: palette.text,
    width: size === "A4" ? "210mm" : "148mm",
    minHeight: size === "A4" ? "297mm" : "210mm",
    paddingTop: `${(page.marginTopMm + headerBand).toFixed(1)}mm`,
    paddingRight: `${page.marginRightMm.toFixed(1)}mm`,
    paddingBottom: `${(page.marginBottomMm + footerBand + numbers).toFixed(1)}mm`,
    paddingLeft: `${page.marginLeftMm.toFixed(1)}mm`,
  } as CSSProperties;
}

/** The strip the server reserves for "Page 1 of 3". */
export const PAGE_NUMBER_STRIP_MM = 7;

export function ChromeHead({ chrome, edit }: { chrome: DocumentChrome; edit?: ChromeEdit }) {
  const header = chrome.header;
  if (header === null) return null;

  const style: CSSProperties = {
    position: "absolute",
    top: `${chrome.page.marginTopMm.toFixed(1)}mm`,
    left: `${chrome.page.marginLeftMm.toFixed(1)}mm`,
    right: `${chrome.page.marginRightMm.toFixed(1)}mm`,
    height: `${header.heightMm.toFixed(1)}mm`,
    display: "flex",
    alignItems: "center",
    justifyContent: justify(header.align),
    gap: "5mm",
    overflow: "hidden",
    borderBottom: header.rule ? "0.5mm solid var(--doc-primary)" : undefined,
  };

  // The designed theme owns the whole band. Uploaded artwork still beats
  // it, because a laboratory that supplied its own head has already
  // decided what its paper says there.
  if (header.theme === "CURVE" && header.image === null) {
    return <CurveHeader chrome={chrome} header={header} edit={edit} style={style} />;
  }

  // An uploaded band is the whole band — and a `BUILT` head still honours a
  // branch letterhead uploaded in Phase 12.1, which is what the server
  // resolves into `image`.
  if (header.image !== null) {
    return (
      <header className="doc-band" style={style}>
        {/* A bare `<img>`, not `next/image`: this is a data URI the server
            already inlined, so there is nothing to fetch or resize. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={header.image}
          alt=""
          style={{
            height: "100%",
            width: "100%",
            objectFit: fit(header.fit),
            objectPosition: `${align(header.align)} center`,
          }}
        />
      </header>
    );
  }

  const marks = [header.logo, header.secondaryLogo]
    .filter((mark): mark is string => mark !== null)
    .map((mark, index) => (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        key={index}
        src={mark}
        alt=""
        style={{
          maxHeight: `${Math.max(header.heightMm - 6, 6).toFixed(1)}mm`,
          width: "auto",
          flex: "none",
        }}
      />
    ));

  const identity = (
    <div style={{ minWidth: 0 }}>
      <p
        style={{
          margin: 0,
          fontSize: "15pt",
          fontWeight: 700,
          color: "var(--doc-primary)",
          lineHeight: 1.15,
        }}
      >
        {header.name}
      </p>
      {header.tagline === null ? null : (
        <p
          style={{ margin: 0, fontSize: "8pt", fontStyle: "italic", color: "var(--doc-secondary)" }}
        >
          {header.tagline}
        </p>
      )}
      {header.address === null ? null : (
        <p style={{ margin: 0, fontSize: "8pt", color: "var(--doc-secondary)" }}>
          {oneLine(header.address)}
        </p>
      )}
      {header.contact.length === 0 ? null : (
        <p style={{ margin: 0, fontSize: "8pt", color: "var(--doc-secondary)" }}>
          {header.contact.join(" · ")}
        </p>
      )}
      {header.registrationNumber === null ? null : (
        <p style={{ margin: 0, fontSize: "8pt", color: "var(--doc-secondary)" }}>
          Reg. {header.registrationNumber}
        </p>
      )}
    </div>
  );

  // A centred logo with the identity beside it is not a centred logo, so
  // this arrangement stacks where the other two row.
  if (header.layout === "LOGO_CENTER") {
    return (
      <header className="doc-band" style={{ ...style, justifyContent: "center" }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "1.5mm",
            textAlign: "center",
          }}
        >
          {marks}
          {identity}
        </div>
      </header>
    );
  }

  return (
    <header className="doc-band" style={style}>
      {header.layout === "LOGO_RIGHT" ? (
        <>
          {identity}
          {marks}
        </>
      ) : (
        <>
          {marks}
          {identity}
        </>
      )}
    </header>
  );
}

export function ChromeFoot({ chrome, edit }: { chrome: DocumentChrome; edit?: ChromeEdit }) {
  const footer = chrome.footer;
  if (footer === null) return null;

  const numbers = footer.showPageNumbers ? PAGE_NUMBER_STRIP_MM : 0;

  const style: CSSProperties = {
    position: "absolute",
    bottom: `${(chrome.page.marginBottomMm + numbers).toFixed(1)}mm`,
    left: `${chrome.page.marginLeftMm.toFixed(1)}mm`,
    right: `${chrome.page.marginRightMm.toFixed(1)}mm`,
    height: `${footer.heightMm.toFixed(1)}mm`,
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    alignItems: alignItems(footer.align),
    gap: "0.8mm",
    paddingTop: "1.2mm",
    overflow: "hidden",
    fontSize: "7.5pt",
    color: "var(--doc-secondary)",
    textAlign: align(footer.align) as CSSProperties["textAlign"],
    borderTop: footer.rule ? "0.3mm solid var(--doc-rule)" : undefined,
  };

  if (footer.theme === "CURVE" && !(footer.mode === "UPLOAD" && footer.image !== null)) {
    return (
      <>
        <CurveFooter chrome={chrome} footer={footer} edit={edit} style={style} />
        {numbers === 0 ? null : <PageNumberStrip chrome={chrome} />}
      </>
    );
  }

  if (footer.mode === "UPLOAD" && footer.image !== null) {
    return (
      <footer className="doc-band" style={style}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={footer.image}
          alt=""
          style={{
            height: "100%",
            width: "100%",
            objectFit: fit(footer.fit),
            objectPosition: `${align(footer.align)} center`,
          }}
        />
      </footer>
    );
  }

  // Nothing inferred: a laboratory that has configured no claims gets a
  // footer with none, which is the correct document.
  const hasContent =
    footer.lines.length > 0 || footer.contact.length > 0 || footer.disclaimer !== null;

  if (!hasContent && numbers === 0) return null;

  return (
    <>
      {hasContent ? (
        <footer className="doc-band" style={style}>
          {footer.lines.map((line) => (
            <p key={line} style={{ margin: 0, fontWeight: 600, color: "var(--doc-primary)" }}>
              {line}
            </p>
          ))}
          {footer.contact.length === 0 ? null : (
            <p style={{ margin: 0 }}>{footer.contact.join(" · ")}</p>
          )}
          {footer.disclaimer === null ? null : (
            <p style={{ margin: 0, fontSize: "7pt", fontStyle: "italic" }}>{footer.disclaimer}</p>
          )}
        </footer>
      ) : null}

      {numbers === 0 ? null : <PageNumberStrip chrome={chrome} />}
    </>
  );
}

// ---------------------------------------------------------------- helpers

function align(value: "LEFT" | "CENTER" | "RIGHT"): string {
  return value === "LEFT" ? "left" : value === "RIGHT" ? "right" : "center";
}

function justify(value: "LEFT" | "CENTER" | "RIGHT"): string {
  return value === "LEFT" ? "flex-start" : value === "RIGHT" ? "flex-end" : "center";
}

function alignItems(value: "LEFT" | "CENTER" | "RIGHT"): CSSProperties["alignItems"] {
  return value === "LEFT" ? "flex-start" : value === "RIGHT" ? "flex-end" : "center";
}

function fit(value: "CONTAIN" | "COVER" | "FILL"): CSSProperties["objectFit"] {
  return value === "COVER" ? "cover" : value === "FILL" ? "fill" : "contain";
}

/**
 * An address on one line, for a band whose height is fixed.
 *
 * The same narrowing the server applies, for the same reason: a multi-line
 * address in a 24mm header pushes the contact row out of the band.
 */
function oneLine(value: string): string {
  return value.replace(/\s*\n\s*/g, ", ").trim();
}

/**
 * The strip the server reserves for "Page 1 of 3".
 *
 * The printer fills it in — Chromium can only draw a page number from
 * Puppeteer's own footer template. A browser preview has one page, so
 * "Page 1 of 1" here would be a figure the preview invented; what the
 * strip shows is that the space is reserved and what will occupy it.
 */
function PageNumberStrip({ chrome }: { chrome: DocumentChrome }) {
  return (
    <p
      aria-hidden="true"
      style={{
        position: "absolute",
        bottom: "2.5mm",
        left: `${chrome.page.marginLeftMm.toFixed(1)}mm`,
        right: `${chrome.page.marginRightMm.toFixed(1)}mm`,
        margin: 0,
        textAlign: "center",
        fontSize: "7pt",
        color: "var(--doc-secondary)",
      }}
    >
      Page n of m
    </p>
  );
}

/** The motif behind the body. Re-exported so a sheet needs one import. */
export { CurveWatermark as ChromeWatermark };
