// @vitest-environment jsdom

import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { queryClient } from "@/lib/query-client";
import type { OrderItem } from "@/features/orders/types";
import { nextTest } from "./case-tests";
import { ResultEntry } from "./result-entry";
import { SheetDocumentHead } from "./sheet-document-head";
import { RESULT_LABEL } from "./types";
import type { EntrySheet, ResultStatus, SheetHeader } from "./types";

/**
 * A case of several tests on the result page: seeing them, moving between them, and not
 * losing what was typed on the way (docs/UI_IMPLEMENTATION_PLAN.md §Z.11).
 */

const { apiData, push, server, ApiError } = vi.hoisted(() => ({
  apiData: vi.fn<(path: string, options?: unknown) => Promise<unknown>>(),
  push: vi.fn(),
  server: { items: [] as unknown[] },
  ApiError: class extends Error {},
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/use-toast", () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (code: string) => !code.startsWith("report:") }),
}));
vi.mock("@/lib/api-client", () => ({
  apiData,
  ApiError,
  apiRequest: () => Promise.resolve({ data: { id: "o", items: server.items } }),
}));

const line = (id: string, name: string, status = "PENDING", resultType = "QUANTITATIVE") =>
  ({ id, status, test: { id: `t-${id}`, name, code: id, resultType } }) as unknown as OrderItem;

const FASTING = line("a", "Fasting Blood Sugar");
const CULTURE = line("b", "Urine Culture", "PENDING", "MICROBIOLOGY");
const LIPID = line("c", "Lipid Profile", "COMPLETED");
const WITHDRAWN = line("d", "Uric Acid", "CANCELLED");
const PRANDIAL = line("e", "Post Prandial Blood Sugar");

afterEach(() => {
  cleanup();
  queryClient.clear();
  apiData.mockReset();
  push.mockReset();
});

describe("the case's tests over the sheet", () => {
  const tab = (name: string) => screen.getByText(name).closest("li")!;
  const head = async (items: OrderItem[], status: ResultStatus | null = null) => {
    server.items = items;
    const { id, test } = items[0]!;
    const opened = { orderItem: { id, orderId: "o", test: { ...test, method: "Hexokinase" } } };
    render(<SheetDocumentHead sheet={opened as unknown as SheetHeader} status={status} />);
    if (items.length > 1) await screen.findByRole("navigation", { name: "Tests in this case" });
  };

  it("says how many are done, and where each one stands, in words", async () => {
    await head([FASTING, CULTURE, LIPID, WITHDRAWN, PRANDIAL]);

    // The withdrawn one is not work, so it is neither counted nor numbered.
    expect(screen.getByText("1 of 4 done")).toBeDefined();
    expect(tab("Urine Culture").textContent).toContain("To do");
    expect(tab("Lipid Profile").textContent).toContain("Done");
    expect(tab("Uric Acid").textContent).toContain("Withdrawn");
    expect(tab("Post Prandial Blood Sugar").textContent).toMatch(/^4/);
    expect(screen.getByText("Method: Hexokinase")).toBeDefined();
  });

  it("marks the open one, and links the others to their own kind of sheet", async () => {
    await head([FASTING, CULTURE, WITHDRAWN]);

    expect(tab("Fasting Blood Sugar").querySelector("[aria-current=page]")).not.toBeNull();
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/results/b/microbiology",
    ]);
  });

  it("says how far the open one is as the sheet knows it, and names it once", async () => {
    await head([FASTING, PRANDIAL], "SUBMITTED");

    expect(tab("Fasting Blood Sugar").textContent).toContain(RESULT_LABEL.SUBMITTED);
    expect(screen.getAllByText("Fasting Blood Sugar")).toHaveLength(1);
    // The heading is there for a screen reader, which is told the two together.
    expect(
      screen.getByRole("heading", { name: `Fasting Blood Sugar, ${RESULT_LABEL.SUBMITTED}` }),
    ).toBeDefined();
  });

  it("is a plain heading for a case of one test", async () => {
    await head([FASTING]);
    await act(async () => {});

    expect(screen.getByRole("heading", { name: /^Fasting Blood Sugar/ })).toBeDefined();
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByText(/ done$/)).toBeNull();
  });
});

describe("which test is next", () => {
  const after = (tests: OrderItem[], current: string) => nextTest(tests, current)?.id ?? null;

  it("goes on from the open one, then round from the first", () => {
    expect(after([FASTING, CULTURE, PRANDIAL], "b")).toBe("e");
    expect(after([FASTING, CULTURE, PRANDIAL], "e")).toBe("a");
  });

  it("skips what is done or withdrawn, and never answers the open one", () => {
    expect(after([FASTING, LIPID, WITHDRAWN, PRANDIAL], "a")).toBe("e");
    expect(after([FASTING, LIPID, WITHDRAWN], "a")).toBeNull();
    expect(after([], "a")).toBeNull();
  });
});

const sheet = (status: string | null) =>
  ({
    orderItem: {
      id: "a",
      orderId: "o",
      status: "PENDING",
      test: { id: "t-a", name: "Fasting Blood Sugar", code: "FBS", method: null },
      order: { id: "o", orderNumber: "2600005", status: "IN_PROGRESS", createdAt: "2026-12-31" },
    },
    sample: null,
    drawnAt: "2026-12-31T05:00:00Z",
    enterable: true,
    blockedReason: null,
    requiresVerification: false,
    rows: [
      {
        parameter: { id: "g", name: "Glucose", code: "G", dataType: "NUMERIC", unit: "mg/dL" },
        options: [],
        referenceRange: null,
        previous: null,
        criticalAcknowledged: false,
        returnedReason: null,
        result:
          status === null
            ? null
            : { value: "95.0000", status, flag: null, version: 1, updatedAt: "2026-12-31" },
      },
    ],
  }) as unknown as EntrySheet;

const open = (status: string | null, onSaved = vi.fn()) => {
  const nothing = () => undefined;
  render(
    <ResultEntry
      sheet={sheet(status)}
      onSaved={onSaved}
      onReleased={nothing}
      onAcknowledge={nothing}
      onAmend={nothing}
    />,
  );
};

describe("moving to the case's next test", () => {
  beforeEach(() => {
    server.items = [FASTING, PRANDIAL];
  });
  const next = () => screen.queryByRole("link", { name: "Next test: Post Prandial Blood Sugar" });

  it("is offered at the top once this one is submitted, and shakes for attention", async () => {
    server.items = [{ ...FASTING, status: "COMPLETED" }, PRANDIAL];
    open("VERIFIED");

    await waitFor(() => expect(next()?.getAttribute("href")).toBe("/results/e"));
    const bar = screen.getByRole("navigation", { name: "Breadcrumb" }).parentElement;
    expect(bar?.contains(next())).toBe(true);
    await waitFor(() => expect(next()?.classList.contains("nudge")).toBe(true));
  });

  it("is not offered while this one is still to do, or when the rest are done", async () => {
    open(null);
    await screen.findByText("0 of 2 done");
    expect(next()).toBeNull();

    cleanup();
    queryClient.clear();
    server.items = [LIPID, { ...PRANDIAL, status: "COMPLETED" }];
    open("VERIFIED");
    await screen.findByText("2 of 2 done");
    expect(next()).toBeNull();
  });
});

describe("leaving with something typed", () => {
  const box = () => screen.getByRole("textbox");
  const leave = async () => {
    await userEvent.click(await screen.findByRole("link", { name: /Post Prandial/ }));
  };
  const answer = async (name: string) => {
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name }));
  };

  beforeEach(() => {
    server.items = [FASTING, PRANDIAL];
  });

  it("asks, and saves it as a draft on the way", async () => {
    apiData.mockResolvedValue(sheet("DRAFT"));
    open(null);
    await userEvent.type(box(), "95");
    await leave();
    expect(push).not.toHaveBeenCalled();

    await answer("Save draft");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/results/e"));
    expect(apiData.mock.calls.map(([path]) => path)).toEqual(["/api/v1/order-items/a/results"]);
  });

  it("stays, and says why, when it could not be saved", async () => {
    apiData.mockRejectedValue(new Error("offline"));
    open(null);
    await userEvent.type(box(), "95");
    await leave();
    await answer("Save draft");

    expect((await screen.findByRole("alert")).textContent).toContain("Could not save");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(push).not.toHaveBeenCalled();
    expect((box() as HTMLInputElement).value).toBe("95");
  });

  it("goes without saving when told to", async () => {
    open(null);
    await userEvent.type(box(), "95");
    await leave();
    await answer("Leave without saving");
    expect(push).toHaveBeenCalledWith("/results/e");
    expect(apiData).not.toHaveBeenCalled();
  });

  it("offers no saving of a value that cannot be saved", async () => {
    open(null);
    await userEvent.type(box(), "abc");
    await leave();
    const asked = within(screen.getByRole("dialog"));
    expect(asked.queryByRole("button", { name: "Save draft" })).toBeNull();
    expect(asked.getByText(/Correct the highlighted values/)).toBeDefined();
  });

  it("does not ask when nothing was typed, or it is the value already saved", async () => {
    open("DRAFT");
    await userEvent.clear(box());
    await userEvent.type(box(), "95");
    const link = await screen.findByRole("link", { name: /Post Prandial/ });
    // Next's own link needs its router. Only whether it was held back matters here.
    link.addEventListener("click", (event) => event.preventDefault());
    act(() => link.click());
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
