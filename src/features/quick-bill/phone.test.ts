import { describe, expect, it } from "vitest";

import { nationalNumber, phoneTail } from "./phone";

/**
 * What the sheet does with a mobile number.
 *
 * Both of these decide which patient a bill is attached to, so "near
 * enough" is the wrong standard: a number normalised into a different
 * subscriber registers a stranger, and a tail that disagrees with the
 * server's leaves the screen claiming a number is free that the server will
 * refuse as a duplicate.
 */
describe("the number that belongs in a +91 field", () => {
  it("keeps a plain ten-digit number as it is", () => {
    expect(nationalNumber("9876543210")).toBe("9876543210");
  });

  it("drops the spaces and punctuation of a written number", () => {
    expect(nationalNumber("98765 43210")).toBe("9876543210");
  });

  it("drops a country code the field already states", () => {
    // Capping from the front here would give 9198765432 — someone else.
    expect(nationalNumber("+91 98765 43210")).toBe("9876543210");
  });

  it("drops a trunk prefix", () => {
    expect(nationalNumber("098765 43210")).toBe("9876543210");
  });

  it("drops the eleventh keystroke rather than shifting the ten before it", () => {
    expect(nationalNumber("98765432109")).toBe("9876543210");
  });

  it("leaves a real number beginning 91 alone when it is mistyped", () => {
    // Eleven digits, not thirteen: this is 9123456789 with a stray digit,
    // not a country code, and taking "91" off would mangle it.
    expect(nationalNumber("91234567890")).toBe("9123456789");
  });

  it("passes a half-typed number through so the box can be typed into", () => {
    expect(nationalNumber("98765")).toBe("98765");
  });
});

describe("the digits two numbers are the same by", () => {
  it("recognises one subscriber written three ways", () => {
    expect(phoneTail("+91 98765 43210")).toBe("9876543210");
    expect(phoneTail("098765 43210")).toBe("9876543210");
    expect(phoneTail("9876543210")).toBe("9876543210");
  });

  it("refuses to identify a number too short to be one", () => {
    // `tailOf` on the server returns "" below ten digits, so nothing is
    // compared — and the sheet must not search on a fragment either.
    expect(phoneTail("98765")).toBe("");
  });

  it("is nothing at all for a patient with no number", () => {
    expect(phoneTail(null)).toBe("");
  });
});
