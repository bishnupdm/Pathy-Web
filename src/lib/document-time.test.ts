import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { documentDate, documentStamp } from "./document-time";

describe("a moment on a document", () => {
  it("is India time, so the date can move with it", () => {
    expect(documentStamp("2026-12-19T20:00:00.000Z")).toBe("20/12/2026 01:30");
    expect(documentDate("2026-12-19T20:00:00.000Z")).toBe("20/12/2026");
  });

  it("is a dash when missing or unreadable", () => {
    expect(documentStamp(null)).toBe("—");
    expect(documentDate("soon")).toBe("—");
  });

  it("is written with the server's own format", () => {
    const format = (path: string) =>
      /new Intl\.DateTimeFormat\([^)]*\)/.exec(readFileSync(path, "utf8"))?.[0];
    const mine = format(join(process.cwd(), "src/lib/document-time.ts"));

    expect(mine).toContain("Asia/Kolkata");
    expect(mine).toBe(format(join(process.cwd(), "../labman-server/src/common/document-time.ts")));
  });
});
