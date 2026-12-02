// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";

import { useUrlFilter } from "./use-url-filter";

/**
 * The filter that lives in the URL — Phase UI-15 acceptance 1.
 *
 * Four properties:
 *
 * 1. The URL decides the initial value, so a reload and a shared link both
 *    land on the same queue.
 * 2. Choosing a value puts it on the URL without navigating, and takes the
 *    page number off — a row's page does not survive a changed filter.
 * 3. A filter may stand another one down, which is how choosing a report
 *    status leaves the generation view.
 * 4. **A URL change wins.** This is the one that was broken before: the old
 *    screens read the query string once, at mount, so a link to the screen
 *    you were already on did nothing — and every queue pill is such a link.
 */

const route = { pathname: "/reports", params: new URLSearchParams() };

vi.mock("next/navigation", () => ({
  usePathname: () => route.pathname,
  useSearchParams: () => route.params,
}));

/**
 * Emulate Next's own integration: a `replaceState` reaches
 * `useSearchParams`, which is what the documented behaviour is
 * ("Native History API"). The mocked hook is not reactive, so the test
 * re-renders to observe it — the browser does that itself.
 */
function urlFollowsHistory() {
  return vi
    .spyOn(window.history, "replaceState")
    .mockImplementation((_data: unknown, _unused: string, url?: string | URL | null) => {
      route.params = new URLSearchParams(String(url ?? "").split("?")[1] ?? "");
    });
}

type Mode = "reports" | "awaiting-generation";
const modeFrom = (raw: string | null): Mode =>
  raw === "awaiting-generation" ? "awaiting-generation" : "reports";

afterEach(() => {
  cleanup();
  route.pathname = "/reports";
  route.params = new URLSearchParams();
  vi.restoreAllMocks();
});

describe("useUrlFilter", () => {
  it("takes its first value from the URL", () => {
    route.params = new URLSearchParams("view=awaiting-generation");
    const { result } = renderHook(() => useUrlFilter<Mode>("view", modeFrom));
    expect(result.current[0]).toBe("awaiting-generation");
  });

  it("falls back through the parser for anything else", () => {
    route.params = new URLSearchParams("view=not-a-view");
    const { result } = renderHook(() => useUrlFilter<Mode>("view", modeFrom));
    expect(result.current[0]).toBe("reports");
  });

  it("writes the choice to the URL, keeping other parameters and dropping the page", () => {
    const replaceState = vi.spyOn(window.history, "replaceState");
    route.params = new URLSearchParams("search=ram&page=4");

    const { result } = renderHook(() => useUrlFilter<Mode>("view", modeFrom));
    act(() => {
      result.current[1]("awaiting-generation");
    });

    const written = String(replaceState.mock.calls.at(-1)?.[2]);
    expect(written).toContain("/reports?");
    expect(written).toContain("view=awaiting-generation");
    expect(written).toContain("search=ram");
    expect(written).not.toContain("page=");
    // Answered immediately, rather than waiting for the URL to come back.
    expect(result.current[0]).toBe("awaiting-generation");
  });

  it("writes the screen's own default by leaving the key off", () => {
    const replaceState = vi.spyOn(window.history, "replaceState");
    route.params = new URLSearchParams("view=awaiting-generation");

    const { result } = renderHook(() => useUrlFilter<Mode>("view", modeFrom));
    act(() => {
      result.current[1]("reports");
    });

    // `/reports`, not `/reports?view=reports`: absence is what the parser
    // already reads as the default.
    expect(String(replaceState.mock.calls.at(-1)?.[2])).not.toContain("view=");
  });

  it("stands down the filters it supersedes", () => {
    const replaceState = vi.spyOn(window.history, "replaceState");
    route.params = new URLSearchParams("view=awaiting-generation");

    const { result } = renderHook(() =>
      useUrlFilter<"ALL" | "RELEASED">("status", () => "ALL", { clears: ["view"] }),
    );
    act(() => {
      result.current[1]("RELEASED");
    });

    const written = String(replaceState.mock.calls.at(-1)?.[2]);
    expect(written).toContain("status=RELEASED");
    expect(written).not.toContain("view=");
  });

  it("lets a changed URL win over the value in hand", () => {
    urlFollowsHistory();
    const { result, rerender } = renderHook(() => useUrlFilter<Mode>("view", modeFrom));
    expect(result.current[0]).toBe("reports");

    act(() => {
      result.current[1]("awaiting-generation");
    });
    rerender();
    expect(result.current[0]).toBe("awaiting-generation");

    // A queue pill, a back button, or another screen's link: the URL moved
    // under the component, and the component follows it rather than holding
    // the value it last wrote.
    route.params = new URLSearchParams();
    rerender();
    expect(result.current[0]).toBe("reports");
  });

  it("follows the URL into a queue it is already standing next to", () => {
    // The bug this hook exists for: `/reports` showing Awaiting release,
    // asked by a strip link for `?view=awaiting-generation`. Read once at
    // mount, that link did nothing.
    const { result, rerender } = renderHook(() => useUrlFilter<Mode>("view", modeFrom));
    expect(result.current[0]).toBe("reports");

    route.params = new URLSearchParams("view=awaiting-generation");
    rerender();
    expect(result.current[0]).toBe("awaiting-generation");
  });

  it("keeps the value across a re-render the URL did not cause", () => {
    const { result, rerender } = renderHook(() => useUrlFilter<Mode>("view", modeFrom));
    act(() => {
      result.current[1]("awaiting-generation");
    });

    rerender();
    expect(result.current[0]).toBe("awaiting-generation");
  });
});
