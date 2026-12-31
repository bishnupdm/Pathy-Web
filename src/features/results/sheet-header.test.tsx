// @vitest-environment jsdom

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MicroEntry } from "./micro-entry";
import { NarrativeEntry } from "./narrative-entry";
import { ResultEntry } from "./result-entry";
import type { EntrySheet, MicroSheet, NarrativeSheet } from "./types";

/**
 * Save and submit are at the top of a result sheet, on all three of them, with
 * what stops them said beside them (docs/UI_IMPLEMENTATION_PLAN.md §Z.7).
 */

const { apiData, granted } = vi.hoisted(() => ({
  apiData: vi.fn<(path: string, options?: unknown) => Promise<unknown>>(),
  granted: { current: ["result:enter", "result:submit"] },
}));

vi.mock("@/lib/use-toast", () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (code: string) => granted.current.includes(code) }),
}));
vi.mock("@/lib/api-client", () => ({ apiData, ApiError: class extends Error {} }));

afterEach(() => {
  cleanup();
  apiData.mockReset();
  granted.current = ["result:enter", "result:submit"];
});

const head = (enterable: boolean) => ({
  orderItem: {
    id: "line",
    orderId: "o",
    status: "PENDING",
    test: { id: "t", name: "Panel", code: "P", method: null },
    order: { id: "o", orderNumber: "2600001", status: "IN_PROGRESS", createdAt: "2026-12-26" },
  },
  sample: null,
  drawnAt: "2026-12-26T05:00:00Z",
  enterable,
  blockedReason: enterable ? null : "This order has been cancelled.",
  requiresVerification: false,
});

const nothing = () => undefined;

const numbers = (enterable = true) => (
  <ResultEntry
    sheet={
      {
        ...head(enterable),
        rows: [
          {
            parameter: { id: "s", name: "Sugar", code: "S", dataType: "NUMERIC", unit: null },
            options: [],
            result: null,
            referenceRange: null,
            previous: null,
            criticalAcknowledged: false,
            returnedReason: null,
          },
        ],
      } as unknown as EntrySheet
    }
    onSaved={nothing}
    onAcknowledge={nothing}
    onAmend={nothing}
  />
);

const culture = (enterable = true, amending = false) => (
  <MicroEntry
    sheet={
      {
        ...head(enterable),
        revision: "r",
        result: null,
        organisms: [],
        antibiotics: [],
        versions: [],
      } as unknown as MicroSheet
    }
    amending={amending}
    onSaved={nothing}
    onCancelAmend={nothing}
  />
);

const written = (enterable = true, amending = false) => (
  <NarrativeEntry
    sheet={
      {
        ...head(enterable),
        revision: "r",
        result: null,
        templates: [],
        versions: [],
      } as unknown as NarrativeSheet
    }
    amending={amending}
    onSaved={nothing}
    onCancelAmend={nothing}
  />
);

/** The pinned bar the breadcrumb is in. */
const bar = () =>
  within(screen.getByRole("navigation", { name: "Breadcrumb" }).parentElement as HTMLElement);

const isOff = (name: string) => bar().getByRole<HTMLButtonElement>("button", { name }).disabled;

describe("the top of a result sheet", () => {
  it.each([
    ["numbers", numbers],
    ["a culture", culture],
    ["a written report", written],
  ])("has both buttons beside the breadcrumb, once, for %s", (_, sheet) => {
    render(sheet());
    expect(isOff("Save draft")).toBe(false);
    // Nothing has been stated yet.
    expect(isOff("Submit results")).toBe(true);
    expect(screen.getAllByRole("button", { name: /^(Save draft|Submit results)$/ })).toHaveLength(
      2,
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it.each([
    ["numbers", numbers],
    ["a culture", culture],
    ["a written report", written],
  ])("still names the sheet when it is closed, without buttons, for %s", (_, sheet) => {
    render(sheet(false));
    expect(bar().getByRole("heading", { level: 1 }).textContent).toContain("2600001");
    expect(bar().queryByRole("button")).toBeNull();
  });

  it("offers submitting only to somebody who may, and nothing to somebody who only reads", () => {
    granted.current = ["result:enter"];
    const { unmount } = render(written());
    expect(bar().getByRole("button", { name: "Save draft" })).toBeTruthy();
    expect(bar().queryByRole("button", { name: "Submit results" })).toBeNull();
    unmount();

    granted.current = [];
    render(written());
    expect(bar().queryByRole("button")).toBeNull();
    expect(bar().queryByText(/impression/)).toBeNull();
  });

  it("says beside them what stops them", async () => {
    const { unmount } = render(numbers());
    await userEvent.type(screen.getByRole("textbox", { name: "Sugar result" }), "6x");
    expect(bar().getByText("Correct the highlighted values before saving.")).toBeTruthy();
    expect(isOff("Save draft")).toBe(true);
    unmount();

    render(written());
    expect(bar().getByText(/cannot be submitted without one/)).toBeTruthy();
    await userEvent.type(screen.getByRole("textbox", { name: /Impression/ }), "Gastritis.");
    expect(bar().queryByText(/cannot be submitted without one/)).toBeNull();
    expect(isOff("Submit results")).toBe(false);
  });

  it("says there what went wrong", async () => {
    render(numbers());
    await userEvent.type(screen.getByRole("textbox", { name: "Sugar result" }), "6.5");
    apiData.mockRejectedValueOnce(new Error("no answer"));
    await userEvent.click(bar().getByRole("button", { name: "Submit results" }));
    expect(await bar().findByText(/Could not save these results/)).toBeTruthy();
  });

  it("leaves an amendment's own button with its reason", () => {
    render(culture(true, true));
    expect(bar().queryByRole("button")).toBeNull();
    expect(screen.getByRole("button", { name: "Amend culture" })).toBeTruthy();
  });
});
