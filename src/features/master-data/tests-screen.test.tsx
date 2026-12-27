// @vitest-environment jsdom

import { Suspense, act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import TestDetailPage from "@/app/(app)/master-data/tests/[testId]/page";
import { chooseOption } from "@/components/ui/select.testing";
import { queryClient } from "@/lib/query-client";
import { bodyOf, formOf, formatReportTime, problemsOf } from "./test-record";
import type { TestRecord } from "./test-record";
import { TestsScreen } from "./tests-screen";

const cbc: TestRecord = {
  id: "t1",
  name: "Complete Blood Count",
  code: "CBC",
  description: null,
  status: "ACTIVE",
  departmentId: "d1",
  price: "300.00",
  requiresSpecimen: true,
  sampleTypeId: "s1",
  containerId: "c1",
  resultType: "QUANTITATIVE",
  method: "Impedance",
  turnaroundTime: 240,
};
const esr: TestRecord = { ...cbc, id: "t2", name: "ESR", code: "ESR", price: "0.00" };
const bare: TestRecord = { ...cbc, id: "t3", name: "Bare", code: "BARE", sampleTypeId: null };

const sent: { path: string; method?: string; body?: unknown }[] = [];
let asked: { path: string; query?: Record<string, unknown> }[] = [];
let refused: string[] = [];
const push = vi.fn();

const lists: Record<string, unknown> = {
  "/api/v1/tests": [cbc, esr, bare],
  "/api/v1/departments": [{ id: "d1", name: "Haematology", code: "HAEM", status: "ACTIVE" }],
  "/api/v1/sample-types": [
    { id: "s1", name: "Whole blood", code: "WB", status: "INACTIVE" },
    { id: "s2", name: "Serum", code: "SER", status: "ACTIVE" },
    { id: "s3", name: "Plasma", code: "PLA", status: "INACTIVE" },
  ],
  "/api/v1/containers": [{ id: "c1", name: "EDTA tube", code: "EDTA", status: "ACTIVE" }],
  "/api/v1/tests/t1": { ...cbc, parameters: [] },
};

vi.mock("@/lib/api-client", () => ({
  ApiError: class extends Error {},
  apiRequest: (path: string, options?: { query?: Record<string, unknown> }) => {
    asked.push({ path, query: options?.query });
    return Promise.resolve({ data: lists[path], meta: { page: 1, pageSize: 25, total: 3 } });
  },
  apiData: (path: string, options: { method?: string; body?: unknown }) => {
    sent.push({ path, ...options });
    return Promise.resolve({ ...cbc, id: "t9", ...(options.body as object) });
  },
}));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (code: string) => !refused.includes(code) }),
}));
vi.mock("@/lib/use-toast", () => ({ useToast: () => ({ success: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

// jsdom lays nothing out, and a dialog looks for what is visible.
Object.defineProperty(HTMLElement.prototype, "offsetParent", {
  configurable: true,
  get() {
    return this.parentNode as HTMLElement | null;
  },
});

const at = (address: string) => window.history.replaceState(null, "", address);
const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });

beforeEach(() => at("/master-data/tests"));
afterEach(() => {
  cleanup();
  sent.length = 0;
  asked = [];
  refused = [];
  push.mockReset();
  queryClient.clear();
});

describe("the list of tests", () => {
  it("shows four columns, and says what is missing on the row", async () => {
    render(<TestsScreen />);
    const row = (await screen.findByRole("link", { name: "Complete Blood Count" })).closest("tr")!;
    // The specimen type is retired, and still what this test is drawn as.
    await within(row).findByText("Whole blood, EDTA tube");
    expect(row.textContent).toContain("CBC · Haematology");
    expect(row.textContent).toContain("₹300.00");
    expect(row.textContent).toContain("4 hours");
    expect(within(row).getByRole("link").getAttribute("href")).toBe("/master-data/tests/t1");
    expect(screen.getAllByRole("columnheader")).toHaveLength(4);

    expect(screen.getByRole("link", { name: "ESR" }).closest("tr")?.textContent).toContain(
      "No price",
    );
    expect(screen.getByRole("link", { name: "Bare" }).closest("tr")?.textContent).toContain(
      "Choose a specimen",
    );
  });

  it("asks the server for what needs attention, and keeps that on the address", async () => {
    render(<TestsScreen />);
    await screen.findByRole("link", { name: "ESR" });
    chooseOption(screen.getByRole("combobox", { name: "Show" }), "Needs attention");
    await waitFor(() => {
      expect(asked.filter((call) => call.path === "/api/v1/tests").at(-1)?.query).toMatchObject({
        status: "ACTIVE",
        attention: "true",
      });
    });
    expect(window.location.search).toBe("?show=ATTENTION");
  });

  it("narrows by several things at once, and clears them all together", async () => {
    render(<TestsScreen />);
    await screen.findByRole("link", { name: "ESR" });
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();

    chooseOption(screen.getByRole("combobox", { name: "Department" }), "Haematology");
    chooseOption(screen.getByRole("combobox", { name: "Specimen" }), "Serum");
    chooseOption(screen.getByRole("combobox", { name: "Result type" }), "Culture");
    const last = () => asked.filter((call) => call.path === "/api/v1/tests").at(-1)?.query;
    await waitFor(() =>
      expect(last()).toMatchObject({
        status: "ACTIVE",
        departmentId: "d1",
        sampleTypeId: "s2",
        resultType: "MICROBIOLOGY",
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(window.location.search).toBe("");
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
  });

  it("opens where a link says", async () => {
    at("/master-data/tests?show=INACTIVE&department=d1&page=2");
    render(<TestsScreen />);
    await screen.findByRole("link", { name: "ESR" });
    expect(asked.find((call) => call.path === "/api/v1/tests")?.query).toMatchObject({
      status: "INACTIVE",
      departmentId: "d1",
      page: 2,
    });
  });

  it("offers nothing to change to somebody who may only read", async () => {
    refused = ["masterdata:manage"];
    render(<TestsScreen />);
    await screen.findByRole("link", { name: "ESR" });
    expect(screen.queryByRole("button", { name: "New test" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Bulk import" })).toBeNull();
  });

  it("adds a test, says what is missing first, and goes on to its parameters", async () => {
    render(<TestsScreen />);
    fireEvent.click(await screen.findByRole("button", { name: "New test" }));
    expect(screen.queryByRole("alert")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Give the test a name.")).toBeTruthy();
    expect(screen.getByText(/Choose what is collected/)).toBeTruthy();
    expect(sent).toEqual([]);

    type(/^Name/, "Glucose");
    type(/^Code/, "GLU");
    type(/^Price/, "120");
    chooseOption(screen.getByRole("combobox", { name: /Specimen type/ }), "Serum (SER)");
    type(/Report ready in/, "2");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/master-data/tests/t9?tab=parameters"));
    expect(sent[0]).toMatchObject({
      path: "/api/v1/tests",
      method: "POST",
      body: { name: "Glucose", price: "120", sampleTypeId: "s2", turnaroundTime: 120 },
    });
  });
});

describe("a test's own page", () => {
  const open = async () => {
    at("/master-data/tests/t1");
    await act(async () => {
      render(
        <Suspense>
          <TestDetailPage params={Promise.resolve({ testId: "t1" })} />
        </Suspense>,
      );
    });
    await screen.findByRole("heading", { level: 1, name: "Complete Blood Count" });
  };

  it("opens on its details, and saves a changed price", async () => {
    await open();
    expect(screen.getByRole("tab", { name: "Details" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("Numbers and values")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    type(/^Price/, "1,200");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText(/figures only/)).toBeTruthy();
    expect(sent).toEqual([]);

    type(/^Price/, "350");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy());
    expect(sent[0]).toMatchObject({ method: "PATCH", body: { price: "350", containerId: "c1" } });
    // Whether it is in use is the Retire button's, never the form's.
    expect(sent[0]?.body).not.toHaveProperty("status");
  });

  it("offers a retired specimen type only to the test that names it", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("combobox", { name: /Specimen type/ }));
    expect(screen.getByRole("option", { name: "Whole blood (WB), retired" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Serum (SER)" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /Plasma/ })).toBeNull();
  });

  it("asks before it retires", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Retire" }));
    expect(sent).toEqual([]);
    const dialog = screen.getByRole("alertdialog", { name: "Retire Complete Blood Count?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Retire" }));
    await waitFor(() =>
      expect(sent[0]).toMatchObject({
        path: "/api/v1/tests/t1/status",
        method: "PUT",
        body: { status: "INACTIVE" },
      }),
    );
  });

  it("keeps its tab on the address", async () => {
    await open();
    fireEvent.click(screen.getByRole("tab", { name: /Parameters/ }));
    expect(screen.getByText("This test has no parameters yet.")).toBeTruthy();
    expect(window.location.search).toBe("?tab=parameters");
  });
});

describe("the form", () => {
  it("sends back exactly what it opened with", () => {
    for (const test of [cbc, bare, { ...cbc, turnaroundTime: 1590, requiresSpecimen: false }]) {
      const collected = test.requiresSpecimen;
      expect(bodyOf(formOf(test))).toEqual({
        name: test.name,
        code: test.code,
        departmentId: test.departmentId,
        price: test.price,
        requiresSpecimen: collected,
        sampleTypeId: collected ? test.sampleTypeId : null,
        containerId: collected ? test.containerId : null,
        resultType: test.resultType,
        method: test.method,
        turnaroundTime: test.turnaroundTime,
        description: test.description,
      });
    }
  });

  it("clears an emptied box, and stores no price as nought", () => {
    const form = { ...formOf(cbc), price: "", method: " ", reportTime: "", departmentId: "" };
    expect(problemsOf(form)).toEqual({});
    expect(bodyOf(form)).toMatchObject({
      price: "0",
      method: null,
      turnaroundTime: null,
      departmentId: null,
    });
  });

  it("refuses a time that is not a whole number", () => {
    for (const reportTime of ["0", "1.5", "-2", "soon"]) {
      expect(problemsOf({ ...formOf(cbc), reportTime })).toHaveProperty("reportTime");
    }
  });

  it("says a time the way a person would", () => {
    expect(formatReportTime(1)).toBe("1 minute");
    expect(formatReportTime(90)).toBe("1 hour 30 minutes");
    expect(formatReportTime(1440)).toBe("1 day");
    expect(formatReportTime(1590)).toBe("1 day 2 hours 30 minutes");
    expect(formOf({ ...cbc, turnaroundTime: 90 })).toMatchObject({
      reportTime: "90",
      reportUnit: "MINUTES",
    });
  });
});
