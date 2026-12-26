"use client";

import type { CSSProperties } from "react";

import { CONTACT_PROMPTS, contactRowsOffered } from "./curve-bands";
import { CONTACT_GLYPHS } from "./curve-geometry";
import { footerDesign, headerDesign } from "./designs";
import type { Design } from "./designs";
import { EditableText, Selectable } from "./editable";
import type { ChromeEdit } from "./editable";
import type { ChromeFooter, ChromeHeader, DocumentChrome } from "./types";

/**
 * `BOLD` and `ELEGANT`, drawn in the browser
 * (docs/UI_IMPLEMENTATION_PLAN.md §AE.12).
 *
 * The same elements in the same order as `designHeaderHtml` and
 * `designFooterHtml` on the server, wearing the same styles (`designs.ts`).
 * What is added here is editing, which does nothing without a controller.
 */
export function DesignHeader({
  chrome,
  header,
  design,
  edit,
  style,
}: {
  chrome: DocumentChrome;
  header: ChromeHeader;
  design: Design;
  edit?: ChromeEdit;
  style: CSSProperties;
}) {
  const look = headerDesign(design, header.heightMm, chrome.palette);
  const marks = [header.logo, header.secondaryLogo].filter((mark) => mark !== null);
  const rows = contactRowsOffered(header, edit);

  return (
    <Selectable
      field="header"
      label="Header band"
      edit={edit}
      className="doc-band"
      style={{ ...style, ...look.band }}
    >
      <div style={look.identity}>
        {marks.length === 0 ? null : (
          <div style={{ display: "flex", alignItems: "center", gap: "2mm" }}>
            {marks.map((mark, index) => (
              <span key={index} style={look.tile}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mark} alt="" style={look.mark} />
              </span>
            ))}
          </div>
        )}
        <div style={look.names}>
          <EditableText
            as="p"
            field="branding.name"
            value={header.name}
            placeholder="Laboratory name"
            edit={edit}
            style={look.name}
          />
          {header.tagline === null && edit === undefined ? null : (
            <EditableText
              as="p"
              field="branding.tagline"
              value={header.tagline ?? ""}
              placeholder="Add a tagline"
              edit={edit}
              style={look.tagline}
            />
          )}
          {header.registrationNumber === null ? null : (
            <p style={look.registration}>Reg. {header.registrationNumber}</p>
          )}
        </div>
      </div>

      {rows.length === 0 ? null : (
        <ul style={look.contact}>
          {rows.map((row) => (
            <li key={row.glyph} style={look.row}>
              <svg viewBox="0 0 24 24" aria-hidden="true" style={look.icon}>
                <circle cx="12" cy="12" r="12" fill={look.disc} />
                <path
                  d={CONTACT_GLYPHS[row.glyph]}
                  fill={look.glyph}
                  transform="translate(3.6 3.6) scale(0.7)"
                />
              </svg>
              <EditableText
                field={`branding.contact.${row.glyph}`}
                value={row.value}
                placeholder={CONTACT_PROMPTS[row.glyph]}
                edit={edit}
              />
            </li>
          ))}
        </ul>
      )}

      {look.rules.map((rule, index) => (
        <span key={index} aria-hidden="true" style={rule} />
      ))}
    </Selectable>
  );
}

export function DesignFooter({
  chrome,
  footer,
  design,
  edit,
  style,
}: {
  chrome: DocumentChrome;
  footer: ChromeFooter;
  design: Design;
  edit?: ChromeEdit;
  style: CSSProperties;
}) {
  const look = footerDesign(design, chrome.palette);
  // One empty place to type into, while editing and while one is still free.
  const claims =
    edit === undefined || footer.lines.length >= 3 ? footer.lines : [...footer.lines, ""];

  return (
    <Selectable
      field="footer"
      label="Footer band"
      edit={edit}
      className="doc-band"
      style={{ ...style, ...look.band }}
    >
      {look.rules.map((rule, index) => (
        <span key={index} aria-hidden="true" style={rule} />
      ))}
      {claims.length === 0 ? null : (
        <ul style={look.claims}>
          {claims.map((line, index) => (
            <li key={index} style={index === 0 ? look.claim : { ...look.claim, ...look.divider }}>
              <EditableText
                field={`footer.badge.${String(index)}`}
                value={line}
                placeholder="Add a line"
                edit={edit}
              />
            </li>
          ))}
        </ul>
      )}
      {footer.contact.length === 0 ? null : (
        <p style={look.contact}>{footer.contact.join(" · ")}</p>
      )}
      {footer.disclaimer === null ? null : (
        <EditableText
          as="p"
          field="footer.disclaimer"
          value={footer.disclaimer}
          edit={edit}
          style={look.note}
        />
      )}
    </Selectable>
  );
}
