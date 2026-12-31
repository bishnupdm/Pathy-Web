// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import QuickBillPage from "@/app/(app)/quickbill/page";
import { chooseOption } from "@/components/ui/select.testing";
import type { Patient } from "@/features/patients/types";

/**
 * The whole counter journey: who it is, what they are having, what they
 * paid, and that pressing Create twice is still one bill.
 *
 * `vi.hoisted` because the mock factory names the class before an ordinary
 * declaration would exist.
 */
const { FakeApiError } = vi.hoisted(() => ({
  FakeApiError: class FakeApiError extends Error {
    constructor(
      readonly status: number,
      message: string,
    ) {
      super(message);
    }
  },
}));

interface Call {
  path: string;
  method: string;
  body?: Record<string, unknown>;
}

const calls: Call[] = [];
const url = { search: "" };
const found = { current: [] as Patient[] };
const denied = new Set<string>();
const branch = { selected: true };
/** Path → what the next write to it throws, consumed once. */
const failures = new Map<string, Error>();
const push = vi.fn();

const RAMESH: Patient = {
  id: "p-1",
  patientCode: "P10001",
  firstName: "Ramesh",
  lastName: "Kumar",
  dateOfBirth: "1991-12-19",
  dobIsEstimated: true,
  gender: "MALE",
  phone: "9876543210",
  email: null,
  address: null,
  bloodGroup: null,
  version: 1,
  createdAt: "2026-12-19T06:00:00.000Z",
};

const TESTS = [
  { id: "t-ada", name: "ADA", code: "ADA", price: "100.00", sampleTypeId: "st" },
  { id: "t-echo", name: "2D Echo", code: "ECHO", price: "1800.00", sampleTypeId: "st" },
  { id: "t-odd", name: "Unset Test", code: "ODD", price: "50.00", sampleTypeId: null },
].map((test) => ({
  ...test,
  departmentId: null,
  requiresSpecimen: true,
  containerId: null,
  resultType: "QUANTITATIVE",
  turnaroundTime: null,
}));
const PACKAGES = [{ id: "k-hemo", name: "Hemogram", code: "HEMO", price: "400.00" }];

vi.mock("@/lib/api-client", () => ({
  apiRequest: (path: string, options?: { query?: { search?: string } }) => {
    calls.push({ path, method: "GET" });
    const failure = failures.get(path);
    if (failure && path === "/api/v1/patients") {
      failures.delete(path);
      return Promise.reject(failure);
    }
    const asked = (options?.query?.search ?? "").toLowerCase();
    const matching = <T extends { name: string }>(rows: T[]) =>
      rows.filter((row) => row.name.toLowerCase().includes(asked));
    const data =
      path === "/api/v1/tests"
        ? matching(TESTS)
        : path === "/api/v1/packages"
          ? matching(PACKAGES)
          : path === "/api/v1/patients"
            ? found.current
            : [];
    return Promise.resolve({ data, meta: { total: data.length } });
  },
  apiData: (path: string, options?: { method?: string; body?: Record<string, unknown> }) => {
    const method = options?.method ?? "GET";
    calls.push({ path, method, body: options?.body });
    if (method === "POST" || path.startsWith("/api/v1/patients/")) {
      const failure = failures.get(path);
      if (failure) {
        failures.delete(path);
        return Promise.reject(failure);
      }
      if (path.startsWith("/api/v1/patients")) return Promise.resolve(RAMESH);
      return Promise.resolve({ id: options?.body?.id });
    }
    if (path.startsWith("/api/v1/packages/")) return Promise.resolve({ ...PACKAGES[0], tests: [] });
    return Promise.resolve([]);
  },
  ApiError: FakeApiError,
}));

const BRANCHES = [
  { id: "b-north", name: "North", code: "NORTH" },
  { id: "b-main", name: "Main", code: "MAIN" },
];
vi.mock("@/lib/branch-context", () => ({
  useBranch: () => ({ branches: BRANCHES, selected: branch.selected ? BRANCHES[0] : null }),
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (code: string) => !denied.has(code) }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams(url.search),
}));

afterEach(() => {
  cleanup();
  calls.length = 0;
  found.current = [];
  denied.clear();
  failures.clear();
  branch.selected = true;
  url.search = "";
  push.mockClear();
});

const phoneBox = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Mobile number" });
const box = (name: string) => screen.getByRole<HTMLInputElement>("textbox", { name });
const testBox = () => screen.getByRole("combobox", { name: "Search tests and packages" });
const createButton = () => screen.getByRole("button", { name: "Create bill" });
const posts = (path?: string) =>
  calls.filter((call) => call.method === "POST" && (path === undefined || call.path === path));
const type = (element: HTMLElement, value: string) =>
  fireEvent.change(element, { target: { value } });

function fillDetails() {
  type(box("First name"), "Ramesh");
  type(screen.getByRole("spinbutton", { name: "Years" }), "35");
  fireEvent.click(screen.getByRole("radio", { name: "Male" }));
}

async function add(name: RegExp) {
  fireEvent.focus(testBox());
  fireEvent.click(await screen.findByRole("option", { name }));
}

async function openOnRamesh() {
  url.search = "patient=p-1";
  render(<QuickBillPage />);
  await screen.findByRole("button", { name: "Change" });
}

describe("who the bill is for", () => {
  it("starts in the mobile box and searches by itself at ten digits", async () => {
    found.current = [RAMESH];
    render(<QuickBillPage />);
    expect(document.activeElement).toBe(phoneBox());

    type(phoneBox(), "987654321");
    expect(calls.some((call) => call.path === "/api/v1/patients")).toBe(false);

    type(phoneBox(), "+91 98765 43210");
    expect(await screen.findByText("Ramesh Kumar")).toBeTruthy();
    // A card, not a form whose edits would be dropped.
    expect(screen.queryByRole("textbox", { name: "First name" })).toBeNull();
  });

  it("goes back to an empty number on Change", async () => {
    await openOnRamesh();
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    expect(phoneBox().value).toBe("");
  });

  it("ignores a patient whose number merely contains those digits", async () => {
    found.current = [{ ...RAMESH, phone: "98765432109" }];
    render(<QuickBillPage />);
    type(phoneBox(), "9876543210");
    expect(await screen.findByText(/New patient/)).toBeTruthy();
  });

  it("lists a family rather than guessing which of them is here", async () => {
    found.current = [RAMESH, { ...RAMESH, id: "p-2", firstName: "Sunita" }];
    render(<QuickBillPage />);
    type(phoneBox(), "9876543210");
    const sunita = await screen.findByRole("button", { name: /Sunita/ });
    // Nobody to fill boxes in for until one of them is chosen.
    expect(screen.queryByRole("textbox", { name: "First name" })).toBeNull();

    fireEvent.keyDown(phoneBox(), { key: "ArrowDown" });
    fireEvent.keyDown(document.activeElement ?? phoneBox(), { key: "ArrowDown" });
    expect(document.activeElement).toBe(sunita);
    fireEvent.click(sunita);
    expect(screen.getByText("Sunita Kumar")).toBeTruthy();
  });

  it("opens an empty form for somebody new in the family", async () => {
    found.current = [RAMESH, { ...RAMESH, id: "p-2", firstName: "Sunita" }];
    render(<QuickBillPage />);
    type(phoneBox(), "9876543210");
    fireEvent.click(await screen.findByRole("button", { name: "Add a new patient" }));
    expect(box("First name").value).toBe("");
    expect(phoneBox().value).toBe("9876543210");
  });

  it("registers another person on a number that is already used", async () => {
    await openOnRamesh();
    fireEvent.click(screen.getByRole("button", { name: "New patient, same number" }));
    expect(phoneBox().value).toBe("9876543210");
    fillDetails();
    await add(/ADA/);
    fireEvent.click(createButton());
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(posts("/api/v1/patients")[0]?.body).toMatchObject({ allowDuplicate: true });
  });

  it("offers the search again when it fails, and creates nothing meanwhile", async () => {
    failures.set("/api/v1/patients", new Error("offline"));
    render(<QuickBillPage />);
    type(phoneBox(), "9876543210");
    await screen.findByText("Could not look this number up.");
    fireEvent.click(createButton());
    expect(posts()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/New patient/)).toBeTruthy();
  });

  it("fills the sex in from a title, which is not required", () => {
    render(<QuickBillPage />);
    chooseOption(screen.getByRole("combobox", { name: "Title" }), "Smt.");
    expect(screen.getByRole<HTMLInputElement>("radio", { name: "Female" }).checked).toBe(true);
  });
});

describe("a new patient", () => {
  it("can be billed with no mobile number, and keeps the email and address", async () => {
    render(<QuickBillPage />);
    fillDetails();
    fireEvent.click(screen.getByRole("button", { name: "Email" }));
    type(box("Email"), "ramesh@example.test");
    fireEvent.click(screen.getByRole("button", { name: "Address" }));
    type(box("Address"), "12 Main Road");
    await add(/ADA/);

    // Nothing is stored before Create, so late corrections are kept too.
    expect(posts()).toEqual([]);
    fireEvent.click(createButton());
    await waitFor(() => expect(push).toHaveBeenCalled());

    const body = posts("/api/v1/patients")[0]?.body;
    expect(body).toMatchObject({
      firstName: "Ramesh",
      gender: "MALE",
      age: { value: 35, unit: "YEAR" },
      email: "ramesh@example.test",
      address: "12 Main Road",
    });
    expect(body).not.toHaveProperty("phone");
    expect(posts("/api/v1/visits")[0]?.body).toMatchObject({ patientId: "p-1" });
  });

  it("turns a duplicate refusal into a decision", async () => {
    render(<QuickBillPage />);
    fillDetails();
    await add(/ADA/);
    failures.set("/api/v1/patients", new FakeApiError(409, "Looks like P10001."));
    fireEvent.click(createButton());

    expect(await screen.findByText("Looks like P10001.")).toBeTruthy();
    expect(posts("/api/v1/visits")).toEqual([]);

    fireEvent.click(await screen.findByRole("button", { name: /Different person/ }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(posts("/api/v1/patients")[1]?.body).toMatchObject({ allowDuplicate: true });
  });
});

describe("what is missing", () => {
  it("marks each box and moves to the first one", async () => {
    render(<QuickBillPage />);
    expect(screen.queryByText("Enter the first name.")).toBeNull();
    fireEvent.click(createButton());

    for (const message of [
      "Enter the first name.",
      "Enter the age.",
      "Choose the sex.",
      "Add at least one test or package.",
    ]) {
      expect(await screen.findByText(message)).toBeTruthy();
    }
    expect(document.activeElement).toBe(box("First name"));
    expect(posts()).toEqual([]);

    type(box("First name"), "Ramesh");
    expect(screen.queryByText("Enter the first name.")).toBeNull();
  });

  it("names a test that has no sample type before anything is saved", async () => {
    await openOnRamesh();
    await add(/Unset Test/);
    expect(await screen.findByText(/No sample type is set for Unset Test/)).toBeTruthy();
    fireEvent.click(createButton());
    expect(posts()).toEqual([]);
  });
});

describe("choosing tests", () => {
  it("finds tests and packages in one box, and sends each as what it is", async () => {
    await openOnRamesh();
    await add(/ADA/);
    await add(/Hemogram.*Package/);
    const list = screen.getByRole("list", { name: "On this bill" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);

    fireEvent.click(createButton());
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(posts("/api/v1/orders")[0]?.body).toMatchObject({
      items: [{ testId: "t-ada" }, { packageId: "k-hemo" }],
    });
  });

  it("says when nothing matches", async () => {
    await openOnRamesh();
    fireEvent.focus(testBox());
    type(testBox(), "zzz");
    expect(await screen.findByText("No test or package matches that.")).toBeTruthy();
  });

  it("does not add the previous answer when Enter beats the search", async () => {
    await openOnRamesh();
    fireEvent.focus(testBox());
    await screen.findByRole("option", { name: /ADA/ });

    type(testBox(), "echo");
    fireEvent.keyDown(testBox(), { key: "Enter" });
    expect(screen.queryByRole("list", { name: "On this bill" })).toBeNull();

    await waitFor(() => expect(screen.queryByRole("option", { name: /ADA/ })).toBeNull());
    fireEvent.keyDown(testBox(), { key: "Enter" });
    expect(
      within(screen.getByRole("list", { name: "On this bill" })).getByText(/2D Echo/),
    ).toBeTruthy();
  });
});

describe("creating the bill", () => {
  it("has the total, Create and what went wrong beside the title", async () => {
    await openOnRamesh();
    const title = screen.getByRole("heading", { level: 1, name: "Quick Bill" });
    const top = title.closest<HTMLElement>(".sticky");
    if (top === null) throw new Error("expected the page header to be pinned");

    fireEvent.click(within(top).getByRole("button", { name: "Create bill" }));
    expect(within(top).getByRole("alert").textContent).toBe("Fill in the boxes marked in red.");

    await add(/ADA/);
    // The total, and the balance while nothing has been received.
    expect(within(top).getAllByText("₹100.00")).toHaveLength(2);
  });

  it("uses Self, the current branch and Routine unless told otherwise", async () => {
    await openOnRamesh();
    await add(/ADA/);
    fireEvent.click(createButton());
    await waitFor(() => expect(push).toHaveBeenCalled());

    expect(posts("/api/v1/visits")[0]?.body).toMatchObject({ branchId: "b-north" });
    expect(posts("/api/v1/visits")[0]?.body).not.toHaveProperty("doctorId");
    expect(posts("/api/v1/orders")[0]?.body).toMatchObject({ priority: "ROUTINE" });
    // Nothing was handed over, so nothing is recorded as paid.
    expect(posts("/api/v1/payments")).toEqual([]);
  });

  it("falls back to the main branch when all branches are in view", async () => {
    branch.selected = false;
    await openOnRamesh();
    await add(/ADA/);
    fireEvent.click(createButton());
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(posts("/api/v1/visits")[0]?.body).toMatchObject({ branchId: "b-main" });
  });

  it("sends urgent work as urgent, with its discount and full payment", async () => {
    await openOnRamesh();
    await add(/ADA/);
    fireEvent.click(screen.getByRole("radio", { name: "Urgent" }));
    fireEvent.click(screen.getByRole("button", { name: "Full payment" }));
    type(box("Discount"), "20");
    expect(box("Amount received").value).toBe("80.00");

    fireEvent.click(createButton());
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(posts("/api/v1/orders")[0]?.body).toMatchObject({ priority: "URGENT" });
    expect(posts("/api/v1/invoices")[0]?.body).toMatchObject({ additionalDiscount: "20.00" });
    expect(posts("/api/v1/payments")[0]?.body).toMatchObject({ amount: "80.00", method: "CASH" });
    expect(push).toHaveBeenCalledWith(`/billing/${String(posts("/api/v1/invoices")[0]?.body?.id)}`);
  });

  it("is one bill however often it is pressed", async () => {
    await openOnRamesh();
    await add(/ADA/);
    const button = createButton();
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(posts("/api/v1/visits")).toHaveLength(1);
  });

  it("finishes the same bill after the payment fails, and locks what is saved", async () => {
    await openOnRamesh();
    await add(/ADA/);
    fireEvent.click(screen.getByRole("button", { name: "Full payment" }));
    failures.set("/api/v1/payments", new Error("connection lost"));
    fireEvent.click(createButton());

    expect(await screen.findByText(/The bill is saved, but the payment is not/)).toBeTruthy();
    expect(testBox().closest("fieldset")?.disabled).toBe(true);
    expect(push).not.toHaveBeenCalled();

    fireEvent.click(createButton());
    await waitFor(() => expect(push).toHaveBeenCalled());
    for (const path of ["visits", "orders", "invoices"]) {
      expect(posts(`/api/v1/${path}`)).toHaveLength(1);
    }
    const [first, second] = posts("/api/v1/payments");
    expect(second?.body).toEqual(first?.body);
  });

  it("re-sends an unanswered order under the same id", async () => {
    await openOnRamesh();
    await add(/ADA/);
    failures.set("/api/v1/orders", new Error("timeout"));
    fireEvent.click(createButton());
    await screen.findByText(/may already be saved/);
    fireEvent.click(createButton());
    await waitFor(() => expect(push).toHaveBeenCalled());
    const [first, second] = posts("/api/v1/orders");
    expect(first?.body?.id).toBeTruthy();
    expect(second?.body?.id).toBe(first?.body?.id);
  });

  it("leaves the tests editable when the server refused the order", async () => {
    await openOnRamesh();
    await add(/ADA/);
    failures.set("/api/v1/orders", new FakeApiError(400, "ADA is already on this order."));
    fireEvent.click(createButton());
    expect(await screen.findByText("ADA is already on this order.")).toBeTruthy();
    expect(testBox().closest("fieldset")?.disabled).toBe(false);
  });
});

describe("permissions", () => {
  it("has no payment boxes for somebody who cannot take money", async () => {
    denied.add("payment:create");
    await openOnRamesh();
    expect(screen.queryByRole("textbox", { name: "Amount received" })).toBeNull();
  });

  it("offers nothing to somebody who cannot create a bill", () => {
    denied.add("billing:create");
    render(<QuickBillPage />);
    expect(screen.getByText("No access to quick bill")).toBeTruthy();
  });

  it("says so when the patient asked for cannot be opened", async () => {
    url.search = "patient=p-gone";
    failures.set("/api/v1/patients/p-gone", new FakeApiError(404, "Record not found."));
    render(<QuickBillPage />);
    expect(await screen.findByText("Record not found.")).toBeTruthy();
  });
});
