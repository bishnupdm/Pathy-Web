// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/config/env", () => ({ env: { apiBaseUrl: "http://api.test" } }));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { phone: "98765 43210" } }) }));

interface Sent {
  method: string;
  path: string;
  body: Record<string, unknown> | null;
}
let sent: Sent[] = [];
let answers: Record<string, [number, unknown]> = {};

const BROKEN: [number, unknown] = [
  500,
  {
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected error occurred.",
      requestId: "req-12345",
    },
  },
];
const CRASHES = "/api/v1/account/crashes";
const TICKETS = "/api/v1/account/tickets";
const crashes = () => sent.filter((each) => each.path === CRASHES);

/** Everything starts afresh: what was told, and how often, is remembered by the page. */
async function fresh({ signedIn = true } = {}) {
  vi.resetModules();
  const api = await import("@/lib/api-client");
  api.setAccessToken(signedIn ? "token" : null);
  const { Faults } = await import("./faults");
  const { CrashScreen } = await import("./crash-screen");
  const { ToastProvider } = await import("@/components/ui/toast");
  const shell = () =>
    render(
      <ToastProvider>
        <Faults />
      </ToastProvider>,
    );
  return { ...api, CrashScreen, shell };
}

/** As a browser writes one thrown by our own code. */
function thrown(message = "Asha Rao has no age", name = "TypeError"): Error {
  const error = new Error(message);
  error.name = name;
  error.stack = `${name}: ${message}\n    at x (https://lab.test/_next/static/chunks/0d3a.js:2:31415)`;
  return error;
}

beforeEach(() => {
  sent = [];
  answers = {
    [CRASHES]: [201, { data: { reference: "crash-6789" } }],
    [TICKETS]: [201, { data: { number: 1007 } }],
  };
  window.history.pushState({}, "", "/report-register/0b9d3a52");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", (url: URL | string, init: RequestInit) => {
    const path = new URL(url).pathname;
    const body = typeof init.body === "string" ? (JSON.parse(init.body) as Sent["body"]) : null;
    sent.push({ method: init.method ?? "GET", path, body });
    const [status, answer] = answers[path] ?? [200, { data: null }];
    return Promise.resolve(new Response(JSON.stringify(answer), { status }));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const NOTICE = "Something broke on our side";
const refused = async (work: Promise<unknown>) => {
  await act(async () => {
    await work.catch(() => undefined);
  });
};

describe("the server failing", () => {
  it("is offered as a report, which carries what broke", async () => {
    const { apiData, shell } = await fresh();
    shell();
    answers["/api/v1/orders"] = BROKEN;
    await refused(apiData("/api/v1/orders", { method: "POST", body: {} }));

    await userEvent.click(await screen.findByRole("button", { name: "Report" }));
    // The notice has done its work, and the form knows what it is about.
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(screen.queryByLabelText(/What is the problem about/)).toBeNull();
    await userEvent.type(screen.getByLabelText(/What were you doing/), "Placing an order");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText("Ticket #1007 is raised. We will call you.")).toBeTruthy();
    expect(sent.at(-1)).toEqual({
      method: "POST",
      path: TICKETS,
      body: {
        subject: "Something broke: Report register",
        message: "Placing an order",
        phone: "98765 43210",
        reference: "req-12345",
      },
    });
  });

  it("says nothing of a refusal, or of something the server is known not to have", async () => {
    const { apiData, shell } = await fresh();
    shell();
    for (const status of [400, 403, 404, 409, 503]) {
      answers["/api/v1/orders"] = [status, BROKEN[1]];
      await refused(apiData("/api/v1/orders", { method: "POST", body: { status } }));
    }
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it("says one thing at a time, a failing read once and a failing save every time", async () => {
    const { apiData, shell } = await fresh();
    shell();
    answers["/api/v1/patients"] = answers["/api/v1/orders"] = BROKEN;
    const dismiss = () => userEvent.click(screen.getByRole("button", { name: "Dismiss" }));

    await refused(apiData("/api/v1/patients"));
    await refused(apiData("/api/v1/orders"));
    expect(screen.getAllByText(NOTICE)).toHaveLength(1);
    await dismiss();
    await refused(apiData("/api/v1/patients"));
    expect(screen.queryByText(NOTICE)).toBeNull();

    for (const body of [{ a: 1 }, { a: 1 }]) {
      await refused(apiData("/api/v1/orders", { method: "POST", body }));
      expect(screen.getAllByText(NOTICE)).toHaveLength(1);
      await dismiss();
    }
  });

  it("does not offer to report that reporting failed", async () => {
    const { apiData, shell } = await fresh();
    shell();
    answers[TICKETS] = BROKEN;
    await refused(apiData(TICKETS, { method: "POST", body: {} }));
    expect(screen.queryByText(NOTICE)).toBeNull();
  });
});

describe("an error no screen caught", () => {
  const raise = async (error: unknown) => {
    await act(async () => {
      window.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason: error }));
      window.dispatchEvent(new ErrorEvent("error", { error }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  };

  it("is recorded once, without its own words, and nobody is interrupted", async () => {
    const { shell } = await fresh();
    shell();
    await raise(thrown());
    expect(crashes().map((each) => each.body)).toEqual([
      { page: "/report-register/0b9d3a52", kind: "TypeError", place: "chunks/0d3a.js:2:31415" },
    ]);
    expect(JSON.stringify(sent)).not.toContain("Asha");
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it("is left alone when nothing of ours broke", async () => {
    const { shell } = await fresh();
    shell();
    const extension = new Error("x");
    extension.stack = "Error: x\n    at chrome-extension://abc/content.js:1:2";
    for (const other of [
      extension,
      thrown("No.", "ApiError"),
      thrown("Offline.", "UnreachableError"),
      thrown("Loading chunk 4 failed", "ChunkLoadError"),
      thrown("Minified React error #418; visit https://react.dev/errors/418"),
      "a string",
      null,
    ]) {
      await raise(other);
    }
    expect(crashes()).toEqual([]);
  });

  it("is told of five times at most, by one page", async () => {
    const { shell } = await fresh();
    shell();
    for (let time = 0; time < 8; time += 1) await raise(thrown());
    expect(crashes()).toHaveLength(5);
  });
});

describe("a screen that stopped working", () => {
  it("is recorded, can be tried again, and can be reported", async () => {
    const { CrashScreen } = await fresh();
    const retry = vi.fn();
    render(<CrashScreen error={thrown()} onRetry={retry} labId="ABCD23456" phone="9876543210" />);
    expect(screen.getByRole("heading", { name: "This screen stopped working" })).toBeTruthy();
    expect(await screen.findByText("ABCD23456 · crash-6789")).toBeTruthy();
    expect(document.body.textContent).not.toContain("Asha");

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();

    await userEvent.click(screen.getByRole("button", { name: "Report" }));
    await userEvent.type(screen.getByLabelText(/What were you doing/), "Opening a report");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText("Ticket #1007 is raised. We will call you.")).toBeTruthy();
    expect(sent.at(-1)?.body).toMatchObject({ reference: "crash-6789" });
    expect(screen.queryByRole("button", { name: "Report" })).toBeNull();
  });

  it("can still be reported when it could not be recorded", async () => {
    const { CrashScreen } = await fresh();
    answers[CRASHES] = BROKEN;
    render(<CrashScreen error={thrown()} onRetry={vi.fn()} phone="9876543210" />);
    await waitFor(() => expect(crashes()).toHaveLength(1));
    expect(screen.queryByText(/We have a record/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Report" }));
    await userEvent.type(screen.getByLabelText(/What were you doing/), "x");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByText(/Ticket #1007/);
    expect(sent.at(-1)?.body).not.toHaveProperty("reference");
  });

  it("offers no report to somebody who is not signed in", async () => {
    const { CrashScreen } = await fresh({ signedIn: false });
    render(<CrashScreen error={thrown()} onRetry={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Report" })).toBeNull();
    expect(sent).toEqual([]);
  });

  it("asks to load again, and blames nobody, when part of the page did not arrive", async () => {
    const { CrashScreen } = await fresh();
    render(<CrashScreen error={thrown("Loading failed", "ChunkLoadError")} onRetry={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Load again" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Report" })).toBeNull();
    expect(crashes()).toEqual([]);
  });
});
