import { describe, expect, it } from "vitest";

import { AREAS, describeAction, detailsOf, deviceOf } from "./describe";

const ID = "11111111-1111-4111-8111-111111111111";

describe("the activity log in words", () => {
  it.each([
    ["payments", "void", "Voided payment"],
    ["patients", "create", "Added patient"],
    ["orders", "update", "Changed case"],
    ["tests", "status.update", "Changed status of test"],
    ["order-items", "results.submit", "Submitted result"],
    ["order-items", "micro-result", "Saved result"],
    ["order-items", "results.unit", "Changed a unit in test"],
    ["account", "sign-in.failed", "Failed sign-in"],
    ["data", "export", "Downloaded the lab's data"],
    ["new-thing", "some-step", "New thing: some step"],
  ])("%s %s", (entity, action, expected) => {
    expect(describeAction({ entity, action })).toBe(expected);
  });

  it("lists what moved, then what was typed, and hides internal ids", () => {
    expect(
      detailsOf({
        changes: {
          fields: [
            { field: "paid_amount", from: 0, to: 300 },
            { field: "doctor_id", from: ID, to: ID },
          ],
          sent: { reason: "Entered twice", invoiceId: ID, expectedVersion: 2, paidAmount: "300" },
        },
      }),
    ).toEqual([
      { label: "Paid amount", from: "0", to: "300" },
      { label: "Reason", from: null, to: "Entered twice" },
    ]);
  });

  it("reads the values out of a result sheet", () => {
    expect(
      detailsOf({
        changes: {
          fields: [],
          sent: {
            values: [{ testParameterId: ID, value: "7.2", was: "7.1", unit: "g/dL" }],
            expectedRevision: "ab",
          },
        },
      }),
    ).toEqual([{ label: "Values", from: null, to: "7.2" }]);
    // Where the unit is what was changed, it is said.
    expect(detailsOf({ changes: { fields: [], sent: { parameter: "HCT", unit: "L/L" } } })).toEqual(
      [
        { label: "Parameter", from: null, to: "HCT" },
        { label: "Unit", from: null, to: "L/L" },
      ],
    );
  });

  it("names a device, and no record twice in the filter", () => {
    expect(deviceOf("Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36")).toBe(
      "Chrome on Windows",
    );
    const all = AREAS.flatMap((area) => area.entities.split(","));
    expect(new Set(all).size).toBe(all.length);
  });
});
