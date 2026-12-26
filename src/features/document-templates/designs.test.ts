import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { inkOn } from "./designs";

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf8").replace(/^import .*$/m, "");

describe("the designs", () => {
  it("are the same file on the server, so the page and the PDF match", () => {
    expect(read("./designs.ts")).toBe(read("../../../../labman-server/src/documents/designs.ts"));
  });

  it("keep type readable on any main colour", () => {
    expect(inkOn("#1d3557")).toBe("#ffffff");
    expect(inkOn("#f7e08a")).toBe("#16181d");
    expect(inkOn("#ffffff")).toBe("#16181d");
  });
});
