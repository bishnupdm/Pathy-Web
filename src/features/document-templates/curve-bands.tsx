"use client";

import type { CSSProperties } from "react";

import { EditableText, Selectable } from "./editable";
import type { ChromeEdit } from "./editable";
import {
  BADGE_GLYPHS,
  BADGE_PATHS,
  CONTACT_GLYPHS,
  CURVE_FOOTER_FIELD,
  CURVE_FOOTER_SWEEP,
  CURVE_HEADER_FIELD,
  CURVE_HEADER_RULE_MM,
  CURVE_HEADER_SWEEP,
  badges,
  contactRows,
  curveInk,
  withAlpha,
} from "./curve-geometry";
import type { ChromeFooter, ChromeHeader, DocumentChrome } from "./types";

/**
 * The designed letterhead, drawn in the browser
 * (docs/UI_IMPLEMENTATION_PLAN.md §AE.2).
 *
 * **A deliberate mirror of `curveHeaderHtml` / `curveFooterHtml` on the
 * server**, and the pair moves together. Every shape comes from
 * `curve-geometry.ts` — which is a verbatim copy of the server's
 * `curve-theme.ts`, under test — and every colour from the palette, so
 * neither side decides anything. A curve the server sweeps at 62% and the
 * browser at 58% is a preview that lies, and nobody notices until a
 * laboratory is holding the paper.
 *
 * What this file adds that the server's has no notion of is **editing**:
 * the name, tagline, contact rows and badge text are `EditableText`, and
 * the bands themselves are `Selectable`. Both are no-ops without a
 * controller, so the same component draws a live report on three other
 * screens exactly as it did before.
 */

export function CurveHeader({
  chrome,
  header,
  edit,
  style,
}: {
  chrome: DocumentChrome;
  header: ChromeHeader;
  edit?: ChromeEdit;
  style: CSSProperties;
}) {
  const ink = curveInk(chrome.palette);
  const rows = contactRows(header);

  return (
    <Selectable
      field="header"
      label="Header band"
      edit={edit}
      className="doc-band curve-header"
      style={{ ...style, overflow: "visible" }}
    >
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", zIndex: 0 }}
      >
        <path d={CURVE_HEADER_FIELD} fill={ink.field} />
        <path d={CURVE_HEADER_SWEEP} fill={ink.sweep} />
      </svg>

      {/* The accent rule along the foot of the band, over the field. */}
      <span
        aria-hidden="true"
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: `${CURVE_HEADER_RULE_MM.toFixed(1)}mm`,
          background: chrome.palette.accent,
          zIndex: 2,
        }}
      />

      <div
        style={{
          position: "relative",
          zIndex: 1,
          display: "flex",
          alignItems: "center",
          gap: "3.5mm",
          minWidth: 0,
        }}
      >
        {header.logo === null ? null : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={header.logo}
            alt=""
            style={{
              maxHeight: `${(header.heightMm * 0.6).toFixed(1)}mm`,
              width: "auto",
              flex: "none",
            }}
          />
        )}
        <div style={{ minWidth: 0 }}>
          <EditableText
            as="p"
            field="branding.name"
            value={header.name}
            placeholder="Laboratory name"
            edit={edit}
            style={{
              margin: 0,
              fontSize: `${(header.heightMm * 0.46).toFixed(1)}pt`,
              fontWeight: 700,
              lineHeight: 1.05,
              letterSpacing: "-0.01em",
              color: chrome.palette.primary,
            }}
          />
          <EditableText
            as="p"
            field="branding.tagline"
            value={header.tagline ?? ""}
            placeholder="Add a tagline"
            edit={edit}
            style={{
              margin: "0.6mm 0 0",
              fontSize: "7.5pt",
              fontStyle: "italic",
              color: chrome.palette.accent,
            }}
          />
        </div>
      </div>

      {rows.length === 0 ? null : (
        <ul
          style={{
            position: "relative",
            zIndex: 1,
            margin: 0,
            padding: 0,
            listStyle: "none",
            display: "flex",
            flexDirection: "column",
            gap: "0.9mm",
            fontSize: "7.5pt",
            color: chrome.palette.text,
          }}
        >
          {rows.map((row, index) => (
            <li key={row.glyph} style={{ display: "flex", alignItems: "center", gap: "2mm" }}>
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                style={{ width: "3.4mm", height: "3.4mm", flex: "none" }}
              >
                <circle cx="12" cy="12" r="12" fill={ink.disc} />
                <path
                  d={CONTACT_GLYPHS[row.glyph]}
                  fill="#ffffff"
                  transform="translate(3.6 3.6) scale(0.7)"
                />
              </svg>
              <EditableText
                field={`branding.contact.${String(index)}`}
                value={row.value}
                edit={edit}
              />
            </li>
          ))}
        </ul>
      )}
    </Selectable>
  );
}

export function CurveFooter({
  chrome,
  footer,
  edit,
  style,
}: {
  chrome: DocumentChrome;
  footer: ChromeFooter;
  edit?: ChromeEdit;
  style: CSSProperties;
}) {
  const ink = curveInk(chrome.palette);
  const strip = badges(footer);

  /*
   * While editing, the three slots are always shown so a laboratory can
   * see where its accreditations would go and click one to fill it in.
   * **On a real document only the configured ones render** — which is the
   * whole of "this software asserts no accreditation on anybody's
   * behalf", and is why the placeholders live behind `edit` rather than in
   * the model.
   */
  const slots =
    edit === undefined
      ? strip
      : [0, 1, 2].map(
          (index) =>
            strip[index] ?? {
              glyph: BADGE_GLYPHS[index] ?? "CHECK",
              lines: ["", ""] as [string, string],
            },
        );

  return (
    <Selectable
      field="footer"
      label="Footer band"
      edit={edit}
      className="doc-band curve-footer"
      style={{ ...style, overflow: "visible" }}
    >
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", zIndex: 0 }}
      >
        <path d={CURVE_FOOTER_SWEEP} fill={ink.sweep} />
        <path d={CURVE_FOOTER_FIELD} fill={ink.field} />
      </svg>

      <span
        aria-hidden="true"
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          height: "0.4mm",
          background: chrome.palette.accent,
          zIndex: 2,
        }}
      />

      {slots.length === 0 ? null : (
        <ul
          style={{
            position: "relative",
            zIndex: 1,
            margin: 0,
            padding: 0,
            listStyle: "none",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "7mm",
          }}
        >
          {slots.map((badge, index) => (
            <li
              key={badge.glyph}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "2mm",
                ...(index > 0
                  ? {
                      borderLeft: `0.2mm solid ${withAlpha(chrome.palette.accent, 0.45)}`,
                      paddingLeft: "7mm",
                    }
                  : {}),
              }}
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                style={{ width: "4.2mm", height: "4.2mm", flex: "none" }}
              >
                <circle cx="12" cy="12" r="12" fill={ink.disc} />
                <path
                  d={BADGE_PATHS[badge.glyph]}
                  fill="#ffffff"
                  transform="translate(3.6 3.6) scale(0.7)"
                />
              </svg>
              <span>
                <EditableText
                  as="b"
                  field={`footer.badge.${String(index)}`}
                  value={[badge.lines[0], badge.lines[1]].filter(Boolean).join(" ")}
                  placeholder="Add accreditation"
                  edit={edit}
                  style={{
                    display: "block",
                    fontSize: "7.5pt",
                    fontWeight: 700,
                    color: chrome.palette.primary,
                  }}
                />
              </span>
            </li>
          ))}
        </ul>
      )}

      {footer.contact.length === 0 ? null : (
        <p
          style={{
            position: "relative",
            zIndex: 1,
            margin: 0,
            fontSize: "7pt",
            color: chrome.palette.secondary,
          }}
        >
          {footer.contact.join(" · ")}
        </p>
      )}

      {footer.disclaimer === null ? null : (
        <EditableText
          as="p"
          field="footer.disclaimer"
          value={footer.disclaimer}
          edit={edit}
          style={{
            position: "relative",
            zIndex: 1,
            margin: 0,
            fontSize: "6.5pt",
            fontStyle: "italic",
            color: chrome.palette.secondary,
          }}
        />
      )}
    </Selectable>
  );
}

/** The motif behind the body, mirroring `chromeWatermarkHtml`. */
export function CurveWatermark({ chrome }: { chrome: DocumentChrome }) {
  if (!chrome.body.showWatermark) return null;

  return (
    <svg
      viewBox="0 0 120 120"
      aria-hidden="true"
      style={{
        position: "absolute",
        bottom: `${(chrome.page.marginBottomMm + 4).toFixed(1)}mm`,
        right: `${chrome.page.marginRightMm.toFixed(1)}mm`,
        width: "70mm",
        height: "70mm",
        opacity: 0.06,
        zIndex: 0,
      }}
    >
      <path
        d="M60 8 L95 28 L95 68 L60 88 L25 68 L25 28 Z M60 28 L78 38 L78 58 L60 68 L42 58 L42 38 Z"
        fill="none"
        stroke={chrome.palette.accent}
        strokeWidth={1.6}
      />
    </svg>
  );
}
