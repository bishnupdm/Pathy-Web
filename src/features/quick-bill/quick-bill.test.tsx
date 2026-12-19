// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import QuickBillPage from "@/app/(app)/quickbill/page";
import type { Patient } from "@/features/patients/types";

/**
 * The quick-bill sheet's patient stage.
 *
 * Three decisions are under test, and all three write to a record somebody
 * will be billed against: what a title says about sex, what the mobile
 * number turns out to mean, and when — if ever — the sheet registers
 * somebody on its own.
 */

/**
 * `vi.hoisted`, because the mock factory below names this class in its
 * return value and the factory runs while `@/lib/api-client` is first
 * imported — which, with the page imported at the top of this file, is
 * before an ordinary class declaration has left its temporal dead zone.
 *
 * It is the class the screen tests against, so `caught instanceof ApiError`
 * is true of a refusal — which is what carries a 409's message into the
 * duplicate decision rather than into the generic failure path.
 */
const { FakeApiError } = vi.hoisted(() => ({
  FakeApiError: class FakeApiError extends Error {
    constructor(
      readonly status: number,
      message: string,
    ) {
      super(message);
    }
    get details(): string[] {
      return [];
    }
  },
}));

interface Call {
  path: string;
  method: string;
  body?: Record<string, unknown>;
  query?: Record<string, unknown>;
}

const calls: Call[] = [];
/** What the search finds. The component filters these by phone tail itself. */
const found = { current: [] as Patient[] };
/** A refusal for the next create, consumed once — the 409 path. */
const refusal = { current: null as { status: number; message: string } | null };

const REGISTERED: Patient = {
  id: "p-new",
  patientCode: "P-00999",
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

function patient(overrides: Partial<Patient>): Patient {
  return { ...REGISTERED, ...overrides };
}

vi.mock("@/lib/api-client", () => ({
  apiRequest: (path: string, options?: { query?: Record<string, unknown> }) => {
    calls.push({ path, method: "GET", query: options?.query });
    return Promise.resolve({ data: found.current, meta: { total: found.current.length } });
  },
  apiData: (path: string, options?: { method?: string; body?: Record<string, unknown> }) => {
    calls.push({ path, method: options?.method ?? "GET", body: options?.body });
    // Stage ② reads the departments and doctors catalogues on mount. They
    // are not what these cases are about, but an object where they expect a
    // list would crash the page before stage ① rendered.
    if (path === "/api/v1/departments" || path === "/api/v1/doctors") return Promise.resolve([]);

    const refused = refusal.current;
    if (refused !== null) {
      refusal.current = null;
      return Promise.reject(new FakeApiError(refused.status, refused.message));
    }
    return Promise.resolve(REGISTERED);
  },
  ApiError: FakeApiError,
}));

/** Stage ② resolves the collection centre from the membership's grant. */
vi.mock("@/lib/branch-context", () => ({
  useBranch: () => ({
    branchId: "b-1",
    branches: [{ id: "b-1", name: "Main", code: "MAIN" }],
    selected: { id: "b-1", name: "Main", code: "MAIN" },
    canChoose: false,
    setBranchId: () => undefined,
  }),
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: { userId: "u1", email: "desk@example.test", activeTenant: { tenantCode: "LAB" } },
    loading: false,
    can: () => true,
  }),
}));

/** Stage ②'s `Create` reads this; nothing here presses it. */
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  calls.length = 0;
  found.current = [];
  refusal.current = null;
  vi.restoreAllMocks();
});

const titleBox = () => screen.getByRole("combobox", { name: "Title" });
const firstNameBox = () => screen.getByRole("textbox", { name: "First name" });
const phoneBox = () => screen.getByRole("textbox", { name: "Mobile number" });
const yearsBox = () => screen.getByRole("spinbutton", { name: "Years" });
const findButton = () => screen.getByRole("button", { name: "Find this patient" });
const sexChip = (name: string) => screen.getByRole("radio", { name });

/** The last `POST /api/v1/patients`, or null if the sheet made none. */
function lastCreate(): Call | null {
  const writes = calls.filter((call) => call.method === "POST");
  return writes[writes.length - 1] ?? null;
}

/** Fill in what a registration needs, leaving the number alone. */
function fillDetails() {
  fireEvent.change(titleBox(), { target: { value: "Mr." } });
  fireEvent.change(firstNameBox(), { target: { value: "Ramesh" } });
  fireEvent.change(yearsBox(), { target: { value: "35" } });
}

/** Focus leaves stage ① for something outside it. */
function leaveSection() {
  fireEvent.focusOut(yearsBox(), { relatedTarget: document.body });
}

describe("a title states the sex", () => {
  it("selects it, so the clerk does not answer the same question twice", () => {
    render(<QuickBillPage />);
    fireEvent.change(titleBox(), { target: { value: "Smt." } });
    expect((sexChip("Female") as HTMLInputElement).checked).toBe(true);
  });

  it("selects male for the male honorifics too", () => {
    render(<QuickBillPage />);
    fireEvent.change(titleBox(), { target: { value: "Md." } });
    expect((sexChip("Male") as HTMLInputElement).checked).toBe(true);
  });

  it("can still be overridden by hand", () => {
    render(<QuickBillPage />);
    fireEvent.change(titleBox(), { target: { value: "Mr." } });
    fireEvent.click(sexChip("Other"));
    expect((sexChip("Other") as HTMLInputElement).checked).toBe(true);
  });

  it("wins again when a new title is chosen, because the last gesture wins", () => {
    render(<QuickBillPage />);
    fireEvent.change(titleBox(), { target: { value: "Mr." } });
    fireEvent.click(sexChip("Other"));
    fireEvent.change(titleBox(), { target: { value: "Kumari" } });
    expect((sexChip("Female") as HTMLInputElement).checked).toBe(true);
  });

  it("leaves a sex alone when the title says nothing about one", () => {
    // "Dr." is held by anyone; it must not quietly reassign somebody.
    render(<QuickBillPage />);
    fireEvent.click(sexChip("Female"));
    fireEvent.change(titleBox(), { target: { value: "Dr." } });
    expect((sexChip("Female") as HTMLInputElement).checked).toBe(true);
  });
});

describe("looking the mobile number up", () => {
  it("will not search a half-typed number", () => {
    render(<QuickBillPage />);
    fireEvent.change(phoneBox(), { target: { value: "98765" } });
    expect((findButton() as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps only digits, so a pasted number still searches", () => {
    render(<QuickBillPage />);
    fireEvent.change(phoneBox(), { target: { value: "+91 98765 43210" } });
    // The prefix is the control's own chrome, so ten digits are what remain.
    expect((phoneBox() as HTMLInputElement).value).toBe("9876543210");
  });

  it("says nobody holds the number, and registers nothing yet", async () => {
    render(<QuickBillPage />);
    fireEvent.change(phoneBox(), { target: { value: "9876543210" } });
    fireEvent.click(findButton());

    expect(await screen.findByText(/Nobody is registered on this number/)).toBeTruthy();
    expect(lastCreate()).toBeNull();
  });

  it("adopts a single match instead of registering a second record", async () => {
    found.current = [patient({ id: "p-1", patientCode: "P-00001", firstName: "Sunita" })];
    render(<QuickBillPage />);
    fireEvent.change(phoneBox(), { target: { value: "9876543210" } });
    fireEvent.click(findButton());

    expect(await screen.findByText(/Already registered/)).toBeTruthy();
    expect((firstNameBox() as HTMLInputElement).value).toBe("Sunita");

    fillDetails();
    leaveSection();
    expect(lastCreate()).toBeNull();
  });

  it("ignores a patient whose number merely contains those digits", async () => {
    // The server matches the digits as a substring; the rule that actually
    // refuses a duplicate is the last ten, and the screen must agree with
    // that one or it will claim a number belongs to the wrong person.
    found.current = [patient({ id: "p-2", phone: "98765432109" })];
    render(<QuickBillPage />);
    fireEvent.change(phoneBox(), { target: { value: "9876543210" } });
    fireEvent.click(findButton());

    expect(await screen.findByText(/Nobody is registered on this number/)).toBeTruthy();
  });

  it("lists a family rather than guessing which of them is at the counter", async () => {
    found.current = [
      patient({ id: "p-1", patientCode: "P-00001", firstName: "Sunita", gender: "FEMALE" }),
      patient({ id: "p-2", patientCode: "P-00002", firstName: "Ramesh" }),
    ];
    render(<QuickBillPage />);
    fireEvent.change(phoneBox(), { target: { value: "9876543210" } });
    fireEvent.click(findButton());

    expect(await screen.findByText("2 patients are registered on this number.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Sunita/ }));
    expect((firstNameBox() as HTMLInputElement).value).toBe("Sunita");
  });

  it("forgets what it resolved once the number is edited", async () => {
    found.current = [patient({ id: "p-1", firstName: "Sunita" })];
    render(<QuickBillPage />);
    fireEvent.change(phoneBox(), { target: { value: "9876543210" } });
    fireEvent.click(findButton());
    await screen.findByText(/Already registered/);

    fireEvent.change(phoneBox(), { target: { value: "987654321" } });
    expect(screen.queryByText(/Already registered/)).toBeNull();
  });
});

describe("registering the patient the number did not find", () => {
  async function searchEmpty() {
    render(<QuickBillPage />);
    fireEvent.change(phoneBox(), { target: { value: "9876543210" } });
    fireEvent.click(findButton());
    await screen.findByText(/Nobody is registered on this number/);
  }

  it("waits for the details the API demands", async () => {
    await searchEmpty();
    // A number and nothing else is not a patient: `POST /patients` requires
    // a first name and a sex, so leaving the section now must write nothing.
    leaveSection();
    expect(lastCreate()).toBeNull();
  });

  it("registers on leaving the section, with the details that were filled in", async () => {
    await searchEmpty();
    fireEvent.change(screen.getByRole("textbox", { name: "Last name" }), {
      target: { value: "Kumar" },
    });
    fillDetails();
    leaveSection();

    expect(await screen.findByText(/Registered as/)).toBeTruthy();
    expect(lastCreate()?.body).toEqual({
      firstName: "Ramesh",
      lastName: "Kumar",
      gender: "MALE",
      phone: "9876543210",
      age: { value: 35, unit: "YEAR" },
    });
  });

  it("leaves every optional detail out of the request", async () => {
    await searchEmpty();
    fillDetails();
    leaveSection();
    await screen.findByText(/Registered as/);

    const body = lastCreate()?.body ?? {};
    expect("email" in body).toBe(false);
    expect("address" in body).toBe(false);
    expect("aadhaar" in body).toBe(false);
  });

  it("does not register when the window merely lost focus", async () => {
    await searchEmpty();
    fillDetails();

    // Nothing took focus and the document no longer has it: the clerk
    // alt-tabbed, which is not finishing the patient.
    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    fireEvent.focusOut(yearsBox(), { relatedTarget: null });

    expect(lastCreate()).toBeNull();
  });

  it("does not register twice when focus leaves twice", async () => {
    await searchEmpty();
    fillDetails();
    leaveSection();
    await screen.findByText(/Registered as/);
    leaveSection();

    expect(calls.filter((call) => call.method === "POST")).toHaveLength(1);
  });

  it("stays silent about moving between its own fields", async () => {
    await searchEmpty();
    fillDetails();
    fireEvent.focusOut(firstNameBox(), { relatedTarget: yearsBox() });
    expect(lastCreate()).toBeNull();
  });

  it("asks before registering a second person on one number", async () => {
    found.current = [patient({ id: "p-1", patientCode: "P-00001", firstName: "Sunita" })];
    render(<QuickBillPage />);
    fireEvent.change(phoneBox(), { target: { value: "9876543210" } });
    fireEvent.click(findButton());
    await screen.findByText(/Already registered/);
  });

  it("records 'none of these' as the duplicate judgement the server asks for", async () => {
    found.current = [
      patient({ id: "p-1", patientCode: "P-00001", firstName: "Sunita", gender: "FEMALE" }),
      patient({ id: "p-2", patientCode: "P-00002", firstName: "Anil" }),
    ];
    render(<QuickBillPage />);
    fireEvent.change(phoneBox(), { target: { value: "9876543210" } });
    fireEvent.click(findButton());
    await screen.findByText("2 patients are registered on this number.");

    fireEvent.click(screen.getByRole("button", { name: /None of these/ }));
    fillDetails();
    leaveSection();
    await screen.findByText(/Registered as/);

    // The phone already belongs to somebody, so without this the server
    // refuses — and forcing it without somebody looking would be the bug.
    expect(lastCreate()?.body?.allowDuplicate).toBe(true);
  });

  it("turns a duplicate refusal into a decision rather than an error", async () => {
    await searchEmpty();
    refusal.current = { status: 409, message: "This looks like someone already registered here." };
    fillDetails();
    leaveSection();

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Possible duplicate")).toBeTruthy();
    expect(lastCreate()?.body?.allowDuplicate).toBeUndefined();

    fireEvent.click(screen.getByRole("button", { name: /register anyway/ }));
    expect(await screen.findByText(/Registered as/)).toBeTruthy();
    expect(lastCreate()?.body?.allowDuplicate).toBe(true);
  });

  it("reports a failure without pretending anyone was registered", async () => {
    await searchEmpty();
    refusal.current = { status: 500, message: "Something went wrong." };
    fillDetails();
    leaveSection();

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText(/Registered as/)).toBeNull();
  });
});

describe("leaving the section before ever searching", () => {
  /**
   * A clerk filling the sheet top to bottom never presses Enter in the
   * phone box or taps its icon — both are gestures of their own, and
   * nothing says the number has to be looked up before the rest of the
   * sheet is filled in. `registerIfReady` used to do nothing for exactly
   * this case: the number stayed `"idle"` forever, nobody was ever
   * registered, and `Create` had no patient id and no reason to give.
   */
  it("searches the number on the clerk's behalf, and registers once that search says nobody holds it", async () => {
    render(<QuickBillPage />);
    fireEvent.change(phoneBox(), { target: { value: "9876543210" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Last name" }), {
      target: { value: "Kumar" },
    });
    fillDetails();
    leaveSection();

    expect(await screen.findByText(/Registered as/)).toBeTruthy();
    expect(lastCreate()?.body).toEqual({
      firstName: "Ramesh",
      lastName: "Kumar",
      gender: "MALE",
      phone: "9876543210",
      age: { value: 35, unit: "YEAR" },
    });
  });

  it("does not register blindly when the unsearched number already belongs to someone", async () => {
    found.current = [patient({ id: "p-1", firstName: "Sunita" })];
    render(<QuickBillPage />);
    fireEvent.change(phoneBox(), { target: { value: "9876543210" } });
    fillDetails();
    leaveSection();

    expect(await screen.findByText(/Already registered/)).toBeTruthy();
    expect(lastCreate()).toBeNull();
  });

  it("does nothing yet for a number with no details to register", () => {
    render(<QuickBillPage />);
    fireEvent.change(phoneBox(), { target: { value: "9876543210" } });
    leaveSection();

    expect(lastCreate()).toBeNull();
  });
});
