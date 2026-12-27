// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import SettingsPage from "@/app/(app)/settings/page";
import AgreementsPage from "@/app/(app)/settings/agreements/page";
import PlanPage from "@/app/(app)/settings/plan/page";
import YourDataPage from "@/app/(app)/settings/your-data/page";
import { chooseOption } from "@/components/ui/select.testing";
import { answersChanged } from "@/lib/query-client";
import type { PlanView, PlatformInvoice } from "./types";

/**
 * The owner's three pages: what is sent, and in what order. What each stage
 * says and offers is `plan-steps.test.ts`.
 */

interface Call {
  method: string;
  path: string;
  body?: unknown;
}

const { ApiError } = vi.hoisted(() => ({
  ApiError: class extends Error {
    details: string[] = [];
  },
}));

/** What each request answers, by `METHOD path`. A function decides as it is asked. */
let answers: Record<string, unknown> = {};

/** What the server holds, which is what a page asking again is told. */
let held: unknown;
const becomes = (next: unknown) => () => {
  held = next;
  return next;
};
const calls: Call[] = [];

vi.mock("@/lib/api-client", () => {
  const answer = (path: string, options: { method?: string; body?: unknown } = {}) => {
    const method = options.method ?? "GET";
    calls.push({ method, path, ...(options.body === undefined ? {} : { body: options.body }) });
    const known = answers[`${method} ${path}`];
    const value = typeof known === "function" ? (known as () => unknown)() : known;
    if (value === undefined) throw new Error(`Nothing answers ${method} ${path}`);
    // As the real one does: whatever is on screen is asked again.
    if (method !== "GET") answersChanged();
    return value;
  };
  const later = <T,>(work: () => T) => new Promise<T>((resolve) => resolve(work()));
  return {
    ApiError,
    apiData: (path: string, options?: object) => later(() => answer(path, options)),
    apiRequest: (path: string, options?: object) =>
      later(() => ({ data: answer(path, options), meta: undefined })),
    apiBlob: () => Promise.reject(new Error("not used")),
  };
});

const session = { isOwner: true };
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: { userId: "u1", activeTenant: { tenantCode: "8RC9Z2J4K", isOwner: session.isOwner } },
    can: () => true,
  }),
}));

const saved = vi.fn();
vi.mock("@/lib/use-toast", () => ({ useToast: () => ({ success: saved }) }));
vi.mock("@/config/env", () => ({ env: { apiBaseUrl: "http://api.test" } }));

let search = "";
const router = { replace: vi.fn() };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(search),
}));

/** Where the browser is sent: a payment page, or a file. */
const assign = vi.fn();

const PLAN = "/api/v1/account/plan";
const DATA = "/api/v1/account/data";
const AGREEMENTS = "/api/v1/account/agreements";

const TRIAL: PlanView = {
  stage: "TRIAL",
  coveredUntil: "2027-01-10T06:00:00.000Z",
  restrictedFrom: "2027-01-10T06:00:00.000Z",
  cancelled: false,
  plan: null,
  next: null,
  reportsIncluded: true,
  usage: { branches: 1, casesThisMonth: 7 },
  details: null,
  onSale: true,
  payOnline: true,
  taxRate: "18.00",
  plans: [
    {
      id: "standard",
      name: "Standard",
      description: "For a busy laboratory.",
      monthlyPrice: "2499.00",
      yearlyPrice: "24990.00",
      maxBranches: 3,
      maxCasesPerMonth: 2000,
      reportsIncluded: true,
      offers: [
        { cycle: "MONTHLY", price: "2499.00", credit: "0.00", starts: "BUY" },
        { cycle: "YEARLY", price: "24990.00", credit: "0.00", starts: "BUY" },
      ],
    },
  ],
  invoices: [],
  seller: { name: "LabMan", email: "hello@labman.example", phone: "" },
  states: { "27": "Maharashtra", "29": "Karnataka" },
};

const DETAILS = {
  name: "Nirmal Diagnostics",
  address: "12 MG Road, Pune",
  stateCode: "27",
  gstin: null,
};

const CHARGE: PlatformInvoice = {
  id: "charge",
  status: "DUE",
  number: null,
  planName: "Standard",
  cycle: "MONTHLY",
  startsWhenPaid: true,
  price: "2499.00",
  credit: "0.00",
  taxRate: "18.00",
  cgst: "224.91",
  sgst: "224.91",
  igst: "0.00",
  total: "2948.82",
  dueAt: "2026-12-27T06:00:00.000Z",
  paidAt: null,
  periodStartsAt: null,
  periodEndsAt: null,
  paidHow: null,
};

const CHOSEN: PlanView = { ...TRIAL, details: DETAILS, invoices: [CHARGE] };

const PAID: PlanView = {
  ...CHOSEN,
  stage: "ACTIVE",
  plan: {
    id: "standard",
    name: "Standard",
    cycle: "MONTHLY",
    price: "2499.00",
    maxBranches: 3,
    maxCasesPerMonth: 2000,
  },
  invoices: [
    {
      ...CHARGE,
      status: "PAID",
      number: "LM/26-27/00004",
      paidAt: "2026-12-27T06:05:00.000Z",
      periodStartsAt: "2026-12-27T06:05:00.000Z",
      periodEndsAt: "2027-01-27T06:05:00.000Z",
      paidHow: "ONLINE",
    },
  ],
};

/** Everything but the reads. */
const writes = () => calls.filter(({ method }) => method !== "GET");
const press = (name: string | RegExp, within_: HTMLElement = document.body) =>
  fireEvent.click(within(within_).getByRole("button", { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** A server holding `start`, and what each save turns it into. */
function serves(path: string, start: unknown, saves: Record<string, unknown> = {}): void {
  held = start;
  answers = { [`GET ${path}`]: () => held, ...saves };
}

function fillDetails(): HTMLElement {
  const dialog = screen.getByRole("dialog", { name: "Who is the invoice for?" });
  type(/Name on the invoice/, DETAILS.name);
  type(/Address/, DETAILS.address);
  chooseOption(within(dialog).getByRole("combobox", { name: /State/ }), "Maharashtra");
  return dialog;
}

beforeEach(() => {
  vi.stubGlobal("location", { assign });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  assign.mockClear();
  saved.mockClear();
  router.replace.mockClear();
  calls.length = 0;
  answers = {};
  search = "";
  session.isOwner = true;
});

describe("somebody who is not the owner", () => {
  it.each([
    ["the plan", <PlanPage key="plan" />],
    ["the agreements", <AgreementsPage key="agreements" />],
    ["the data", <YourDataPage key="data" />],
  ])("is told so on the page for %s, and nothing is asked", (_, page) => {
    session.isOwner = false;
    render(page);
    expect(screen.getByText("Only the account owner can see this")).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it("is not offered them, whatever else they may do", () => {
    const offered = () =>
      ["Plan and payments", "Agreements", "Your data"].filter((name) => screen.queryByText(name));
    const { unmount } = render(<SettingsPage />);
    expect(offered()).toHaveLength(3);
    unmount();
    session.isOwner = false;
    render(<SettingsPage />);
    expect(offered()).toEqual([]);
  });
});

describe("the plan page's way to the data page", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ["development", 1],
    ["production", 0],
  ])("in %s is shown %i times", (mode, times) => {
    vi.stubEnv("NODE_ENV", mode);
    serves(PLAN, TRIAL);
    render(<PlanPage />);
    expect(screen.getByRole("link", { name: "Agreements" })).toBeTruthy();
    expect(screen.queryAllByRole("link", { name: "Your data" })).toHaveLength(times);
  });
});

describe("choosing a plan", () => {
  it("asks who the invoice is for, then shows the bill, then opens the payment page", async () => {
    serves(PLAN, TRIAL, {
      [`PUT ${PLAN}/details`]: becomes({ ...TRIAL, details: DETAILS }),
      [`POST ${PLAN}/choose`]: becomes(CHOSEN),
      [`POST ${PLAN}/pay`]: { url: "https://pay.example/link" },
    });
    render(<PlanPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Choose Standard" }));

    // Nothing is chosen until there is somebody to make the invoice out to.
    const dialog = fillDetails();
    expect(writes()).toEqual([]);
    press("Save and continue", dialog);

    // The figures are the server's, and nothing is paid by choosing.
    const pay = await screen.findByRole("button", { name: "Pay ₹2,948.82" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getAllByText("₹224.91")).toHaveLength(2);
    expect(writes()).toEqual([
      { method: "PUT", path: `${PLAN}/details`, body: { ...DETAILS, gstin: "" } },
      {
        method: "POST",
        path: `${PLAN}/choose`,
        body: { planId: "standard", cycle: "MONTHLY" },
      },
    ]);

    fireEvent.click(pay);
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://pay.example/link"));
  });

  it("says what was refused, and keeps the form", async () => {
    serves(PLAN, TRIAL, {
      [`PUT ${PLAN}/details`]: () => {
        throw new ApiError("This is not a GSTIN.");
      },
    });
    render(<PlanPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Choose Standard" }));
    fillDetails();
    press("Save and continue");
    expect(await screen.findByText("This is not a GSTIN.")).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Who is the invoice for?" })).toBeTruthy();
    expect(writes()).toHaveLength(1);
  });

  it("asks before what takes effect without paying", async () => {
    const small = {
      ...(TRIAL.plans[0] as PlanView["plans"][number]),
      id: "starter",
      name: "Starter",
      maxBranches: 1,
      offers: [
        { cycle: "MONTHLY" as const, price: "999.00", credit: "0.00", starts: "NEXT" as const },
      ],
    };
    const view = { ...PAID, usage: { branches: 2, casesThisMonth: 7 }, plans: [small] };
    serves(PLAN, view, {
      [`POST ${PLAN}/choose`]: becomes({ ...view, next: { name: "Starter", cycle: "MONTHLY" } }),
    });
    render(<PlanPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Change to Starter" }));

    const dialog = screen.getByRole("dialog", { name: "Change to Starter?" });
    expect(dialog.textContent).toContain("You have 2 branches now.");
    expect(writes()).toEqual([]);
    press("Change plan", dialog);
    expect(await screen.findByText("Starts on 10 Jan 2027")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(saved).toHaveBeenCalledWith("Your plan is saved");
  });

  it("cancels only when told twice", async () => {
    serves(PLAN, PAID, { [`POST ${PLAN}/cancel`]: becomes({ ...PAID, cancelled: true }) });
    render(<PlanPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Cancel plan" }));
    expect(writes()).toEqual([]);
    press("Cancel plan", screen.getByRole("alertdialog", { name: "Cancel Standard?" }));
    expect(await screen.findByText(/it will not renew/)).toBeTruthy();
  });
});

describe("back from the payment page", () => {
  it("asks the server once, and thanks them once it knows", async () => {
    search = "?paid=1";
    serves(PLAN, CHOSEN, { [`POST ${PLAN}/check`]: becomes(PAID) });
    render(<PlanPage />);
    expect(await screen.findByText("Payment received")).toBeTruthy();
    expect(await screen.findByText("Paid until 10 Jan 2027.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Pay / })).toBeNull();
    expect(writes()).toEqual([{ method: "POST", path: `${PLAN}/check` }]);
    // A reload does not thank them again.
    expect(router.replace).toHaveBeenCalledWith("/settings/plan");
  });

  it("never invites a second payment while the first is not heard of", async () => {
    search = "?paid=1";
    serves(PLAN, CHOSEN, { [`POST ${PLAN}/check`]: () => held });
    render(<PlanPage />);
    expect(await screen.findByText(/do not pay again/)).toBeTruthy();

    held = PAID;
    press("Check again");
    expect(await screen.findByText("Payment received")).toBeTruthy();
  });
});

describe("the agreements", () => {
  const row = (over: object) => ({
    summary: "",
    publishedAt: "2026-12-01T00:00:00.000Z",
    current: true,
    acceptedAt: null,
    acceptedBy: null,
    ...over,
  });
  const ROWS = [
    row({ id: "t2", kind: "TERMS", version: 2, summary: "Refunds are explained." }),
    row({
      id: "p1",
      kind: "PRIVACY",
      version: 1,
      acceptedAt: "2026-12-02T09:00:00.000Z",
      acceptedBy: "Joseph D'Souza",
    }),
    row({
      id: "t1",
      kind: "TERMS",
      version: 1,
      current: false,
      acceptedAt: "2026-12-02T09:00:00.000Z",
      acceptedBy: "Joseph D'Souza",
    }),
  ];

  it("asks for a tick, and records everything in force and nothing older", async () => {
    serves(AGREEMENTS, ROWS, {
      [`POST ${AGREEMENTS}/accept`]: becomes(
        ROWS.map((one) => ({
          ...one,
          acceptedAt: "2026-12-27T09:00:00.000Z",
          acceptedBy: "Joseph D'Souza",
        })),
      ),
    });
    render(<AgreementsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Accept for my laboratory" }));
    expect(screen.getByText("Tick the box to accept.")).toBeTruthy();
    expect(writes()).toEqual([]);

    fireEvent.click(screen.getByRole("checkbox"));
    press("Accept for my laboratory");
    await waitFor(() => expect(screen.queryByRole("checkbox")).toBeNull());
    expect(writes()).toEqual([
      { method: "POST", path: `${AGREEMENTS}/accept`, body: { documentIds: ["t2", "p1"] } },
    ]);
    // What they agreed to before stays readable, in that version.
    const earlier = screen.getByRole("table", { name: "Earlier versions you accepted" });
    expect(within(earlier).getByRole("link").getAttribute("href")).toBe("/legal/terms?version=1");
  });

  it("asks for nothing once everything is accepted", async () => {
    serves(AGREEMENTS, ROWS.slice(1, 2));
    render(<AgreementsPage />);
    expect(await screen.findByRole("link", { name: "Privacy policy" })).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});

describe("the laboratory's data", () => {
  const VIEW = { closure: null, months: [{ month: "2026-12", files: 4, bytes: "4200000" }] };

  it("wants the password, then lets the browser save the file", async () => {
    serves(DATA, VIEW, { [`POST ${DATA}/export`]: { ticket: "one-use-only" } });
    render(<YourDataPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Download all records" }));
    const dialog = screen.getByRole("dialog", { name: "Download all records" });
    press("Download", dialog);
    expect(screen.getByText("Enter your password.")).toBeTruthy();
    expect(writes()).toEqual([]);

    type("Your password", "a long password");
    press("Download", dialog);
    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith("http://api.test/api/v1/exports/one-use-only"),
    );
    expect(writes()).toEqual([
      {
        method: "POST",
        path: `${DATA}/export`,
        body: { password: "a long password", month: null },
      },
    ]);
    // It never appears on the page, or in what the page asked for.
    expect(document.body.textContent).not.toContain("a long password");
  });

  it("takes files a month at a time", async () => {
    serves(DATA, VIEW, { [`POST ${DATA}/export`]: { ticket: "files" } });
    render(<YourDataPage />);
    expect(await screen.findByText("4 files, 4.2 MB")).toBeTruthy();
    press("Download the files of December 2026");
    type("Your password", "a long password");
    press("Download", screen.getByRole("dialog"));
    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(writes()[0]?.body).toMatchObject({ month: "2026-12" });
  });

  it("closes only for somebody who types which laboratory", async () => {
    serves(DATA, VIEW, {
      [`POST ${DATA}/close`]: becomes({
        ...VIEW,
        closure: {
          askedBy: "Joseph D'Souza",
          askedAt: "2026-12-27T09:00:00.000Z",
          closesAt: "2027-01-26T09:00:00.000Z",
        },
      }),
      [`POST ${DATA}/stay`]: becomes(VIEW),
    });
    render(<YourDataPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Close this laboratory" }));
    type("Type the Lab ID, 8RC9Z2J4K", "ANOTHER11");
    type("Your password", "a long password");
    press("Close in 30 days");
    expect(screen.getByText("This is not your Lab ID.")).toBeTruthy();
    expect(writes()).toEqual([]);

    type("Type the Lab ID, 8RC9Z2J4K", "8rc9z2j4k");
    press("Close in 30 days");
    expect(await screen.findByText("This laboratory closes on 26 Jan 2027")).toBeTruthy();
    // It is asked for once, and taken back from the same page.
    expect(screen.queryByRole("button", { name: "Close this laboratory" })).toBeNull();
    press("Keep it open");
    expect(await screen.findByRole("button", { name: "Close this laboratory" })).toBeTruthy();
  });
});
