// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";

import { useUrlFilter, useUrlFilters } from "./use-url-filter";

/**
 * List state that lives in the URL — Phase UI-15 acceptance 1, PRA-015.
 *
 * Six properties:
 *
 * 1. The URL decides the initial value, so a reload and a shared link both
 *    land on the same queue.
 * 2. Choosing a value puts it on the URL without navigating, and takes the
 *    page number off — a row's page does not survive a changed filter.
 * 3. A filter may stand another one down, which is how choosing a report
 *    status leaves the generation view.
 * 4. **A URL change wins.** The old screens read the query string once, at
 *    mount, so a link to the screen you were already on did nothing — and
 *    every queue pill is such a link.
 * 5. **Back undoes a filter** (PRA-015). This wrote with `replaceState`, so
 *    it could not.
 * 6. One gesture is one history entry, even when it changes two keys.
 *
 * ## The harness drives real history
 *
 * `useSearchParams` is mocked to read `window.location`, and nothing stubs
 * `pushState`/`replaceState` — so jsdom's own history runs, and
 * `history.back()` is a genuine popstate. That is Next's documented
 * integration ("Native History API") reproduced rather than imitated, and
 * it is what makes the Back and Forward cases below mean anything.
 *
 * It is still jsdom. It is **not** evidence about a real browser on an
 * authenticated screen; that remains blocked on Q-9.
 */

const PATH = "/reports";

vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

/** Puts the browser on a URL without recording it as a visit. */
function startAt(query = "") {
  window.history.replaceState(null, "", query === "" ? PATH : `${PATH}?${query}`);
}

const url = () => window.location.pathname + window.location.search;

/**
 * A popstate, awaited — jsdom dispatches it asynchronously, as a browser does.
 *
 * Awaited on the event rather than on a turn of the loop: jsdom queues the
 * traversal, and under load a bare `setTimeout(0)` sometimes ran first, which
 * read as a Back that had not happened. Raced with a short timeout, so a
 * traversal with nowhere to go cannot hang the suite.
 */
async function go(direction: "back" | "forward") {
  await act(async () => {
    const travelled = new Promise<void>((resolve) => {
      window.addEventListener("popstate", () => resolve(), { once: true });
    });
    if (direction === "back") window.history.back();
    else window.history.forward();
    await Promise.race([travelled, new Promise((resolve) => setTimeout(resolve, 50))]);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

type Mode = "reports" | "awaiting-generation";
const modeFrom = (raw: string | null): Mode =>
  raw === "awaiting-generation" ? "awaiting-generation" : "reports";

const text = (raw: string | null): string => raw ?? "";

beforeEach(() => startAt());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("useUrlFilter", () => {
  it("takes its first value from the URL", () => {
    startAt("view=awaiting-generation");
    const { result } = renderHook(() => useUrlFilter<Mode>("view", modeFrom));
    expect(result.current[0]).toBe("awaiting-generation");
  });

  it("falls back through the parser for anything else", () => {
    startAt("view=not-a-view");
    const { result } = renderHook(() => useUrlFilter<Mode>("view", modeFrom));
    expect(result.current[0]).toBe("reports");
  });

  it("writes the choice to the URL, keeping other parameters and dropping the page", () => {
    startAt("search=ram&page=4");
    const { result } = renderHook(() => useUrlFilter<Mode>("view", modeFrom));

    act(() => {
      result.current[1]("awaiting-generation");
    });

    expect(url()).toContain("/reports?");
    expect(url()).toContain("view=awaiting-generation");
    expect(url()).toContain("search=ram");
    expect(url()).not.toContain("page=");
    // Answered immediately, rather than waiting for the URL to come back.
    expect(result.current[0]).toBe("awaiting-generation");
  });

  it("writes the screen's own default by leaving the key off", () => {
    startAt("view=awaiting-generation");
    const { result } = renderHook(() => useUrlFilter<Mode>("view", modeFrom));

    act(() => {
      result.current[1]("reports");
    });

    // `/reports`, not `/reports?view=reports`: absence is what the parser
    // already reads as the default.
    expect(url()).not.toContain("view=");
  });

  it("stands down the filters it supersedes", () => {
    startAt("view=awaiting-generation");
    const { result } = renderHook(() =>
      useUrlFilter<"ALL" | "RELEASED">("status", () => "ALL", { clears: ["view"] }),
    );

    act(() => {
      result.current[1]("RELEASED");
    });

    expect(url()).toContain("status=RELEASED");
    expect(url()).not.toContain("view=");
  });

  it("lets a changed URL win over the value in hand", async () => {
    const { result, rerender } = renderHook(() => useUrlFilter<Mode>("view", modeFrom));
    expect(result.current[0]).toBe("reports");

    act(() => {
      result.current[1]("awaiting-generation");
    });
    expect(result.current[0]).toBe("awaiting-generation");

    // A queue pill, a back button, or another screen's link: the URL moved
    // under the component, and the component follows it.
    await go("back");
    rerender();
    expect(result.current[0]).toBe("reports");
  });

  it("follows the URL into a queue it is already standing next to", () => {
    // The bug this hook exists for: `/reports` showing Awaiting release,
    // asked by a strip link for `?view=awaiting-generation`. Read once at
    // mount, that link did nothing.
    const { result, rerender } = renderHook(() => useUrlFilter<Mode>("view", modeFrom));
    expect(result.current[0]).toBe("reports");

    startAt("view=awaiting-generation");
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

  it("hydration writes nothing — loading a filtered link is not a navigation", () => {
    startAt("view=awaiting-generation");
    const push = vi.spyOn(window.history, "pushState");
    const replace = vi.spyOn(window.history, "replaceState");

    renderHook(() => useUrlFilter<Mode>("view", modeFrom));

    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("does not stack an entry for choosing the value it already has", () => {
    startAt("view=awaiting-generation");
    const push = vi.spyOn(window.history, "pushState");
    const { result } = renderHook(() => useUrlFilter<Mode>("view", modeFrom));

    act(() => {
      result.current[1]("awaiting-generation");
    });

    expect(push).not.toHaveBeenCalled();
  });

  it("replaces rather than pushes when asked, for a correction", () => {
    const push = vi.spyOn(window.history, "pushState");
    const { result } = renderHook(() =>
      useUrlFilter<Mode>("view", modeFrom, { history: "replace" }),
    );

    act(() => {
      result.current[1]("awaiting-generation");
    });

    expect(push).not.toHaveBeenCalled();
    expect(url()).toContain("view=awaiting-generation");
  });

  it("keeps parameters it does not own, including a link's own context", () => {
    // `/samples?orderId=…` is read straight off the URL by that screen and
    // belongs to nothing here. A filter write must not lose it.
    startAt("orderId=o-1");
    const { result } = renderHook(() => useUrlFilter<Mode>("view", modeFrom));

    act(() => {
      result.current[1]("awaiting-generation");
    });

    expect(url()).toContain("orderId=o-1");
  });

  it("touches no URL at all when disabled", () => {
    const push = vi.spyOn(window.history, "pushState");
    const { result } = renderHook(() => useUrlFilter<Mode>("view", modeFrom, { enabled: false }));

    act(() => {
      result.current[1]("awaiting-generation");
    });

    // Behaves as local state, which is what a catalogue inside a drawer needs.
    expect(result.current[0]).toBe("awaiting-generation");
    expect(push).not.toHaveBeenCalled();
    expect(url()).toBe(PATH);
  });
});

describe("Back and Forward", () => {
  it("undo and redo a filter", async () => {
    const { result, rerender } = renderHook(() => useUrlFilter<Mode>("view", modeFrom));

    act(() => {
      result.current[1]("awaiting-generation");
    });
    expect(url()).toContain("view=awaiting-generation");

    await go("back");
    rerender();
    expect(result.current[0]).toBe("reports");
    expect(url()).not.toContain("view=");

    await go("forward");
    rerender();
    expect(result.current[0]).toBe("awaiting-generation");
  });

  it("walk back through several filter choices one at a time", async () => {
    const { result, rerender } = renderHook(() => useUrlFilters({ status: text, priority: text }));

    act(() => {
      result.current[1]({ status: "PAID" });
    });
    act(() => {
      result.current[1]({ priority: "STAT" });
    });
    expect(url()).toContain("status=PAID");
    expect(url()).toContain("priority=STAT");

    await go("back");
    rerender();
    expect(result.current[0].status).toBe("PAID");
    expect(result.current[0].priority).toBe("");

    await go("back");
    rerender();
    expect(result.current[0].status).toBe("");
  });
});

describe("useUrlFilters", () => {
  it("writes several keys as one entry, so one gesture is one Back", async () => {
    startAt("from=2026-01-01&to=2026-01-31");
    const push = vi.spyOn(window.history, "pushState");
    const { result, rerender } = renderHook(() => useUrlFilters({ from: text, to: text }));

    // What `DateRange`'s "Any date" does: both ends in one gesture.
    act(() => {
      result.current[1]({ from: "", to: "" });
    });

    expect(push).toHaveBeenCalledTimes(1);
    expect(url()).toBe(PATH);

    await go("back");
    rerender();
    expect(result.current[0]).toEqual({ from: "2026-01-01", to: "2026-01-31" });
  });

  it("clearing one key keeps the others", () => {
    startAt("status=PAID&priority=STAT&page=3");
    const { result } = renderHook(() => useUrlFilters({ status: text, priority: text }));

    act(() => {
      result.current[1]({ status: "" });
    });

    expect(url()).not.toContain("status=");
    expect(url()).toContain("priority=STAT");
    // A changed filter sends the reader back to page one.
    expect(url()).not.toContain("page=");
  });

  it("resetting every key returns to the bare screen", () => {
    startAt("status=PAID&priority=STAT");
    const { result } = renderHook(() => useUrlFilters({ status: text, priority: text }));

    act(() => {
      result.current[1]({ status: "", priority: "" });
    });

    expect(url()).toBe(PATH);
  });

  it("a later write merges into a filter chosen since it was scheduled", () => {
    // The debounced-search hazard, in miniature: the search hook holds a
    // setter from an earlier render and fires it 250ms later. Reading the
    // live URL at call time is what stops it reinstating the old filter.
    const { result } = renderHook(() => useUrlFilters({ search: text }));
    const staleSetter = result.current[1];

    // Something else writes in the meantime.
    act(() => {
      window.history.pushState(null, "", `${PATH}?status=PAID`);
    });

    act(() => {
      staleSetter({ search: "ram" });
    });

    expect(url()).toContain("status=PAID");
    expect(url()).toContain("search=ram");
  });
});
