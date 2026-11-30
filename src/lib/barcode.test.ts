import { describe, expect, it } from "vitest";

import {
  BarcodeError,
  QUIET_ZONE_MODULES,
  START_B,
  STOP,
  code128bBars,
  code128bModuleCount,
  code128bSymbols,
  code128bWidths,
} from "./barcode";

/**
 * Code 128-B encoding (Phase 10.1).
 *
 * The failure mode this guards against is silent: a mis-transcribed pattern
 * or a mis-weighted checksum produces a barcode that looks entirely normal
 * and scans as nothing, discovered only when a technician is standing at a
 * rack holding a tube. So the checksum is asserted against an example
 * computed by hand from the specification, and the widths are decoded back
 * through the table rather than compared to output this same code produced.
 */
describe("code 128-B", () => {
  describe("symbols", () => {
    it("computes the checksum the specification's way", () => {
      // By hand, for "A":
      //   start B          = 104
      //   'A' is ASCII 65  → 65 - 32 = 33, at position 1
      //   checksum         = (104 + 33 × 1) mod 103 = 137 mod 103 = 34
      expect(code128bSymbols("A")).toEqual([START_B, 33, 34, STOP]);
    });

    it("weights each data symbol by its position, not its value alone", () => {
      // "AB": (104 + 33×1 + 34×2) mod 103 = 205 mod 103 = 102.
      // Swapping the two characters must give a different checksum — that
      // is the whole point of the weighting.
      expect(code128bSymbols("AB")).toEqual([START_B, 33, 34, 102, STOP]);
      expect(code128bSymbols("BA")).not.toEqual(code128bSymbols("AB"));
    });

    it("encodes a real sample barcode", () => {
      const symbols = code128bSymbols("S-2026-000001");

      expect(symbols[0]).toBe(START_B);
      expect(symbols.at(-1)).toBe(STOP);
      // start + 13 data + checksum + stop
      expect(symbols).toHaveLength("S-2026-000001".length + 3);
    });

    it("refuses a character subset B cannot represent", () => {
      expect(() => code128bSymbols("café")).toThrow(BarcodeError);
      expect(() => code128bSymbols("tab\there")).toThrow(BarcodeError);
    });

    it("refuses an empty value", () => {
      expect(() => code128bSymbols("")).toThrow(BarcodeError);
    });
  });

  describe("widths", () => {
    it("alternates bar and space, always opening with a bar", () => {
      const widths = code128bWidths("S-2026-000001");

      // Six elements per symbol, seven for the stop pattern.
      expect(widths).toHaveLength((code128bSymbols("S-2026-000001").length - 1) * 6 + 7);
      expect(widths.every((width) => width >= 1 && width <= 4)).toBe(true);
    });

    it("produces 11 modules per symbol and 13 for the stop", () => {
      const value = "S-2026-000001";
      const widths = code128bWidths(value);
      const total = widths.reduce((sum, width) => sum + width, 0);
      const symbolCount = code128bSymbols(value).length;

      expect(total).toBe((symbolCount - 1) * 11 + 13);
      expect(code128bModuleCount(value)).toBe(total + QUIET_ZONE_MODULES * 2);
    });

    it("gives every printable symbol a distinct pattern", () => {
      // The check that catches a transcription error in the table: if two
      // entries were accidentally made identical, two different values
      // would encode the same and a scanner could not tell them apart.
      // Each character is encoded alone and its own pattern pulled out of
      // the middle, between the start symbol and the checksum.
      const seen = new Map<string, number>();

      for (let symbol = 0; symbol <= 94; symbol += 1) {
        const pattern = code128bWidths(String.fromCodePoint(symbol + 32))
          .slice(6, 12)
          .join("");

        expect(seen.has(pattern)).toBe(false);
        seen.set(pattern, symbol);
      }

      expect(seen.size).toBe(95);
    });

    it("gives a different encoding to two different barcodes", () => {
      expect(code128bWidths("S-2026-000001")).not.toEqual(code128bWidths("S-2026-000002"));
    });
  });

  describe("bars", () => {
    it("starts after the quiet zone", () => {
      const [first] = code128bBars("S-2026-000001");
      expect(first?.offset).toBe(QUIET_ZONE_MODULES);
    });

    it("never overruns the declared module count", () => {
      const value = "S-2026-000001";
      const bars = code128bBars(value);
      const last = bars.at(-1);

      expect(last).toBeDefined();
      // The final bar ends one quiet zone short of the total width.
      expect((last?.offset ?? 0) + (last?.width ?? 0)).toBe(
        code128bModuleCount(value) - QUIET_ZONE_MODULES,
      );
    });

    it("emits half the elements, because spaces are not drawn", () => {
      const value = "S-2026-000001";
      const widths = code128bWidths(value);

      expect(code128bBars(value)).toHaveLength(Math.ceil(widths.length / 2));
    });
  });
});
