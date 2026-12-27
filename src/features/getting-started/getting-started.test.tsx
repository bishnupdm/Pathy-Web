// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { isVisible, NAV_GROUPS } from "@/components/shell/nav-items";
import { queryClient } from "@/lib/query-client";
import { GettingStarted } from "./getting-started";
import { PARTS, percentDone } from "./steps";
import type { Progress } from "./steps";

let progress: Progress;
let refused: string[] = [];
let asked: string[] = [];

vi.mock("@/lib/api-client", () => ({
  ApiError: class extends Error {},
  apiRequest: (path: string) => {
    asked.push(path);
    return Promise.resolve({ data: progress });
  },
}));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ can: (code: string) => !refused.includes(code) }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(() => {
  cleanup();
  refused = [];
  asked = [];
  queryClient.clear();
});

const STEPS = PARTS.flatMap((part) => part.steps);
const all = (done: boolean): Progress => Object.fromEntries(STEPS.map((step) => [step.key, done]));
const step = (name: RegExp) => screen.findByRole("button", { name });

describe("the Getting started guide", () => {
  it("says how far along it is, and opens the next step", async () => {
    progress = { ...all(false), details: true, logo: true, tests: true };
    render(<GettingStarted />);

    expect(await screen.findByText("30%")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("30");
    // The first one left, though a later one is done.
    expect(screen.getByRole("heading", { name: "Next: add who signs your reports" })).toBeTruthy();
    expect((await step(/who signs your reports.*Next/)).getAttribute("aria-expanded")).toBe("true");
    expect((await step(/lab's details.*Done/)).getAttribute("aria-expanded")).toBe("false");
  });

  it("opens one step at a time, with a way to its screen", async () => {
    progress = all(false);
    render(<GettingStarted />);

    fireEvent.click(await step(/Add your team/));
    expect((await step(/lab's details/)).getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByRole("link", { name: "Open Members" }).getAttribute("href")).toBe(
      "/settings/members",
    );

    fireEvent.click(await step(/Add your team/));
    expect(screen.queryByRole("link", { name: "Open Members" })).toBeNull();
  });

  it("says when everything is done", async () => {
    progress = all(true);
    render(<GettingStarted />);
    expect(await screen.findByText("100%")).toBeTruthy();
    expect(screen.getByText(/up and running/)).toBeTruthy();
  });

  it("counts only the steps that apply", async () => {
    progress = { ...all(true), report: undefined };
    render(<GettingStarted />);
    expect(await screen.findByText("100%")).toBeTruthy();
    expect(screen.queryByText("Release the report")).toBeNull();
  });

  it("offers no screen the person may not use", async () => {
    refused = ["user:manage"];
    progress = { ...all(true), team: false };
    render(<GettingStarted />);
    expect((await screen.findAllByText(/Ask the account owner/)).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "Open Members" })).toBeNull();
  });

  it("asks nothing for somebody who does not set the laboratory up", () => {
    refused = ["tenant:manage"];
    render(<GettingStarted />);
    expect(screen.getByText("No access to this guide")).toBeTruthy();
    expect(asked).toEqual([]);
  });

  it("never rounds up to 100 with a step left", () => {
    expect(percentDone(9, 10)).toBe(90);
    expect(percentDone(299, 300)).toBe(99);
    expect(percentDone(0, 0)).toBe(0);
  });

  it("is in the menu for whoever may change the laboratory's settings", () => {
    const item = NAV_GROUPS.flatMap((group) => group.items).find(
      ({ href }) => href === "/getting-started",
    );
    expect(NAV_GROUPS[0]?.items).toEqual([item]);
    expect(item && isVisible(item, (code) => code === "tenant:manage")).toBe(true);
    expect(item && isVisible(item, (code) => code === "dashboard:read")).toBe(false);
  });
});
