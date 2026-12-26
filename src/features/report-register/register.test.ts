import { describe, expect, it } from "vitest";

import { ageSex, nextAction, sortFrom, stageFrom, viewHref } from "./types";
import type { RegisterItem, RegisterRow } from "./types";

/**
 * The register's pure decisions.
 *
 * Three of them are worth a test on their own, because each is a place the
 * screen can be quietly wrong rather than visibly broken:
 *
 * - **`nextAction`** decides the one verb on a row. Offering the wrong one
 *   sends somebody to a screen that refuses them (PRA-034), and offering
 *   one they may not perform is the same defect with a permission attached.
 * - **`stageFrom`/`sortFrom`** read user input off a URL. A stale bookmark
 *   must land on a list, never on an empty one or a crash.
 * - **`ageSex`** is printed beside a patient's name on every row, and a
 *   wrong sex letter beside a right name is the kind of error nobody
 *   reports because it looks deliberate.
 *
 * The screen itself is not rendered here: every figure on it comes from the
 * server, and `test/report-register.spec.ts` is what holds those to
 * account.
 */

const item = (overrides: Partial<RegisterItem> = {}): RegisterItem => ({
  orderItemId: "item-1",
  testId: "test-1",
  name: "Liver Panel",
  code: "LFT",
  resultType: "QUANTITATIVE",
  status: "PENDING",
  ...overrides,
});

const row = (overrides: Partial<RegisterRow> = {}): RegisterRow => ({
  orderId: "order-1",
  orderNumber: "ORD-0001",
  registeredAt: "2026-12-20T12:00:00.000Z",
  priority: "ROUTINE",
  orderStatus: "CONFIRMED",
  stage: "NEW",
  branch: { id: "branch-1", name: "Main", code: "L1" },
  patient: {
    id: "patient-1",
    name: "Diya Sharma",
    code: "P-0001",
    gender: "FEMALE",
    dateOfBirth: "2002-04-11",
    dobIsEstimated: false,
    phone: "9876543210",
  },
  doctor: null,
  lines: { total: 1, reported: 0 },
  report: null,
  items: [item()],
  ...overrides,
});

const everything = () => true;
const nothing = () => false;
const entry = (one: RegisterItem) => `/results/${one.orderItemId}`;

describe("the stage a URL asks for", () => {
  it("takes a stage it knows", () => {
    expect(stageFrom("FINAL")).toBe("FINAL");
    expect(stageFrom("ALL")).toBe("ALL");
  });

  it("falls back to every stage rather than to an empty list", () => {
    // A stale bookmark, a typo, or a parameter from a different screen.
    expect(stageFrom("AWAITING_RELEASE")).toBe("ALL");
    expect(stageFrom("")).toBe("ALL");
    expect(stageFrom(null)).toBe("ALL");
  });
});

describe("the sort order", () => {
  it("puts urgent work first by default", () => {
    expect(sortFrom(null)).toBe("URGENT");
    expect(sortFrom("nonsense")).toBe("URGENT");
  });

  it("takes oldest or newest first when asked", () => {
    expect(sortFrom("OLDEST")).toBe("OLDEST");
    expect(sortFrom("NEWEST")).toBe("NEWEST");
  });
});

describe("age and sex", () => {
  it("reads as a report header writes it", () => {
    expect(ageSex(row().patient!, 24)).toBe("24 YRS / F");
  });

  it("says nothing rather than guessing when there is no birth date", () => {
    expect(ageSex({ ...row().patient!, gender: "MALE" }, null)).toBe("— / M");
  });

  it("does not fold a third gender into one of the other two", () => {
    expect(ageSex({ ...row().patient!, gender: "OTHER" }, 30)).toBe("30 YRS / O");
  });
});

describe("the one verb a row is waiting for", () => {
  it("sends an untouched registration straight to its only sheet", () => {
    const action = nextAction(row(), everything, entry);

    expect(action).toEqual({ label: "Enter results", href: "/results/item-1", kind: "link" });
  });

  it("sends an order with several outstanding tests to the first of them", () => {
    // It used to send them to the order screen so the lines could be picked
    // from a list; `SheetTests` puts that list on the sheet itself (§V).
    const action = nextAction(
      row({
        items: [item(), item({ orderItemId: "item-2", code: "GLU" })],
        lines: { total: 2, reported: 0 },
      }),
      everything,
      entry,
    );

    expect(action?.href).toBe("/results/item-1");
    expect(action?.kind).toBe("link");
  });

  it("skips the line already reported and opens the one that is not", () => {
    const action = nextAction(
      row({
        stage: "IN_PROGRESS",
        items: [
          item({ status: "COMPLETED" }),
          item({ orderItemId: "item-2", code: "GLU", status: "PENDING" }),
        ],
        lines: { total: 2, reported: 1 },
      }),
      everything,
      entry,
    );

    expect(action?.href).toBe("/results/item-2");
  });

  it("offers nothing at all to somebody who may not enter a result", () => {
    // Omitted, never disabled: a disabled control invites somebody to find
    // out why, and the answer is always "ask an administrator".
    expect(nextAction(row(), nothing, entry)).toBeNull();
  });

  it("offers generation as a write, not as a journey to another screen", () => {
    const action = nextAction(
      row({ stage: "FINAL", lines: { total: 1, reported: 1 } }),
      everything,
      entry,
    );

    // `href: null` is the signal the row renders a button rather than a
    // link: generating renders a PDF and can refuse, so it happens where it
    // is offered (§V).
    expect(action).toEqual({ label: "Generate", href: null, kind: "generate" });
  });

  it("offers release once the document exists", () => {
    const action = nextAction(
      row({
        stage: "FINAL",
        report: {
          id: "report-1",
          reportNumber: "REP-0001",
          status: "GENERATED",
          versionNumber: 1,
          releasedAt: null,
          delivered: false,
        },
      }),
      everything,
      entry,
    );

    expect(action).toEqual({ label: "Release", href: "/reports/report-1", kind: "link" });
  });

  it("asks for the amendment to be released, which is the urgent row of the day", () => {
    const action = nextAction(
      row({
        stage: "AMENDED",
        report: {
          id: "report-1",
          reportNumber: "REP-0001",
          status: "AMENDED",
          versionNumber: 2,
          releasedAt: "2026-12-19T10:00:00.000Z",
          delivered: true,
        },
      }),
      everything,
      entry,
    );

    expect(action).toEqual({ label: "Release amendment", href: "/reports/report-1", kind: "link" });
  });

  it("offers a send only while a released report has not gone out", () => {
    const released = {
      id: "report-1",
      reportNumber: "REP-0001",
      status: "RELEASED" as const,
      versionNumber: 1,
      releasedAt: "2026-12-19T10:00:00.000Z",
      delivered: false,
    };

    expect(nextAction(row({ stage: "SIGNED_OFF", report: released }), everything, entry)).toEqual({
      label: "Send report",
      href: "/reports/report-1",
      kind: "link",
    });

    // Delivered, so there is nothing left to do about it.
    expect(
      nextAction(
        row({ stage: "SIGNED_OFF", report: { ...released, delivered: true } }),
        everything,
        entry,
      ),
    ).toBeNull();
  });
});

describe("where View goes", () => {
  it("opens the document when there is one", () => {
    expect(
      viewHref(
        row({
          report: {
            id: "report-1",
            reportNumber: "REP-0001",
            status: "RELEASED",
            versionNumber: 1,
            releasedAt: null,
            delivered: false,
          },
        }),
        entry,
      ),
    ).toBe("/reports/report-1");
  });

  it("opens the first test's sheet when there is none — never the order screen", () => {
    // §V withdrew the order screens from the operational path, so a row
    // whose only destination was one would be a row that goes nowhere.
    expect(viewHref(row(), entry)).toBe("/results/item-1");
  });

  it("goes nowhere at all for a registration carrying no test line", () => {
    expect(viewHref(row({ items: [] }), entry)).toBeNull();
  });
});
