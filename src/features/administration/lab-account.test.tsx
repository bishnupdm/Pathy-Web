// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import LabAccountPage from "@/app/(app)/settings/account/page";

/**
 * The Lab account screen's correctness properties.
 *
 * The two that shape it: **a permission gates the read, not just the
 * render** — a caller without `tenant:read` issues no request at all — and
 * **the Lab ID is the card's first fact**, in a monospace face with one
 * gesture to copy it, because it is the string a support conversation starts
 * from (`labman-server/src/tenant/lab-id-format.ts`).
 */

const requests: { path: string; method?: string; body?: unknown }[] = [];

const server = { down: false };
vi.mock("@/lib/use-toast", () => ({ useToast: () => ({ success: vi.fn() }) }));

const BRANDING = {
  name: "Sunrise Diagnostics",
  tagline: "Since 1998",
  logoFileId: null,
  secondaryLogoFileId: null,
  registrationNumber: "MH-PATH-4417",
  phone: "+91 22 2222 2222",
  email: "care@sunrise.test",
  address: "41 Hill Road, Bandra West, Mumbai 400050",
  website: "sunrise.test",
  primaryColor: null,
  secondaryColor: null,
  textColor: null,
  accentColor: null,
  fontFamily: "HELVETICA",
  version: 3,
};

vi.mock("@/lib/api-client", () => ({
  apiData: (path: string, options: { method?: string; body?: unknown } = {}) => {
    requests.push({ path, method: options.method, body: options.body });
    if (path !== "/api/v1/branding") throw new Error(`unexpected request: ${path}`);
    if (server.down) return Promise.reject(new Error("down"));
    // A write answers with the saved row, which is what the card adopts.
    return Promise.resolve(
      options.method === "PUT" ? { ...BRANDING, ...(options.body as object) } : BRANDING,
    );
  },
  ApiError: class extends Error {},
}));

const SESSION = {
  userId: "11111111-1111-4111-8111-111111111111",
  email: "r.nair@lab.test",
  activeTenant: {
    tenantId: "22222222-2222-4222-8222-222222222222",
    tenantCode: "SUNLABS01",
    membershipId: "33333333-3333-4333-8333-333333333333",
    authorizedBranchIds: ["b1"],
    branches: [{ id: "b1", name: "Main Laboratory", code: "ML" }],
    roles: [{ id: "r1", name: "Account owner" }],
    permissions: [],
  },
};

const held = { codes: ["tenant:read"] as string[] };
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: SESSION,
    loading: false,
    signOut: vi.fn(),
    can: (code: string) => held.codes.includes(code),
  }),
}));

afterEach(() => {
  cleanup();
  requests.length = 0;
  server.down = false;
  held.codes = ["tenant:read"];
});

describe("LabAccountPage", () => {
  it("states the Lab ID first, as the identifier the server records", async () => {
    render(<LabAccountPage />);

    expect(await screen.findByText("Lab ID")).toBeTruthy();
    expect(screen.getByText("SUNLABS01")).toBeTruthy();
    // The tenant UUID identifies the same laboratory and cannot be read down
    // a telephone, so it is deliberately nowhere on the screen.
    expect(screen.queryByText(SESSION.activeTenant.tenantId)).toBeNull();

    await waitFor(() => {
      expect(screen.getByText("Sunrise Diagnostics")).toBeTruthy();
    });
  });

  it("copies the Lab ID from one icon, with no labelled button beside it", async () => {
    const written: string[] = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: (text: string) => (written.push(text), Promise.resolve()) },
    });

    render(<LabAccountPage />);

    // An icon, so its accessible name is the whole label (docs/DESIGN.md §45).
    const copy = await screen.findByRole("button", { name: "Copy Lab ID" });
    expect(screen.queryByRole("button", { name: "Copy" })).toBeNull();

    copy.click();
    await waitFor(() => {
      expect(written).toEqual(["SUNLABS01"]);
    });
    expect(screen.getByRole("button", { name: "Lab ID copied" })).toBeTruthy();
  });

  it("shows the laboratory's branding on the same card", async () => {
    render(<LabAccountPage />);

    await waitFor(() => {
      expect(screen.getByText("MH-PATH-4417")).toBeTruthy();
    });
    expect(screen.getByText("care@sunrise.test")).toBeTruthy();
    expect(screen.getByText("sunrise.test")).toBeTruthy();
    expect(requests.map((request) => request.path)).toEqual(["/api/v1/branding"]);
  });

  it("issues no read, and draws no card, for a caller without tenant:read", () => {
    held.codes = [];
    render(<LabAccountPage />);

    expect(requests).toEqual([]);
    expect(screen.queryByText("Laboratory details")).toBeNull();
    expect(screen.getByText("No access to these details")).toBeTruthy();
    expect(screen.queryByText("Lab ID")).toBeNull();
  });

  // ------------------------------------------------------------- editing

  it("offers no form over details that failed to load, and tries again", async () => {
    held.codes = ["tenant:read", "tenant:manage"];
    server.down = true;
    render(<LabAccountPage />);

    // `PUT /branding` takes all six values: a form opened here would start
    // blank and save six blanks over the real ones.
    const again = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();

    server.down = false;
    again.click();
    expect(await screen.findByText("Sunrise Diagnostics")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
  });

  it("offers no Edit to a caller who may not write, and says why", async () => {
    render(<LabAccountPage />);

    await waitFor(() => {
      expect(screen.getByText("MH-PATH-4417")).toBeTruthy();
    });
    // Absent, never disabled — `PUT /branding` needs `tenant:manage`.
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.getByText(/changed by an administrator/)).toBeTruthy();
  });

  it("edits every value except the Lab ID, which stays a fact", async () => {
    held.codes = ["tenant:read", "tenant:manage"];
    render(<LabAccountPage />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
    });
    screen.getByRole("button", { name: "Edit" }).click();

    await waitFor(() => {
      expect(screen.getByLabelText("Registered name")).toBeTruthy();
    });
    for (const field of ["Registration number", "Phone", "Email", "Website", "Address"]) {
      expect(screen.getByLabelText(field)).toBeTruthy();
    }

    // The Lab ID is minted, no endpoint renames a laboratory, and their old
    // log lines carry the id they were made with — so it is never a field.
    expect(screen.queryByLabelText("Lab ID")).toBeNull();
    expect(screen.getByText("SUNLABS01")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy Lab ID" })).toBeTruthy();
  });

  it("saves the whole card in one PUT, and never sends the Lab ID", async () => {
    held.codes = ["tenant:read", "tenant:manage"];
    render(<LabAccountPage />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
    });
    screen.getByRole("button", { name: "Edit" }).click();

    const phone = await screen.findByLabelText("Phone");
    fireEvent.change(phone, { target: { value: "+91 22 3333 3333" } });
    // Cleared in the browser means cleared in the column, so it goes as
    // `null` rather than as an empty string a report would print.
    fireEvent.change(screen.getByLabelText("Website"), { target: { value: "" } });

    screen.getByRole("button", { name: "Save" }).click();

    await waitFor(() => {
      expect(requests.some((request) => request.method === "PUT")).toBe(true);
    });

    const write = requests.find((request) => request.method === "PUT");
    expect(write?.path).toBe("/api/v1/branding");
    expect(write?.body).toEqual({
      name: "Sunrise Diagnostics",
      registrationNumber: "MH-PATH-4417",
      phone: "+91 22 3333 3333",
      email: "care@sunrise.test",
      website: null,
      address: "41 Hill Road, Bandra West, Mumbai 400050",
    });

    // Back to facts, showing what the server answered with.
    await waitFor(() => {
      expect(screen.getByText("+91 22 3333 3333")).toBeTruthy();
    });
    expect(screen.queryByLabelText("Phone")).toBeNull();
  });

  it("abandons an edit on Cancel without asking the server anything", async () => {
    held.codes = ["tenant:read", "tenant:manage"];
    render(<LabAccountPage />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
    });
    screen.getByRole("button", { name: "Edit" }).click();

    fireEvent.change(await screen.findByLabelText("Phone"), { target: { value: "0000" } });
    screen.getByRole("button", { name: "Cancel" }).click();

    await waitFor(() => {
      expect(screen.getByText("+91 22 2222 2222")).toBeTruthy();
    });
    expect(requests.every((request) => request.method === undefined)).toBe(true);
  });

  it("says who to ask rather than offering a form", async () => {
    render(<LabAccountPage />);

    await waitFor(() => {
      expect(screen.getByText(/changed by an administrator/)).toBeTruthy();
    });
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});
