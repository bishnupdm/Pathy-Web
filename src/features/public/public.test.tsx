// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { blocksOf } from "@/components/ui/legal-text";
import { LegalPage } from "./legal-page";
import { Prices } from "./prices";

const apiRequest = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", () => ({ apiRequest, ApiError: class extends Error {} }));

let search = "";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search) }));

const STANDARD = {
  id: "standard",
  name: "Standard",
  description: "",
  monthlyPrice: "2499.00",
  yearlyPrice: "24990.00",
  maxBranches: 3,
  maxCasesPerMonth: 2000,
  reportsIncluded: true,
};
const PRICES = {
  plans: [STANDARD],
  taxRate: "18.00",
  trialDays: 14,
  signupOpen: true,
  contact: { email: "hello@labman.example", phone: "+91 98200 44444" },
};
const TERMS = {
  id: "t2",
  kind: "TERMS",
  version: 2,
  summary: "",
  publishedAt: "2026-12-01T00:00:00.000Z",
};

/** What each address answers. */
let answers: Record<string, unknown>;

beforeEach(() => {
  answers = { "/api/v1/legal": [TERMS], "/api/v1/plans": PRICES };
  apiRequest.mockImplementation((path: string) => Promise.resolve({ data: answers[path] }));
});
afterEach(() => {
  cleanup();
  apiRequest.mockReset();
  search = "";
});

describe("the price page", () => {
  it("says what it costs, both ways, and how to begin", async () => {
    render(<Prices />);
    expect(await screen.findByText("₹2,499")).toBeTruthy();
    expect(screen.getByText("Prices are before 18% GST.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Start a free trial" }).getAttribute("href")).toBe(
      "/signup",
    );
    fireEvent.click(screen.getByRole("radio", { name: "Yearly" }));
    expect(screen.getByText("₹24,990")).toBeTruthy();
    // Only what has been published is linked to.
    expect(await screen.findByRole("link", { name: "Terms of service" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Privacy policy" })).toBeNull();
  });

  it("shows a plan sold one way only that way, and does not invent the other", async () => {
    answers["/api/v1/plans"] = {
      ...PRICES,
      plans: [STANDARD, { ...STANDARD, id: "hospital", name: "Hospital", monthlyPrice: null }],
    };
    render(<Prices />);
    expect(await screen.findByText("₹2,499")).toBeTruthy();
    expect(screen.getByText("₹24,990")).toBeTruthy();
    expect(screen.getByText("a year")).toBeTruthy();
  });

  it("offers no way in that is shut, and no price that is not set", async () => {
    answers["/api/v1/plans"] = { ...PRICES, plans: [], signupOpen: false };
    render(<Prices />);
    expect(await screen.findByText("Our prices are not published yet.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /trial|Open your/ })).toBeNull();
    expect(screen.getByRole("link", { name: "hello@labman.example" })).toBeTruthy();
  });
});

describe("an agreement", () => {
  it("shows the version asked for, under its own title", async () => {
    search = "version=1";
    answers["/api/v1/legal/terms"] = {
      ...TERMS,
      version: 1,
      body: "# Terms for laboratories\n\n## Paying\n\n- In advance",
    };
    render(<LegalPage path="terms" />);
    const title = await screen.findByRole("heading", { level: 1 });
    expect(title.textContent).toBe("Terms for laboratories");
    expect(screen.getByText("Version 1, 01 Dec 2026")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Paying" })).toBeTruthy();
    expect(apiRequest).toHaveBeenCalledWith(
      "/api/v1/legal/terms",
      expect.objectContaining({ query: { version: "1" } }),
    );
  });

  it("draws words and never markup", async () => {
    answers["/api/v1/legal/privacy"] = { ...TERMS, kind: "PRIVACY", body: "<b>Bold</b> claim" };
    const { container } = render(<LegalPage path="privacy" />);
    expect(await screen.findByText("<b>Bold</b> claim")).toBeTruthy();
    expect(container.querySelector("article b")).toBeNull();
    // One with no title of its own takes the name everybody knows it by.
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Privacy policy");
  });

  it("joins the cut lines of a pasted paragraph, and of an item", () => {
    expect(blocksOf("One line\ncut in two\n\n- an item\n  cut too\n- another")).toEqual([
      { is: "text", text: "One line cut in two" },
      { is: "list", items: ["an item cut too", "another"] },
    ]);
  });

  /** What an operator previews before publishing must be what a laboratory reads. */
  it("is drawn by the same code on the operators' site", () => {
    const [here, there] = ["src/components/ui", "../labman-admin/src/components"].map((folder) =>
      readFileSync(resolve(folder, "legal-text.tsx"), "utf8").replace(/^.*\n/, ""),
    );
    expect(here).toBe(there);
  });
});
