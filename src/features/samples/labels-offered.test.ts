import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { labelsOffered } from "./labels-offered";

/** Label printing is hidden for now (HIDDEN_PAGES.md). */
describe("label printing", () => {
  it("is not offered", () => {
    expect(labelsOffered()).toBe(false);
  });

  it("is asked about by every screen that leads to it", () => {
    const src = join(process.cwd(), "src");
    // The list that hides it, the question itself, and the page.
    const itself = /nav-items\.ts$|labels-offered\.ts$|samples\/labels\/page\.tsx$/;
    const leading = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !itself.test(file))
      .filter((file) => /["'`]\/samples\/labels/.test(readFileSync(join(src, file), "utf8")));

    // A case, a sample, the search box and the two halves of the collection list.
    expect(leading).toHaveLength(5);
    for (const file of leading) {
      expect(readFileSync(join(src, file), "utf8"), file).toContain("labelsOffered()");
    }
  });
});
