// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import PatientsPage from "@/app/(app)/patients/page";
import { formatPhone } from "@/lib/format";
import { registerFromSearch } from "./register-from-search";
import { ageSex } from "./types";

/**
 * The patient list: a failure that must not read as "nobody is registered",
 * and figures that must be absent, never zero, for somebody who may not read
 * them.
 */

const { api, url, granted } = vi.hoisted(() => ({
  api: { rows: [] as unknown[], fails: false, lists: [] as Record<string, unknown>[] },
  url: { search: "" },
  granted: { without: [] as string[] },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/patients",
  useSearchParams: () => new URLSearchParams(url.search),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (code: string) => !granted.without.includes(code) }),
}));
vi.mock("@/lib/use-toast", () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/lib/api-client", () => {
  class ApiError extends Error {}
  return {
    ApiError,
    apiData: () => Promise.resolve({}),
    apiRequest: (_path: string, options: { query: Record<string, unknown> }) => {
      api.lists.push(options.query);
      return api.fails
        ? Promise.reject(new ApiError("The server is unavailable."))
        : Promise.resolve({
            data: api.rows,
            meta: { page: 1, pageSize: 25, total: api.rows.length },
          });
    },
  };
});

const asha = {
  id: "p-1",
  patientCode: "P10001",
  firstName: "Asha",
  lastName: "Rao",
  gender: "FEMALE",
  dateOfBirth: "1960-04-11",
  dobIsEstimated: false,
  phone: "9000000000",
  email: null,
  address: null,
  bloodGroup: null,
  version: 1,
  createdAt: "2026-12-01T04:00:00.000Z",
  lastVisitAt: null,
  dueAmount: "600.00",
};

describe("the patient list", () => {
  beforeEach(() => {
    api.rows = [asha];
    api.fails = false;
    api.lists = [];
    url.search = "";
    granted.without = [];
  });
  afterEach(cleanup);

  it("offers a retry, and never a first registration, when it cannot be loaded", async () => {
    api.fails = true;
    render(<PatientsPage />);

    expect(await screen.findByText("The server is unavailable.")).toBeTruthy();
    expect(screen.queryByText(/No patients registered/)).toBeNull();

    api.fails = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("P10001")).toBeTruthy();
  });

  it("states the last visit, what is owed and the way to a new bill", async () => {
    render(<PatientsPage />);
    await screen.findByText("P10001");

    expect(screen.getByText("Never")).toBeTruthy();
    expect(screen.getByText("₹600.00")).toBeTruthy();
    expect(screen.getByRole("link", { name: "New bill" }).getAttribute("href")).toBe(
      "/quickbill?patient=p-1",
    );
  });

  it("drops what this person may not read, and never asks the server for it", async () => {
    granted.without = ["visit:read", "billing:read", "billing:create"];
    url.search = "sort=LAST_VISIT&balance=OUTSTANDING";
    render(<PatientsPage />);
    await screen.findByText("P10001");

    expect(api.lists[0]?.sort).toBeUndefined();
    expect(api.lists[0]?.balance).toBeUndefined();
    expect(screen.queryByText("Last visit")).toBeNull();
    expect(screen.queryByText("Due")).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Balance" })).toBeNull();
    expect(screen.queryByRole("link", { name: "New bill" })).toBeNull();
  });

  it("carries a search that found nobody into the registration form", async () => {
    api.rows = [];
    url.search = "search=ravi kumar";
    render(<PatientsPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Register a new patient" }));
    expect(screen.getByLabelText(/First name/)).toHaveProperty("value", "Ravi");
    expect(screen.getByLabelText(/Last name/)).toHaveProperty("value", "Kumar");
  });
});

describe("what a search says about a new patient", () => {
  it("tells a number, an address and a name apart", () => {
    expect(registerFromSearch("98765 43210", "")).toEqual({ phone: "98765 43210" });
    expect(registerFromSearch("a@example.test", "")).toEqual({ email: "a@example.test" });
    expect(registerFromSearch("McDonald", "1990-01-15")).toEqual({
      firstName: "McDonald",
      dateOfBirth: "1990-01-15",
    });
    expect(registerFromSearch("P-2026-000006", "")).toEqual({});
    expect(registerFromSearch("p10001", "")).toEqual({});
  });
});

describe("age, sex and phone in a list", () => {
  const now = new Date(2026, 11, 26, 12);
  const born = (dateOfBirth: string | null) => ageSex({ dateOfBirth, gender: "MALE" }, now);

  it("counts a baby's age in days or months", () => {
    expect(born("2026-12-10")).toBe("16 d / M");
    expect(born("2026-07-20")).toBe("5 m / M");
    expect(born("1960-04-11")).toBe("66 y / M");
    expect(born(null)).toBe("— / M");
  });

  it("splits a mobile number and leaves anything else alone", () => {
    expect(formatPhone("9876543210")).toBe("98765 43210");
    expect(formatPhone("+91-98765-43210")).toBe("+91 98765 43210");
    expect(formatPhone("022 2345 678")).toBe("022 2345 678");
  });
});
