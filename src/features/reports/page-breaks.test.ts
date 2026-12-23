import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * What may fall across a page break, and that it has not drifted from the
 * server's answer (docs/UI_IMPLEMENTATION_PLAN.md §AF.8).
 *
 * ## Why this is a drift test
 *
 * The report is drawn twice — `ReportHtmlService` for the PDF and
 * `report-sheet.tsx` for the screen and its print copy — and §Y.4 is the
 * standing rule that the two move together. Pagination is the part of
 * that pair nothing else can check: both renderings look correct in
 * isolation, and the disagreement only appears on the second page of a
 * document long enough to have one.
 *
 * It bit exactly once. `globals.css` said `.report-test { break-inside:
 * avoid }` — never split a test — while the server says `break-inside:
 * auto`, deliberately. A 24-parameter panel is about 200mm; the body
 * between a full-page letterhead's reserved zones is about 225mm; once
 * the identity block had taken its share the panel no longer fitted, so
 * it moved **whole** to page two and left page one blank below the
 * patient. The PDF, obeying `auto`, had always filled the page.
 *
 * The rules are compared rather than the selectors, because the two
 * projects name their classes differently (`.test` / `.report-test`) and
 * it is the policy that has to agree.
 */
const SERVER = "../../../../labman-server/src/reports/report-html.service.ts";

const server = readFileSync(new URL(SERVER, import.meta.url), "utf8");
const browser = readFileSync("src/app/globals.css", "utf8");

/**
 * The break policy declared for `name`.
 *
 * Searches every rule with that selector, not the first: a class is
 * typically styled once for the screen and again inside `@media print`,
 * and only one of the two says anything about breaking.
 */
function breakRuleFor(css: string, name: string): string {
  for (let at = css.indexOf(name); at !== -1; at = css.indexOf(name, at + 1)) {
    const open = css.indexOf("{", at);
    const body = css.slice(open, css.indexOf("}", open));
    if (body.includes("break-inside")) return body;
  }

  expect.fail(`no break-inside rule for ${name}`);
}

describe("the report's page breaks mirror the server's", () => {
  it("lets a long test split across pages, on both sides", () => {
    // Stated on both rather than left to the default: `avoid` here is
    // what emptied a page, so the agreement has to be visible in both
    // files for anybody changing either.
    expect(breakRuleFor(server, ".test {")).toContain("break-inside: auto");
    expect(breakRuleFor(browser, ".report-test {")).toContain("break-inside: auto");
  });

  it("never splits a row", () => {
    expect(breakRuleFor(server, "table.values tr {")).toContain("break-inside: avoid");
    expect(breakRuleFor(browser, ".report-values tr,")).toContain("break-inside: avoid");
  });

  it("never splits an isolate or a signature", () => {
    expect(breakRuleFor(server, ".isolate {")).toContain("break-inside: avoid");
    expect(breakRuleFor(server, ".signature {")).toContain("break-inside: avoid");

    // One rule covers both in the browser; the selector list is what the
    // row assertion above reads, so this checks they are in it.
    const shared = browser.slice(browser.indexOf(".report-values tr,"));
    expect(shared.slice(0, shared.indexOf("{"))).toContain(".report-isolate");
    expect(shared.slice(0, shared.indexOf("{"))).toContain(".report-signature");
  });

  it("keeps a narrative section off a fold", () => {
    expect(breakRuleFor(server, ".prose {")).toContain("break-inside: avoid-page");
    expect(breakRuleFor(browser, ".report-prose {")).toContain("break-inside: avoid-page");
  });
});
