// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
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

const numbers = (enterable = true, value: string | null = null) => (
  <ResultEntry
    sheet={
      {
        ...head(enterable),
        rows: [
          {
            parameter: { id: "s", name: "Sugar", code: "S", dataType: "NUMERIC", unit: null },
            result: value === null ? null : { value, status: "DRAFT", flag: null, version: 1 },
          },
          {
            parameter: { id: "u", name: "Urea", code: "U", dataType: "NUMERIC", unit: null },
            result: value === null ? null : { value, status: "DRAFT", flag: null, version: 1 },
          },
          {
            parameter: {
              id: "c",
              name: "Ratio",
              code: "R",
              dataType: "NUMERIC",
              isCalculated: true,
            },
            result: null,
          },
        ].map((row) => ({
          options: [],
          referenceRange: null,
          previous: null,
          criticalAcknowledged: false,
          returnedReason: null,
          ...row,
        })),
      } as unknown as EntrySheet
    }
    onSaved={nothing}
    onReleased={nothing}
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
        organisms: [{ id: "e", name: "E. coli", code: "ECO", gramStain: "NEGATIVE" }],
        antibiotics: [],
        versions: [],
      } as unknown as MicroSheet
    }
    amending={amending}
    onSaved={nothing}
    onReleased={nothing}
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
    onReleased={nothing}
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

describe("going somewhere else from a sheet", () => {
  // The capture-phase listener of `useLeaveGuard` answers before the link does.
  const go = () => fireEvent.click(screen.getByRole("link", { name: "Reports" }));
  const asked = () => screen.queryByRole("dialog", { name: "Save before you go?" });

  it("asks first when a culture has something chosen on it", () => {
    const { container } = render(culture());
    expect(asked()).toBeNull();
    fireEvent.change(container.querySelector("select")!, { target: { value: "NO_GROWTH" } });
    expect(go()).toBe(false);
    expect(asked()).not.toBeNull();
  });

  it("asks first when a written report has something typed in it", () => {
    render(written());
    const impression = screen.getByRole("textbox", { name: /Impression/ });
    fireEvent.change(impression, { target: { value: "Chronic gastritis." } });
    expect(go()).toBe(false);
    expect(asked()).not.toBeNull();
  });
});

describe("the submit button, once the sheet is filled in", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const submit = () => bar().getByRole("button", { name: "Submit results" });
  const isShaking = () => submit().classList.contains("nudge");
  const rest = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  const type = (name: RegExp | string, value: string) =>
    fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });

  /** The name React listens for where, as in jsdom, `animation` is not a known style. */
  const settle = () => fireEvent(submit(), new Event("webkitAnimationEnd", { bubbles: true }));

  it("shakes after the last value and a moment without typing", () => {
    render(numbers());
    type("Sugar result", "6.5");
    rest(5000);
    expect(isShaking()).toBe(false);

    // What is calculated is never typed, so it is not waited for.
    type("Urea result", "3");
    rest(500);
    type("Urea result", "31");
    rest(500);
    expect(isShaking()).toBe(false);
    rest(300);
    expect(isShaking()).toBe(true);

    settle();
    expect(isShaking()).toBe(false);
  });

  it("reminds every few seconds, and starts the wait again with each key", () => {
    render(numbers());
    type("Sugar result", "6.5");
    type("Urea result", "31");
    rest(800);
    for (let time = 0; time < 3; time += 1) {
      settle();
      rest(3500);
      expect(isShaking()).toBe(false);
      rest(600);
      expect(isShaking()).toBe(true);
    }

    settle();
    rest(3500);
    type("Urea result", "32");
    rest(3500);
    expect(isShaking()).toBe(false);
    rest(600);
    expect(isShaking()).toBe(true);
  });

  it("is quiet once the button is found, or something else has to be answered first", async () => {
    render(numbers(true, "4.0000"));
    act(() => submit().focus());
    rest(20000);
    expect(isShaking()).toBe(false);
    act(() => submit().blur());

    const question = document.createElement("div");
    question.setAttribute("aria-modal", "true");
    document.body.append(question);
    rest(20000);
    expect(isShaking()).toBe(false);
    question.remove();

    apiData.mockRejectedValueOnce(new Error("no answer"));
    fireEvent.click(submit());
    await act(() => vi.advanceTimersByTimeAsync(20000));
    expect(bar().getByText(/Could not save these results/)).toBeTruthy();
    expect(isShaking()).toBe(false);
  });

  it("does not wait as long when a value was taken out and put back", () => {
    render(numbers(true, "4.0000"));
    type("Urea result", "");
    rest(5000);
    expect(isShaking()).toBe(false);
    type("Urea result", "5");
    rest(1000);
    expect(isShaking()).toBe(true);
  });

  it("reminds on a sheet that opens filled in, though not at once", () => {
    render(numbers(true, "4.0000"));
    rest(3500);
    expect(isShaking()).toBe(false);
    rest(600);
    expect(isShaking()).toBe(true);
  });

  it("waits while something typed is not a number", () => {
    render(numbers());
    type("Sugar result", "6.5");
    type("Urea result", "3x");
    rest(5000);
    expect(isShaking()).toBe(false);
  });

  it("waits for a written report's text to be left", () => {
    render(written());
    const impression = screen.getByRole("textbox", { name: /Impression/ });
    act(() => impression.focus());
    type(/Impression/, "Chronic gastritis.");
    rest(5000);
    expect(isShaking()).toBe(false);

    act(() => impression.blur());
    rest(1000);
    expect(isShaking()).toBe(true);
  });

  it("waits for what grew, and for nothing more where nothing did", () => {
    const { container, unmount } = render(culture());
    const read = (value: string) => {
      const result = container.querySelector("select");
      if (result) fireEvent.change(result, { target: { value } });
    };
    read("GROWTH");
    rest(5000);
    expect(isShaking()).toBe(false);
    read("NO_GROWTH");
    rest(1000);
    expect(isShaking()).toBe(true);
    unmount();
  });
});
