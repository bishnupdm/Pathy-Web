// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import OfflinePage from "./page";

const { router } = vi.hoisted(() => ({ router: { replace: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const network = vi.fn<(path: string) => Promise<unknown>>();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", network);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const at = (to: string) =>
  window.history.replaceState(null, "", `/offline?to=${encodeURIComponent(to)}`);
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

it("stays until the page asked for answers, then opens it", async () => {
  at("/patients/abc?tab=1");
  network.mockRejectedValue(new TypeError("Failed to fetch"));
  render(<OfflinePage />);
  await pass(9_000);
  screen.getByText("This page needs the internet");
  expect(router.replace).not.toHaveBeenCalled();

  network.mockResolvedValue({});
  await pass(5_000);
  expect(router.replace).toHaveBeenCalledExactlyOnceWith("/patients/abc?tab=1");
});

it("never leads out of the application", async () => {
  at("//elsewhere.example/x");
  network.mockResolvedValue({});
  render(<OfflinePage />);
  await pass(0);
  expect(router.replace).toHaveBeenCalledExactlyOnceWith("/dashboard");
});
