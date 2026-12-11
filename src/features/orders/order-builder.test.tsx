// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { OrderableTest } from "./types";

/**
 * The catalogue panel of the order builder — docs/UI_IMPLEMENTATION_PLAN.md
 * §F.6, §F.7, docs/DESIGN.md §30, §47, §48, §58.
 *
 * `specimen-plan.test.tsx` covers what the builder says an order will *need*.
 * This covers finding the thing to order and seeing what has been chosen:
 * the states the panel can be in, the keyboard, and the two refusals it now
 * makes before the order is sent rather than after.
 *
 * Each of these is a defect that shipped. A failed catalogue read rendered
 * "No tests match", so an unreachable server looked like an empty
 * laboratory; the page cap was invisible, so twenty rows out of fifty-seven
 * looked like all of them; `Enter` on an already-added row did nothing
 * silently; and a discount larger than its line was refused by a CHECK
 * constraint after the receptionist had committed in front of the patient.
 */

const calls: string[] = [];

/** What the two catalogue endpoints answer, and whether they answer at all. */
const catalogue: {
  tests: OrderableTest[];
  packages: { id: string; name: string; code: string; price: string }[];
  /** What the server counted, where that exceeds the rows it returns. */
  testTotal?: number;
  fail: boolean;
} = { tests: [], packages: [], fail: false };

vi.mock("@/lib/api-client", () => ({
  apiRequest: (path: string) => {
    calls.push(`GET ${path}`);
    if (catalogue.fail) return Promise.reject(new Error("offline"));
    if (path === "/api/v1/tests") {
      return Promise.resolve({
        data: catalogue.tests,
        meta: { total: catalogue.testTotal ?? catalogue.tests.length },
      });
    }
    if (path === "/api/v1/packages") {
      return Promise.resolve({
        data: catalogue.packages,
        meta: { total: catalogue.packages.length },
      });
    }
    return Promise.resolve({ data: [] });
  },
  // Only the master-data pickers and the order POST come this way, and no
  // case here places an order.
  apiData: (path: string) => {
    calls.push(`GET ${path}`);
    return Promise.resolve([]);
  },
  ApiError: class extends Error {},
}));

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), dismiss: vi.fn() };
vi.mock("@/lib/use-toast", () => ({ useToast: () => toast }));

afterEach(() => {
  cleanup();
  calls.length = 0;
  catalogue.tests = [];
  catalogue.packages = [];
  catalogue.testTotal = undefined;
  catalogue.fail = false;
});

const test = (overrides: Partial<OrderableTest> & { id: string; name: string }): OrderableTest => ({
  code: overrides.id.toUpperCase(),
  price: "100.00",
  departmentId: null,
  requiresSpecimen: false,
  sampleTypeId: null,
  containerId: null,
  resultType: "QUANTITATIVE",
  turnaroundTime: null,
  ...overrides,
});

const patient = {
  id: "p-1",
  patientCode: "P-2026-004821",
  firstName: "Ramesh",
  lastName: "Kulkarni",
  gender: "MALE" as const,
  dateOfBirth: "1984-02-01",
  dobIsEstimated: false,
};

const visit = { id: "v-1", visitNumber: "V-2026-00412", branch: { id: "b-1", name: "Andheri" } };

async function renderBuilder() {
  const { OrderBuilder } = await import("./order-builder");
  return render(
    <OrderBuilder
      patient={patient as unknown as Parameters<typeof OrderBuilder>[0]["patient"]}
      visit={visit as unknown as Parameters<typeof OrderBuilder>[0]["visit"]}
      onPlaced={vi.fn()}
    />,
  );
}

/** The search box, which is also the listbox's combobox. */
function searchBox() {
  return screen.getByLabelText("Search the catalogue");
}

/** The selection panel, whose heading carries its own count. */
function selection() {
  return screen.getByRole("region", { name: /^Selected/ });
}

describe("the catalogue panel", () => {
  it("distinguishes a catalogue that cannot be read from one with no matches", async () => {
    // The defect: `.catch()` cleared both lists, so this state rendered
    // "No tests match" — and the only recovery offered was to search again
    // for something that was never going to appear.
    catalogue.fail = true;
    await renderBuilder();

    expect(await screen.findByText(/The test and package lists did not load/)).toBeTruthy();
    // And it says the selection is unaffected, because it is: the order can
    // still be placed from what is already chosen.
    expect(screen.getByText(/Nothing is wrong with what you have selected/)).toBeTruthy();

    catalogue.fail = false;
    catalogue.tests = [test({ id: "t1", name: "Glucose" })];
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("option", { name: /Glucose/ })).toBeTruthy();
    expect(screen.queryByText(/The test and package lists did not load/)).toBeNull();
  });

  it("says how much of the catalogue it is showing when the page is capped", async () => {
    // 20 rows per catalogue is the cap (§F.7). It used to be invisible, so
    // a receptionist searching a common word saw twenty rows and no reason
    // to think there were more.
    catalogue.tests = Array.from({ length: 20 }, (_, index) =>
      test({ id: `t${String(index)}`, name: `Blood test ${String(index)}` }),
    );
    catalogue.testTotal = 57;

    await renderBuilder();

    expect(
      await screen.findByText(
        /Showing the first 20 of 57 matches — narrow the search to reach the rest/,
      ),
    ).toBeTruthy();
  });

  it("counts the matches it has when nothing is held back", async () => {
    catalogue.tests = [test({ id: "t1", name: "Glucose" }), test({ id: "t2", name: "Urea" })];
    await renderBuilder();

    expect(await screen.findByText("2 matches")).toBeTruthy();
    expect(screen.queryByText(/Showing the first/)).toBeNull();
  });

  it("offers a way out of a search that matched nothing", async () => {
    // docs/DESIGN.md §48: an empty state explains what happened and offers
    // the action that resolves it.
    catalogue.tests = [test({ id: "t1", name: "Glucose" })];
    await renderBuilder();
    await screen.findByRole("option", { name: /Glucose/ });

    catalogue.tests = [];
    await userEvent.type(searchBox(), "zzz");

    expect(await screen.findByText(/Nothing in the catalogue matches “zzz”/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Clear the search" }));

    expect(searchBox()).toHaveProperty("value", "");
    // Focus comes back to the box, so the next search is typed and not
    // clicked for.
    expect(document.activeElement).toBe(searchBox());
  });

  it("names an empty catalogue as unconfigured rather than as a failed search", async () => {
    await renderBuilder();

    expect(await screen.findByText("No active tests or packages are configured yet.")).toBeTruthy();
    // Nothing to clear, so nothing offering to.
    expect(screen.queryByRole("button", { name: "Clear the search" })).toBeNull();
  });
});

describe("the keyboard", () => {
  it("adds the active row without focus leaving the search box", async () => {
    catalogue.tests = [test({ id: "t1", name: "Glucose" }), test({ id: "t2", name: "Urea" })];
    await renderBuilder();
    await screen.findByRole("option", { name: /Glucose/ });

    await userEvent.click(searchBox());
    await userEvent.keyboard("{ArrowDown}");
    await userEvent.keyboard("{Enter}");

    expect(within(selection()).getByLabelText("Discount on Urea")).toBeTruthy();
    expect(document.activeElement).toBe(searchBox());
  });

  it("announces the active row rather than only colouring it", async () => {
    // The rows were buttons with a background colour, so arrowing through
    // them announced nothing at all. One listbox with one active descendant
    // is what makes the highlight reach a screen reader.
    catalogue.tests = [test({ id: "t1", name: "Glucose" }), test({ id: "t2", name: "Urea" })];
    await renderBuilder();

    const first = await screen.findByRole("option", { name: /Glucose/ });
    const second = screen.getByRole("option", { name: /Urea/ });

    await userEvent.click(searchBox());
    expect(searchBox().getAttribute("aria-activedescendant")).toBe(first.id);

    await userEvent.keyboard("{ArrowDown}");
    expect(searchBox().getAttribute("aria-activedescendant")).toBe(second.id);

    // And it wraps, rather than stopping dead at the end of the list.
    await userEvent.keyboard("{ArrowDown}");
    expect(searchBox().getAttribute("aria-activedescendant")).toBe(first.id);
  });

  it("skips what is already added, so Enter always adds something", async () => {
    // Pressing Enter on an added row did nothing, silently — which reads as
    // a broken key rather than as a duplicate being prevented.
    catalogue.tests = [test({ id: "t1", name: "Glucose" }), test({ id: "t2", name: "Urea" })];
    await renderBuilder();
    await screen.findByRole("option", { name: /Glucose/ });

    await userEvent.click(searchBox());
    await userEvent.keyboard("{Enter}{Enter}");

    expect(within(selection()).getByLabelText("Discount on Glucose")).toBeTruthy();
    expect(within(selection()).getByLabelText("Discount on Urea")).toBeTruthy();
    // The added rows stay visible and say so, rather than disappearing.
    expect(screen.getByRole("option", { name: /Glucose/ })).toHaveProperty("ariaSelected", "true");
  });

  it("clears the search on Escape, and leaves the key alone when there is nothing to clear", async () => {
    catalogue.tests = [test({ id: "t1", name: "Glucose" })];
    await renderBuilder();
    await screen.findByRole("option", { name: /Glucose/ });

    await userEvent.type(searchBox(), "gluc");
    expect(searchBox()).toHaveProperty("value", "gluc");

    await userEvent.keyboard("{Escape}");
    expect(searchBox()).toHaveProperty("value", "");

    // docs/DESIGN.md §58: a shortcut must never interfere with normal text
    // input, so an empty box does not swallow the key.
    await userEvent.keyboard("{Escape}");
    expect(searchBox()).toHaveProperty("value", "");
  });
});

describe("the selection", () => {
  it("refuses a discount larger than the line it applies to", async () => {
    // A CHECK constraint refuses this, and `OrdersService` reports it — but
    // only after the order has been submitted. The rule is the server's; the
    // only thing moved here is when it is said.
    catalogue.tests = [test({ id: "t1", name: "Glucose", price: "100.00" })];
    await renderBuilder();
    await userEvent.click(await screen.findByRole("option", { name: /Glucose/ }));

    const discount = within(selection()).getByLabelText("Discount on Glucose");
    await userEvent.type(discount, "200");

    expect(within(selection()).getByText(/More than the/)).toBeTruthy();
    expect(discount.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("button", { name: "Place order" }).hasAttribute("disabled")).toBe(true);
    expect(calls.filter((call) => call.startsWith("POST"))).toEqual([]);

    // Corrected, and the order is placeable again.
    await userEvent.clear(discount);
    await userEvent.type(discount, "20");
    expect(within(selection()).queryByText(/More than the/)).toBeNull();
    expect(screen.getByRole("button", { name: "Place order" }).hasAttribute("disabled")).toBe(
      false,
    );
  });

  it("refuses a discount that is not an amount", async () => {
    catalogue.tests = [test({ id: "t1", name: "Glucose", price: "100.00" })];
    await renderBuilder();
    await userEvent.click(await screen.findByRole("option", { name: /Glucose/ }));

    await userEvent.type(within(selection()).getByLabelText("Discount on Glucose"), "1.234");

    expect(
      within(selection()).getByText(
        "An amount with at most two decimal places, and no minus sign.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Place order" }).hasAttribute("disabled")).toBe(true);
  });

  it("shows what a discounted line comes to", async () => {
    // The figure read back to the patient. Exact, in integer paise — the
    // same arithmetic as the running total (docs/DATABASE.md §2).
    catalogue.tests = [test({ id: "t1", name: "Glucose", price: "100.00" })];
    await renderBuilder();
    await userEvent.click(await screen.findByRole("option", { name: /Glucose/ }));

    await userEvent.type(within(selection()).getByLabelText("Discount on Glucose"), "25.50");

    // Scoped to the line itself, not the totals band: with one line the two
    // figures are the same number, and the point here is the per-line one.
    const line = within(selection()).getByLabelText("Discount on Glucose").closest("li");
    expect(line).not.toBeNull();
    const row = within(line as HTMLElement);
    expect(row.getByText("₹74.50")).toBeTruthy();
    // The undiscounted price stays on screen beside it.
    expect(row.getByText("₹100.00")).toBeTruthy();
  });

  it("clears a whole selection at once, once there is more than one line", async () => {
    catalogue.tests = [test({ id: "t1", name: "Glucose" }), test({ id: "t2", name: "Urea" })];
    await renderBuilder();

    await userEvent.click(await screen.findByRole("option", { name: /Glucose/ }));
    // One line has its own remove button; the bulk action appears with the
    // second.
    expect(screen.queryByRole("button", { name: "Clear all" })).toBeNull();

    await userEvent.click(screen.getByRole("option", { name: /Urea/ }));
    await userEvent.click(screen.getByRole("button", { name: "Clear all" }));

    expect(within(selection()).getByText(/Nothing selected yet/)).toBeTruthy();
    // Both rows are addable again, rather than stuck as "Added".
    expect(screen.getByRole("option", { name: /Glucose/ })).toHaveProperty("ariaSelected", "false");
  });

  it("counts the selection in its own heading", async () => {
    catalogue.tests = [test({ id: "t1", name: "Glucose" })];
    await renderBuilder();

    expect(screen.getByRole("heading", { name: "Selected" })).toBeTruthy();
    await userEvent.click(await screen.findByRole("option", { name: /Glucose/ }));
    expect(screen.getByRole("heading", { name: "Selected (1)" })).toBeTruthy();
  });
});
