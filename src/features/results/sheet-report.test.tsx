// @vitest-environment jsdom

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { queryClient } from "@/lib/query-client";
import { ResultEntry } from "./result-entry";
import { NarrativeEntry } from "./narrative-entry";
import { MicroEntry } from "./micro-entry";
import { signedOff } from "./types";
import type { EntrySheet, MicroSheet, NarrativeSheet } from "./types";

/**
 * What the top of a result sheet offers once it is submitted
 * (docs/UI_IMPLEMENTATION_PLAN.md §Z.8).
 */

const { apiData, printed, granted, server, ApiError } = vi.hoisted(() => ({
  apiData: vi.fn<(path: string, options?: unknown) => Promise<unknown>>(),
  printed: [] as string[],
  granted: { current: [] as string[] },
  server: { report: null as unknown, items: [] as unknown[] },
  ApiError: class extends Error {
    constructor(
      readonly status: number,
      message: string,
    ) {
      super(message);
    }
  },
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/use-toast", () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (code: string) => granted.current.includes(code) }),
}));
vi.mock("@/lib/print-pdf", () => ({
  printPdf: (path: string) => {
    printed.push(path);
    return Promise.resolve();
  },
}));
vi.mock("@/lib/api-client", () => ({
  apiData,
  ApiError,
  apiBlob: vi.fn(),
  apiRequest: (path: string) =>
    Promise.resolve({
      data: path.endsWith("/report") ? server.report : { id: "o", items: server.items },
    }),
}));

const EVERYTHING = [
  "result:enter",
  "result:submit",
  "order:read",
  "report:read",
  "report:generate",
  "report:release",
];

const SIGNED_AT = "2026-12-31T08:00:00.000Z";
const LATER = "2026-12-31T09:00:00.000Z";
const EARLIER = "2026-12-31T07:00:00.000Z";

const reportAs = (status: string, releasedAt: string | null = null) => ({
  report: {
    id: "r1",
    reportNumber: "R2600006",
    orderId: "o",
    status,
    currentVersionId: "v1",
    currentVersionNumber: 1,
    releasedAt,
  },
  versions: [],
});

const line = (name: string, status: string) => ({ id: name, status, test: { name } });

const head = {
  orderItem: {
    id: "line",
    orderId: "o",
    status: "COMPLETED",
    test: { id: "t", name: "Sugar panel", code: "P", method: null },
    order: { id: "o", orderNumber: "2600006", status: "COMPLETED", createdAt: SIGNED_AT },
  },
  sample: null,
  drawnAt: SIGNED_AT,
  enterable: true,
  blockedReason: null,
  requiresVerification: false,
};

const value = (id: string, name: string, status: string | null) => ({
  parameter: { id, name, code: id, dataType: "NUMERIC", unit: null, isCalculated: false },
  options: [],
  referenceRange: null,
  previous: null,
  criticalAcknowledged: false,
  returnedReason: null,
  result:
    status === null ? null : { value: "5", status, flag: null, version: 1, updatedAt: SIGNED_AT },
});

const released = vi.fn();
const nothing = () => undefined;

const numbers = (sugar: string | null, urea: string | null = sugar) => (
  <ResultEntry
    sheet={
      {
        ...head,
        rows: [value("s", "Sugar", sugar), value("u", "Urea", urea)],
      } as unknown as EntrySheet
    }
    onSaved={nothing}
    onReleased={released}
    onAcknowledge={nothing}
    onAmend={nothing}
  />
);

const button = (name: string) => screen.queryByRole("button", { name });
const press = async (name: string) => {
  await userEvent.click(await screen.findByRole("button", { name }));
};
/** The answer to the question, and not the button that asked it. */
const confirm = async (name: string) => {
  await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name }));
};
const sent = () => apiData.mock.calls.map(([path]) => path);

beforeEach(() => {
  granted.current = EVERYTHING;
  server.report = null;
  server.items = [line("Sugar panel", "COMPLETED")];
  apiData.mockImplementation((path) =>
    Promise.resolve(
      path.endsWith("/release") ? reportAs("RELEASED", LATER) : reportAs("GENERATED"),
    ),
  );
});

afterEach(() => {
  cleanup();
  queryClient.clear();
  apiData.mockReset();
  released.mockReset();
  printed.length = 0;
});

describe("the top of a sheet that has been submitted", () => {
  it("offers release and print in place of save and submit", async () => {
    render(numbers("VERIFIED"));

    const release = await screen.findByRole("button", { name: "Release report" });
    const bar = screen.getByRole("navigation", { name: "Breadcrumb" }).parentElement;
    expect(bar?.contains(release)).toBe(true);
    expect(button("Print report")).not.toBeNull();
    expect(button("Save draft")).toBeNull();
    expect(button("Submit results")).toBeNull();
  });

  it("does so for a culture and for a written report", async () => {
    const result = { id: "x", status: "VERIFIED", updatedAt: SIGNED_AT, isolates: [] };
    const sheet = { ...head, result, organisms: [], antibiotics: [], templates: [], versions: [] };

    const shared = { onSaved: nothing, onReleased: released, onCancelAmend: nothing };
    const culture = render(
      <MicroEntry sheet={sheet as unknown as MicroSheet} amending={false} {...shared} />,
    );
    expect(await screen.findByRole("button", { name: "Release report" })).toBeDefined();
    culture.unmount();

    const written = render(
      <NarrativeEntry sheet={sheet as unknown as NarrativeSheet} amending={false} {...shared} />,
    );
    expect(await screen.findByRole("button", { name: "Release report" })).toBeDefined();

    // While it is being corrected, that comes first.
    written.rerender(
      <NarrativeEntry sheet={sheet as unknown as NarrativeSheet} amending {...shared} />,
    );
    expect(button("Release report")).toBeNull();
  });

  it("makes the report and releases it, once the question is answered", async () => {
    render(numbers("VERIFIED"));

    await press("Release report");
    expect(sent()).toEqual([]);

    await confirm("Release report");
    expect(await screen.findByRole("link", { name: "Open report" })).toBeDefined();
    expect(sent()).toEqual(["/api/v1/orders/o/report", "/api/v1/reports/r1/release"]);
    expect(released).toHaveBeenCalledOnce();
    expect(printed).toEqual([]);
    expect(button("Release report")).toBeNull();
    expect(screen.getByRole("link", { name: "Open report" }).getAttribute("href")).toBe(
      "/reports/r1",
    );
  });

  it("releases the report the case already has", async () => {
    server.report = reportAs("GENERATED");
    render(numbers("VERIFIED"));

    await press("Release report");
    await confirm("Release report");
    await waitFor(() => expect(sent()).toEqual(["/api/v1/reports/r1/release"]));
  });

  it("releases a report before printing it for the first time", async () => {
    render(numbers("VERIFIED"));

    await press("Print report");
    expect(printed).toEqual([]);
    await confirm("Release and print");

    await waitFor(() => expect(printed).toEqual(["/api/v1/reports/r1/versions/v1/pdf"]));
    expect(sent()).toContain("/api/v1/reports/r1/release");
  });

  it("prints a released one straight away", async () => {
    server.report = reportAs("RELEASED", LATER);
    render(numbers("RELEASED"));

    await press("Print report");
    expect(printed).toEqual(["/api/v1/reports/r1/versions/v1/pdf"]);
    expect(sent()).toEqual([]);
  });

  it("prints nothing when the release is refused, and says why", async () => {
    apiData.mockImplementation((path) =>
      path.endsWith("/release")
        ? Promise.reject(new ApiError(409, "Sugar is a critical value."))
        : Promise.resolve(reportAs("GENERATED")),
    );
    render(numbers("VERIFIED"));

    await press("Print report");
    await confirm("Release and print");
    expect((await screen.findByRole("alert")).textContent).toContain("Sugar is a critical value.");

    await confirm("Cancel");
    // Still there to be acted on, with the question gone.
    expect(screen.getByRole("alert").textContent).toContain("Sugar is a critical value.");
    expect(printed).toEqual([]);
    expect(released).not.toHaveBeenCalled();
  });

  it("names the tests that are not on it, and what was left empty", async () => {
    server.items = [line("Sugar panel", "COMPLETED"), line("Lipid Profile", "PENDING")];
    render(numbers("VERIFIED", null));

    await press("Release report");
    const question = screen.getByRole("dialog").textContent;
    expect(question).toContain("Not on this report: Lipid Profile.");
    expect(question).toContain("1 value left empty in Sugar panel.");
  });

  it("gives save and submit back as soon as something is typed", async () => {
    render(numbers("VERIFIED", null));
    await screen.findByRole("button", { name: "Release report" });

    const box = screen.getByRole("textbox");
    await userEvent.type(box, "7");
    expect(button("Submit results")).not.toBeNull();
    expect(button("Release report")).toBeNull();

    await userEvent.clear(box);
    expect(button("Submit results")).toBeNull();
    expect(await screen.findByRole("button", { name: "Release report" })).toBeDefined();
  });

  it("does not print a report from before these values", async () => {
    server.report = reportAs("RELEASED", EARLIER);
    render(numbers("VERIFIED"));

    expect(await screen.findByText("Not on the released report")).toBeDefined();
    expect(button("Amend report")).not.toBeNull();
    expect(button("Print report")).toBeNull();
    expect(button("Release report")).toBeNull();
  });

  it("offers nothing the person may not do", async () => {
    granted.current = ["result:enter", "result:submit", "report:read"];
    const { unmount } = render(numbers("VERIFIED"));
    expect(await screen.findByText("Not released")).toBeDefined();
    expect(button("Release report")).toBeNull();
    expect(button("Print report")).toBeNull();
    unmount();

    granted.current = ["result:enter", "result:submit"];
    render(numbers("VERIFIED"));
    expect(screen.queryByText("Not released")).toBeNull();
  });

  it("says when a correction has not gone out", async () => {
    server.report = reportAs("AMENDED");
    render(numbers("VERIFIED"));
    expect(await screen.findByText("Amended, not released")).toBeDefined();
    expect(button("Release report")).not.toBeNull();
  });

  it("waits for a value somebody else still has to sign", () => {
    render(numbers("VERIFIED", "SUBMITTED"));
    expect(screen.queryByText("Not released")).toBeNull();
    expect(button("Release report")).toBeNull();
  });
});

describe("what counts as signed", () => {
  it("is every stated value, with the newest one no released report carries", () => {
    const one = (status: "DRAFT" | "SUBMITTED" | "VERIFIED" | "RELEASED", updatedAt: string) => ({
      status,
      updatedAt,
    });
    expect(signedOff([])).toBeNull();
    expect(signedOff([one("VERIFIED", EARLIER), one("DRAFT", LATER)])).toBeNull();
    expect(signedOff([one("RELEASED", LATER)])).toEqual({ newest: null, empty: 0 });
    expect(
      signedOff([one("VERIFIED", LATER), one("VERIFIED", EARLIER), one("RELEASED", LATER)], 2),
    ).toEqual({ newest: LATER, empty: 2 });
  });
});
