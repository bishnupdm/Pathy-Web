import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  BADGE_PATHS,
  CONTACT_GLYPHS,
  CURVE_FOOTER_FIELD,
  CURVE_FOOTER_SWEEP,
  CURVE_HEADER_FIELD,
  CURVE_HEADER_SWEEP,
  badges,
  contactRows,
  withAlpha,
} from "./curve-geometry";
import type { ChromeFooter, ChromeHeader } from "./types";

/**
 * The designed theme's geometry, and that it has not drifted from the
 * server's (docs/UI_IMPLEMENTATION_PLAN.md §AE.2).
 *
 * ## Why a drift test and not a shared module
 *
 * `labman-server` and `labman-web` are separate projects and `AGENTS.md`
 * forbids restructuring them to share code, so `curve-geometry.ts` is a
 * copy of `documents/curve-theme.ts`. The same arrangement as
 * `lib/barcode.ts` and the server's `code128.ts`, and this is the test
 * that makes the copy safe.
 *
 * It compares the **shapes**, because those are what silently diverge: a
 * retyped path is the one defect nobody would see by looking. A curve the
 * server sweeps at 62% and the browser at 58% renders as a preview that
 * lies about what will print.
 */
const SERVER = "../../../../labman-server/src/documents/curve-theme.ts";

describe("the curve geometry mirrors the server's", () => {
  const source = readFileSync(new URL(SERVER, import.meta.url), "utf8");

  it("draws the header from the same two paths", () => {
    expect(source).toContain(CURVE_HEADER_FIELD);
    expect(source).toContain(CURVE_HEADER_SWEEP);
  });

  it("draws the footer from the same two paths", () => {
    expect(source).toContain(CURVE_FOOTER_FIELD);
    expect(source).toContain(CURVE_FOOTER_SWEEP);
  });

  it("uses the same glyphs", () => {
    for (const path of Object.values(CONTACT_GLYPHS)) expect(source).toContain(path);
    for (const path of Object.values(BADGE_PATHS)) expect(source).toContain(path);
  });
});

describe("contact rows", () => {
  const header = (contact: string[]) => ({ contact }) as unknown as ChromeHeader;

  it("pairs each configured row with its own glyph, in print order", () => {
    expect(
      contactRows(header(["+91 1", "a@b.c", "12 Road", "x.test"])).map((r) => r.glyph),
    ).toEqual(["PHONE", "EMAIL", "PLACE", "WEB"]);
  });

  it("keeps each row's own glyph when one before it is missing", () => {
    const rows = contactRows({
      contact: ["12 Road", "x.test"],
      contactKinds: ["PLACE", "WEB"],
    } as unknown as ChromeHeader);
    expect(rows.map((row) => row.glyph)).toEqual(["PLACE", "WEB"]);
  });

  it("never leaves a gap when a laboratory has configured fewer", () => {
    // The rows arrive already filtered, so three facts are three rows with
    // three glyphs — never four with one blank.
    const rows = contactRows(header(["+91 1", "a@b.c", "12 Road"]));
    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.value !== "")).toBe(true);
  });
});

describe("the accreditation strip", () => {
  const footer = (lines: string[]) => ({ lines }) as unknown as ChromeFooter;

  it("is empty when the laboratory has claimed nothing", () => {
    // The whole of "this software asserts no accreditation on anybody's
    // behalf": there is no code path that invents one.
    expect(badges(footer([]))).toEqual([]);
  });

  it("splits a claim onto two lines at the last space", () => {
    // "NABL Accredited / Laboratory", not "NABL / Accredited Laboratory" —
    // the qualifier belongs on the second line, which is how every example
    // in the design reads.
    expect(badges(footer(["NABL Accredited Laboratory"]))[0]?.lines).toEqual([
      "NABL Accredited",
      "Laboratory",
    ]);
    expect(badges(footer(["ISO 15189:2012 Certified"]))[0]?.lines).toEqual([
      "ISO 15189:2012",
      "Certified",
    ]);
  });

  it("leaves a single word on the first line rather than hyphenating", () => {
    expect(badges(footer(["Accredited"]))[0]?.lines).toEqual(["Accredited", ""]);
  });

  it("never draws more badges than the strip has slots", () => {
    expect(badges(footer(["a b", "c d", "e f", "g h"]))).toHaveLength(3);
  });
});

describe("withAlpha", () => {
  it("keeps the accent recognisable rather than blending it away", () => {
    expect(withAlpha("#17b3a3", 0.92)).toBe("rgba(23, 179, 163, 0.92)");
  });
});
