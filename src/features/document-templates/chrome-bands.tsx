import { Fragment } from "react";
import type { CSSProperties, ReactNode } from "react";

import { CONTACT_PROMPTS, CurveFooter, CurveHeader, CurveWatermark } from "./curve-bands";
import { contactRows } from "./curve-geometry";
import { DesignFooter, DesignHeader } from "./design-bands";
import { isDesign } from "./designs";
import { EditableText, Selectable } from "./editable";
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
    /*
     * The sheet is its own stacking context.
     *
     * A whole-page letterhead is painted at `z-index: -1` so it sits under
     * the results and over the paper. That only holds inside a stacking
     * context: without one the negative child joins an ancestor's context
     * and is painted *behind* this element's white background, which hides
     * it completely. `position: relative` alone does not make one —
     * `z-index` stays `auto` — so it is stated here.
     */
    isolation: "isolate",
    width: size === "A4" ? "210mm" : "148mm",
    /*
     * A full-bleed letterhead shows **one page**, exactly.
     *
     * On paper the reserved zones repeat on every page, because a
     * printing engine repeats the frame's thead and tfoot (§AF.3). A
     * browser paginates nothing outside printing, so on screen those
     * zones exist once — at the top and the bottom of a sheet that grows
     * with the report. Everything past the first page then runs straight
     * through the artwork's own head and foot, which is worse than
     * showing less.
     *
     * So the sheet is clipped to a page, and the pane says so. `clip`, not
     * `hidden`: a hidden box can still be scrolled, by focus landing in it. The PDF is
     * where every page is read, and it is correct there.
     */
    ...(chrome.pageImage === null
      ? { minHeight: size === "A4" ? "297mm" : "210mm" }
      : { height: size === "A4" ? "297mm" : "210mm", overflow: "clip" }),
    /*
     * Padding reserves the zones only where there is no page artwork.
     * With artwork `ChromeFrame` reserves them instead, because padding
     * cannot repeat: a printing engine repeats a table's `thead` and
     * `tfoot` on every page and repeats nothing about a padding box.
     */
    ...(chrome.pageImage !== null
      ? // Zero, explicitly. Omitting it leaves `.report-sheet`'s and
        // `.bill-sheet`'s own stylesheet padding standing on screen —
        // 14mm at the head of a report — while `@media print` zeroes it,
        // so the same template reserved 41mm on screen and 27mm on paper
        // (§AF.7). An inline style is the only thing that reaches past a
        // stylesheet rule here, so the frame's reservation has to be
        // stated as the whole of it.
        { padding: 0 }
      : {
          paddingTop: `${(page.marginTopMm + headerBand).toFixed(1)}mm`,
          paddingRight: `${page.marginRightMm.toFixed(1)}mm`,
          paddingBottom: `${(page.marginBottomMm + footerBand + numbers).toFixed(1)}mm`,
          paddingLeft: `${page.marginLeftMm.toFixed(1)}mm`,
        }),
  } as unknown as CSSProperties;
}

/**
 * The reserved zones, as a frame that repeats on every printed page.
 *
 * **A mirror of `chromeFrameOpen` / `chromeFrameClose`** on the server,
 * and the reason both exist is the same measurement
 * (docs/UI_IMPLEMENTATION_PLAN.md §AF.2): with artwork bleeding to the
 * paper's edge the page can carry no margin, and with no page margin
 * nothing keeps the body out of the laboratory's own head and foot. A
 * table's `thead` and `tfoot` are repeated by a printing engine on every
 * page it breaks across, so two empty spacer rows reserve those zones
 * everywhere — which is what `@page` margins would have done had they not
 * clipped the artwork.
 *
 * Without artwork there is nothing to bleed, the page keeps its margins
 * and `chromeStyle`'s padding is the whole of the reservation — so this
 * renders its children and no table at all. That is also what keeps every
 * suite written before full-page letterheads meaning what it meant.
 */
export function ChromeFrame({
  chrome,
  children,
}: {
  chrome?: DocumentChrome;
  children: ReactNode;
}) {
  if (chrome === undefined || chrome.pageImage === null) return <>{children}</>;

  const { page, header, footer } = chrome;
  const numbers = footer !== null && footer.showPageNumbers ? PAGE_NUMBER_STRIP_MM : 0;
  const top = page.marginTopMm + (header === null ? 0 : header.heightMm);
  const bottom = page.marginBottomMm + (footer === null ? 0 : footer.heightMm) + numbers;

  return (
    <table className="doc-frame">
      {/* The spacer rows carry no content: their height is the whole
          point, and `thead` / `tfoot` are what make a printing engine
          repeat them. */}
      <thead>
        <tr>
          <td style={{ height: `${top.toFixed(1)}mm`, padding: 0 }} />
        </tr>
      </thead>
      <tfoot>
        <tr>
          <td style={{ height: `${bottom.toFixed(1)}mm`, padding: 0 }} />
        </tr>
      </tfoot>
      <tbody>
        <tr>
          <td
            className="doc-frame-body"
            style={{
              padding: `0 ${page.marginRightMm.toFixed(1)}mm 0 ${page.marginLeftMm.toFixed(1)}mm`,
              verticalAlign: "top",
            }}
          >
            {children}
          </td>
        </tr>
      </tbody>
    </table>
  );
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

  // The page's own artwork is the head — a band over it would be two
  // heads on one page. `ChromeMarginGuides` marks its place while editing.
  if (chrome.pageImage !== null || awaitsLetterhead(chrome, edit)) {
    return null;
  }

  // The designed theme owns the whole band. Uploaded artwork still beats
  // it, because a laboratory that supplied its own head has already
  // decided what its paper says there.
  if (header.theme === "CURVE" && header.image === null) {
    return <CurveHeader chrome={chrome} header={header} edit={edit} style={style} />;
  }

  if (isDesign(header.theme) && header.image === null) {
    return (
      <DesignHeader
        chrome={chrome}
        header={header}
        design={header.theme}
        edit={edit}
        style={style}
      />
    );
  }

  // An uploaded band is the whole band — and a `BUILT` head still honours a
  // branch letterhead uploaded in Phase 12.1, which is what the server
  // resolves into `image`.
  if (header.image !== null) {
    return (
      <Band as="header" edit={edit} style={style}>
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
      </Band>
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
      <EditableText
        as="p"
        field="branding.name"
        value={header.name}
        placeholder="Laboratory name"
        edit={edit}
        style={{
          margin: 0,
          fontSize: "15pt",
          fontWeight: 700,
          color: "var(--doc-primary)",
          lineHeight: 1.15,
        }}
      />
      {header.tagline === null && edit === undefined ? null : (
        <EditableText
          as="p"
          field="branding.tagline"
          value={header.tagline ?? ""}
          placeholder="Add a tagline"
          edit={edit}
          style={{ margin: 0, fontSize: "8pt", fontStyle: "italic", color: "var(--doc-secondary)" }}
        />
      )}
      {header.address === null ? null : (
        <EditableText
          as="p"
          field="branding.contact.PLACE"
          value={oneLine(header.address)}
          edit={edit}
          style={{ margin: 0, fontSize: "8pt", color: "var(--doc-secondary)" }}
        />
      )}
      {header.contact.length === 0 ? null : (
        <p style={{ margin: 0, fontSize: "8pt", color: "var(--doc-secondary)" }}>
          {edit === undefined
            ? header.contact.join(" · ")
            : contactRows(header).map((row, index) => (
                <Fragment key={row.glyph}>
                  {index === 0 ? null : " · "}
                  <EditableText
                    field={`branding.contact.${row.glyph}`}
                    value={row.value}
                    edit={edit}
                  />
                </Fragment>
              ))}
        </p>
      )}
      {edit?.emptyContacts?.map((glyph) => (
        <EditableText
          key={glyph}
          as="p"
          field={`branding.contact.${glyph}`}
          value=""
          placeholder={CONTACT_PROMPTS[glyph]}
          edit={edit}
          style={{ margin: 0, fontSize: "8pt", color: "var(--doc-secondary)" }}
        />
      ))}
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
      <Band as="header" edit={edit} style={{ ...style, justifyContent: "center" }}>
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
      </Band>
    );
  }

  return (
    <Band as="header" edit={edit} style={style}>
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
    </Band>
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

  if (chrome.pageImage !== null || awaitsLetterhead(chrome, edit)) {
    return null;
  }

  if (footer.theme === "CURVE" && !(footer.mode === "UPLOAD" && footer.image !== null)) {
    return (
      <>
        <CurveFooter chrome={chrome} footer={footer} edit={edit} style={style} />
        {numbers === 0 ? null : <PageNumberStrip chrome={chrome} />}
      </>
    );
  }

  if (isDesign(footer.theme) && !(footer.mode === "UPLOAD" && footer.image !== null)) {
    return (
      <>
        <DesignFooter
          chrome={chrome}
          footer={footer}
          design={footer.theme}
          edit={edit}
          style={style}
        />
        {numbers === 0 ? null : <PageNumberStrip chrome={chrome} />}
      </>
    );
  }

  if (footer.mode === "UPLOAD" && footer.image !== null) {
    return (
      <Band as="footer" edit={edit} style={style}>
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
      </Band>
    );
  }

  // Nothing inferred: a laboratory that has configured no claims gets a
  // footer with none, which is the correct document.
  const hasContent =
    footer.lines.length > 0 || footer.contact.length > 0 || footer.disclaimer !== null;

  if (!hasContent && numbers === 0 && edit === undefined) return null;

  return (
    <>
      {hasContent || edit !== undefined ? (
        <Band as="footer" edit={edit} style={style}>
          {/* One empty line to type into while a claim is still free. */}
          {(edit === undefined || footer.lines.length >= 3
            ? footer.lines
            : [...footer.lines, ""]
          ).map((line, index) => (
            <EditableText
              key={index}
              as="p"
              field={`footer.badge.${String(index)}`}
              value={line}
              placeholder="Add a line"
              edit={edit}
              style={{ margin: 0, fontWeight: 600, color: "var(--doc-primary)" }}
            />
          ))}
          {footer.contact.length === 0 ? null : (
            <p style={{ margin: 0 }}>{footer.contact.join(" · ")}</p>
          )}
          {footer.disclaimer === null ? null : (
            <EditableText
              as="p"
              field="footer.disclaimer"
              value={footer.disclaimer}
              edit={edit}
              style={{ margin: 0, fontSize: "7pt", fontStyle: "italic" }}
            />
          )}
        </Band>
      ) : null}

      {numbers === 0 ? null : <PageNumberStrip chrome={chrome} />}
    </>
  );
}

/**
 * The box a plain band is drawn in: the document's own element, or, in the
 * editor, a region that opens its settings when clicked.
 */
function Band({
  as: Tag,
  edit,
  style,
  children,
}: {
  as: "header" | "footer";
  edit?: ChromeEdit;
  style: CSSProperties;
  children?: ReactNode;
}) {
  if (edit !== undefined) {
    return (
      <Selectable
        field={Tag}
        label={Tag === "header" ? "Header band" : "Footer band"}
        edit={edit}
        className="doc-band"
        style={style}
      >
        {children}
      </Selectable>
    );
  }
  if (children === undefined) return null;

  return (
    <Tag className="doc-band" style={style}>
      {children}
    </Tag>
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

/** The letterhead is chosen and not uploaded: an empty page, not a design. */
function awaitsLetterhead(chrome: DocumentChrome, edit: ChromeEdit | undefined): boolean {
  return edit !== undefined && chrome.header?.mode === "FULL_PAGE" && chrome.pageImage === null;
}

/**
 * The strip the server reserves for "Page 1 of 3".
 *
 * The printer fills it in — Chromium can only draw a page number from
 * Puppeteer's own footer template. A browser preview has one page, so
 * "Page 1 of 1" here would be a figure the preview invented; what the
 * strip shows is that the space is reserved and what will occupy it.
 */
function PageNumberStrip({
  chrome,
  aboveMm = 0,
}: {
  chrome: DocumentChrome;
  /** A letterhead's foot, which the number prints above. */
  aboveMm?: number;
}) {
  return (
    <p
      aria-hidden="true"
      className={aboveMm === 0 ? undefined : "doc-zone-mask"}
      style={{
        position: "absolute",
        bottom: `${(aboveMm + 2.5).toFixed(1)}mm`,
        // Over the mask that hides the body behind a letterhead's foot.
        zIndex: 3,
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

/**
 * A whole-page letterhead, behind the sheet.
 *
 * ## It repeats; it does not stretch
 *
 * On paper the artwork is one A4 page and the printer paints it on every
 * one. On screen the sheet is a single continuous element that grows with
 * the report — 1643px for a two-page one — so an image stretched across it
 * is an image stretched. It is drawn as a background sized to **one page**
 * and repeated down the sheet, which is the same thing the printed
 * document does.
 *
 * ## It sits behind the body, not over it
 *
 * `z-index: -1`. A positioned element at `z-index: 0` paints *above* the
 * in-flow content around it, which put the letterhead over the results. A
 * negative index paints below the content and still above the sheet's own
 * background, which is exactly the layer a letterhead belongs in.
 */
export function ChromePageImage({ chrome }: { chrome: DocumentChrome }) {
  if (chrome.pageImage === null) return null;

  const pageHeight = chrome.page.size === "A4" ? "297mm" : "210mm";
  const sheet = {
    backgroundImage: `url("${chrome.pageImage}")`,
    backgroundSize: `100% ${pageHeight}`,
    backgroundRepeat: "repeat-y" as const,
  };

  // The zones `ChromeFrame` reserves, to the millimetre — the page-number
  // strip included. A mask 7mm shallower than the reservation leaves a
  // band where overflowing content shows through the artwork's foot.
  const footer = chrome.footer;
  const numbers = footer !== null && footer.showPageNumbers ? PAGE_NUMBER_STRIP_MM : 0;
  const top = chrome.page.marginTopMm + (chrome.header?.heightMm ?? 0);
  const bottom = chrome.page.marginBottomMm + (footer === null ? 0 : footer.heightMm) + numbers;

  return (
    <>
      <div
        aria-hidden="true"
        className="doc-page-image"
        style={{
          ...sheet,
          position: "absolute",
          inset: 0,
          backgroundPosition: "top left",
          zIndex: -1,
        }}
      />

      {/*
       * The two reserved zones, painted **over** the body.
       *
       * `padding` alone does not hold them: it makes room after the
       * content ends, and content longer than the page simply runs
       * through it — which put a susceptibility table across the
       * accreditation strip. `overflow: hidden` does not help either,
       * because it clips at the padding box, and the padding *is* the
       * zone.
       *
       * So each zone is covered by the same artwork, offset to the slice
       * that belongs there. Overflowing content disappears behind the
       * laboratory's own head and foot — which is exactly what the
       * printed page does, where the frame's spacer rows keep those
       * zones empty (§AF.3).
       *
       * Screen only. On paper `ChromeFrame` repeats those zones on every
       * page, so there is nothing to cover; a mask pinned to the sheet
       * would cover the first page's foot and no other's.
       */}
      <div
        aria-hidden="true"
        className="doc-zone-mask"
        style={{
          ...sheet,
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: `${top.toFixed(1)}mm`,
          backgroundPosition: "top left",
          zIndex: 2,
        }}
      />
      <div
        aria-hidden="true"
        className="doc-zone-mask"
        style={{
          ...sheet,
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          height: `${bottom.toFixed(1)}mm`,
          backgroundPosition: "bottom left",
          zIndex: 2,
        }}
      />

      {/* Here and not in `ChromeFoot`: that one sits in the frame, which
          runs past the page with a long report. */}
      {footer?.numbersOnLetterhead === true && numbers > 0 ? (
        <PageNumberStrip chrome={chrome} aboveMm={footer.heightMm} />
      ) : null}
    </>
  );
}

/**
 * Where the body may start and stop, on **every** page
 * (docs/UI_IMPLEMENTATION_PLAN.md §AF.3).
 *
 * The competitor's letterhead screen draws these, and they are the reason
 * its two height fields are usable at all: a number in a box says nothing
 * about where the line lands on the paper.
 *
 * ## Drawn with a repeating gradient, and why
 *
 * The sheet on screen is one continuous element that grows with the
 * report, so the number of pages is not known here — and measuring it
 * would mean a ResizeObserver feeding a render that changes the thing it
 * measured. A gradient with a period of one page needs no count: it marks
 * the reserved zones and the page boundary wherever they fall, however
 * long the document runs.
 *
 * ## What this does not do
 *
 * It does not **reflow** anything. Content that runs into a reserved zone
 * on screen stays where it is; the browser paginates nothing outside of
 * printing. The PDF is the authority — `@page` margins keep every page's
 * head and foot clear there, which is what the heights are reserving. So
 * these marks say where a break will fall, not what the broken page will
 * look like.
 *
 * An editing aid: drawn only when an editing controller is present, so it
 * can never reach a document.
 */
export function ChromeMarginGuides({
  chrome,
  edit,
}: {
  chrome: DocumentChrome;
  edit?: ChromeEdit;
}) {
  // A designed page is shown clean, as it prints. Its lines come up while its
  // header or footer is open; a letterhead cannot be fitted without them.
  const letterhead = chrome.header?.mode === "FULL_PAGE";
  if (edit === undefined || !(letterhead || edit.adjusting === true)) return null;

  const pageMm = chrome.page.size === "A4" ? 297 : 210;

  /*
   * The guides mark where the body may start and stop, so they are the
   * **reserve** — the band plus the page margin, and the page-number strip
   * where one is kept. `ChromeFrame`, `chromeStyle` and the server's
   * `pageMargins` compute exactly these two sums; a guide short of the
   * strip drew the foot line 7mm below where content actually stops.
   *
   * And they are labelled for what they are. `Header 2.70 cm` over a
   * template whose header field reads 1.50 is how a laboratory sets a
   * header too short for its own artwork and cannot see why: the line was
   * right and its name was not (§AF.7).
   */
  const headerBand = chrome.header?.heightMm ?? 0;
  const footerBand = chrome.footer?.heightMm ?? 0;
  const numbers =
    chrome.footer !== null && chrome.footer.showPageNumbers ? PAGE_NUMBER_STRIP_MM : 0;
  const top = chrome.page.marginTopMm + headerBand;
  const bottom = chrome.page.marginBottomMm + footerBand + numbers;

  // Reserved at the head, clear through the body, reserved at the foot,
  // then a line where the page ends — one period, repeated down the sheet.
  const keepClear = "rgba(37, 99, 235, 0.07)";
  const rule = "rgba(37, 99, 235, 0.5)";

  return (
    <>
      {/* Shaded for a letterhead only: a design runs on past its first page
          here, and the next page's shading would fall across its results. */}
      <div
        aria-hidden="true"
        hidden={!letterhead}
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 3,
          pointerEvents: "none",
          backgroundImage: `repeating-linear-gradient(
            to bottom,
            ${keepClear} 0,
            ${keepClear} ${top.toFixed(1)}mm,
            transparent ${top.toFixed(1)}mm,
            transparent ${(pageMm - bottom).toFixed(1)}mm,
            ${keepClear} ${(pageMm - bottom).toFixed(1)}mm,
            ${keepClear} ${(pageMm - 0.4).toFixed(1)}mm,
            ${rule} ${(pageMm - 0.4).toFixed(1)}mm,
            ${rule} ${pageMm.toFixed(1)}mm
          )`,
        }}
      />

      {/* The two spaces a letterhead keeps, clickable like any band. */}
      {letterhead ? (
        <>
          <Band
            as="header"
            edit={edit}
            style={{ ...ZONE, top: 0, height: `${mm(headerBand)}mm` }}
          />
          <Band
            as="footer"
            edit={edit}
            style={{ ...ZONE, bottom: 0, height: `${mm(footerBand)}mm` }}
          />
        </>
      ) : null}

      <Marker
        offsetMm={top}
        label={reserveLabel(letterhead ? "Top" : "Header", headerBand, top - headerBand)}
        side="top"
        chrome={chrome}
      />
      <Marker
        offsetMm={bottom}
        label={
          letterhead
            ? reserveLabel("Bottom", footerBand, numbers, "page number")
            : reserveLabel("Footer", footerBand, bottom - footerBand)
        }
        side="bottom"
        chrome={chrome}
      />
    </>
  );
}

/**
 * What a guide is, in the unit and the number the settings use.
 *
 * The band is the number the laboratory typed; the rest is the page margin
 * it sits inside, plus any page-number strip. Naming only the sum made the
 * two disagree on screen, and so did stating it in centimetres.
 */
function reserveLabel(band: string, bandMm: number, restMm: number, rest = "margin"): string {
  if (restMm <= 0) return `${band} ${mm(bandMm)} mm`;
  return `${band} ${mm(bandMm)} + ${rest} ${mm(restMm)} = ${mm(bandMm + restMm)} mm`;
}

/** A letterhead's space, over the artwork that fills it. */
const ZONE: CSSProperties = { position: "absolute", left: 0, right: 0, zIndex: 3 };

/** The labelled line on the first page, where a reader looks for it. */
function Marker({
  offsetMm,
  label,
  side,
  chrome,
}: {
  offsetMm: number;
  label: string;
  side: "top" | "bottom";
  chrome: DocumentChrome;
}) {
  return (
    <div
      aria-hidden="true"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        [side]: `${offsetMm.toFixed(1)}mm`,
        height: 0,
        // Dashed, and in the one colour on this page that belongs to no
        // laboratory's palette — a guide must never read as part of the
        // document.
        borderTop: "0.4mm dashed #2563eb",
        zIndex: 4,
        pointerEvents: "none",
      }}
    >
      <span
        style={{
          position: "absolute",
          [side === "top" ? "bottom" : "top"]: "1mm",
          left: `${chrome.page.marginLeftMm.toFixed(1)}mm`,
          fontSize: "7pt",
          fontWeight: 700,
          color: "#2563eb",
          background: "rgba(255,255,255,0.85)",
          padding: "0 1mm",
        }}
      >
        {label}
      </span>
    </div>
  );
}

/** A size as somebody would type it: 38, or 26.5. */
function mm(value: number): string {
  return String(Math.round(value * 10) / 10);
}
