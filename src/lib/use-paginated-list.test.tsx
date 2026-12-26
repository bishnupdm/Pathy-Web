// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

import { serverAnswered, serverSilent } from "./connection";
import { usePaginatedList } from "./use-paginated-list";

/**
 * Page and search, on the URL — PRA-015.
 *
 * `usePaginatedList` kept both in `useState` alone, so Back out of a detail
 * screen returned to page one, unsearched, on screens whose whole purpose
 * is working through a narrowed queue.
 *
 * Five things are pinned here, and the third and fourth are the pair that is
 * easy to get wrong — they look alike from the URL and must end differently:
 *
 * 1. A link restores the whole view; hydration writes no history entry.
 * 2. A burst of typing is **one** request and **one** entry; a burst after
 *    the debounce settles is another of each.
 * 3. A filter chosen while a search is still pending is **merged into**, not
 *    overwritten, when that search lands.
 * 4. A **navigation** while a search is pending stands that search down, even
 *    when Back leaves `search` untouched and changes only a filter or the
 *    page. Otherwise the term lands on top of the destination.
 * 5. Nonsense in the URL lands on page one rather than on an empty list.
 *
 * The harness drives jsdom's own history, so `history.back()` is a real
 * popstate. It is still jsdom, and is **not** evidence about a real browser
 * on an authenticated screen — that remains blocked on Q-9.
 */

const PATH = "/billing";

vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

/** Every request the hook made, as `path?query`. */
const requests: string[] = [];
let failing = false;

vi.mock("@/lib/api-client", () => ({
  ApiError: class extends Error {},
  apiRequest: (path: string, options?: { query?: Record<string, unknown> }) => {
    const query = Object.entries(options?.query ?? {})
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => `${key}=${String(value)}`)
      .join("&");
    requests.push(query === "" ? path : `${path}?${query}`);
    if (failing) return Promise.reject(new Error("no"));
    return Promise.resolve({ data: [], meta: { page: 1, pageSize: 25, total: 0 } });
  },
}));

function startAt(query = "") {
  window.history.replaceState(null, "", query === "" ? PATH : `${PATH}?${query}`);
}

const url = () => window.location.pathname + window.location.search;
const lastRequest = () => requests.at(-1) ?? "";

async function go(direction: "back" | "forward") {
  await act(async () => {
    // Awaited on the event rather than on a turn of the loop: jsdom queues
    // the traversal, and a bare `setTimeout(0)` sometimes ran before it,
    // which showed up as a Back that had not happened yet. Raced with a
    // short timeout so a traversal with nowhere to go cannot hang the suite.
    const travelled = new Promise<void>((resolve) => {
      window.addEventListener("popstate", () => resolve(), { once: true });
    });
    if (direction === "back") window.history.back();
    else window.history.forward();
    await Promise.race([travelled, new Promise((resolve) => setTimeout(resolve, 50))]);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** Lets the 250 ms search debounce settle. */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 320));
  });
}

const screenList = (filters: Record<string, string | undefined> = {}) =>
  renderHook(
    (props: { filters: Record<string, string | undefined> }) =>
      usePaginatedList("invoices", props.filters, { urlState: true }),
    { initialProps: { filters } },
  );

beforeEach(() => {
  startAt();
  requests.length = 0;
  failing = false;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("restoring a view from its URL", () => {
  it("starts on the page and search the link names", async () => {
    startAt("page=3&search=ram");
    const { result } = screenList();

    expect(result.current.page).toBe(3);
    expect(result.current.search).toBe("ram");
    await waitFor(() => {
      expect(lastRequest()).toContain("page=3");
    });
    expect(lastRequest()).toContain("search=ram");
  });

  it("writes no history entry while hydrating", async () => {
    startAt("page=2&search=ram");
    const push = vi.spyOn(window.history, "pushState");
    const replace = vi.spyOn(window.history, "replaceState");

    screenList();
    await settle();

    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("lands on page one for nonsense rather than on an empty list", async () => {
    for (const bad of ["0", "-3", "abc", "1.5", ""]) {
      cleanup();
      startAt(`page=${bad}`);
      const { result } = screenList();
      expect(result.current.page).toBe(1);
    }
  });
});

describe("paging", () => {
  it("puts the page on the URL and keeps search and filters", async () => {
    startAt("search=ram&status=PAID");
    const { result } = screenList({ status: "PAID" });

    act(() => {
      result.current.setPage(4);
    });

    expect(url()).toContain("page=4");
    expect(url()).toContain("search=ram");
    expect(url()).toContain("status=PAID");
    expect(result.current.page).toBe(4);
  });

  it("writes page one as absence", () => {
    startAt("page=4");
    const { result } = screenList();

    act(() => {
      result.current.setPage(1);
    });

    expect(url()).toBe(PATH);
  });
});

describe("search", () => {
  it("answers the keystroke at once but commits once the typing stops", async () => {
    const { result } = screenList();

    act(() => {
      result.current.setSearch("r");
    });
    // The box shows it immediately; the URL and the request wait.
    expect(result.current.search).toBe("r");
    expect(url()).toBe(PATH);

    await settle();
    expect(url()).toContain("search=r");
  });

  it("coalesces a burst into one entry and one request", async () => {
    const push = vi.spyOn(window.history, "pushState");
    const { result } = screenList();
    await waitFor(() => {
      expect(requests.length).toBe(1);
    });
    const before = requests.length;

    for (const term of ["r", "ra", "ram"]) {
      act(() => {
        result.current.setSearch(term);
      });
    }
    await settle();

    expect(push).toHaveBeenCalledTimes(1);
    expect(url()).toContain("search=ram");
    // One more request than the first load: the burst is not three fetches.
    expect(requests.length).toBe(before + 1);
  });

  it("starts a new entry for a burst after the first has settled", async () => {
    const push = vi.spyOn(window.history, "pushState");
    const { result } = screenList();

    act(() => {
      result.current.setSearch("ram");
    });
    await settle();

    act(() => {
      result.current.setSearch("ramesh");
    });
    await settle();

    expect(push).toHaveBeenCalledTimes(2);
    expect(url()).toContain("search=ramesh");
  });

  it("sends the reader back to page one", async () => {
    startAt("page=5");
    const { result } = screenList();

    act(() => {
      result.current.setSearch("ram");
    });
    await settle();

    expect(url()).not.toContain("page=");
    expect(result.current.page).toBe(1);
  });

  it("clearing it keeps the filters", async () => {
    startAt("search=ram&status=PAID");
    const { result } = screenList({ status: "PAID" });

    act(() => {
      result.current.setSearch("");
    });
    await settle();

    expect(url()).not.toContain("search=");
    expect(url()).toContain("status=PAID");
  });
});

describe("a pending search against a newer URL", () => {
  it("merges into a filter chosen while it was still waiting", async () => {
    const { result } = screenList();
    const push = vi.spyOn(window.history, "pushState");

    // Typed, debounce running…
    act(() => {
      result.current.setSearch("ram");
    });

    // …and a filter is chosen before it lands. This is what the screen's own
    // `useUrlFilters` would have written. No navigation: a chosen filter is
    // not a Back, and the pending term still belongs to the reader.
    act(() => {
      window.history.pushState(null, "", `${PATH}?status=PAID`);
    });

    await settle();

    // The late commit must not reinstate the pre-filter URL.
    expect(url()).toContain("status=PAID");
    expect(url()).toContain("search=ram");
    // The filter's own entry, then the search's: the term is not discarded.
    expect(push).toHaveBeenCalledTimes(2);
    expect(result.current.search).toBe("ram");
    await waitFor(() => {
      expect(lastRequest()).toContain("search=ram");
    });
  });

  it("does not resurrect a term the URL has moved away from", async () => {
    startAt("search=ram");
    const { result, rerender } = screenList();
    expect(result.current.search).toBe("ram");

    // Back, to before the search.
    act(() => {
      window.history.pushState(null, "", PATH);
    });
    rerender({ filters: {} });
    await settle();

    expect(result.current.search).toBe("");
    expect(url()).toBe(PATH);
  });
});

describe("Back and Forward", () => {
  it("restore page, search and filters together", async () => {
    const { result, rerender } = screenList();

    act(() => {
      result.current.setSearch("ram");
    });
    await settle();
    act(() => {
      result.current.setPage(3);
    });
    expect(url()).toContain("search=ram");
    expect(url()).toContain("page=3");

    await go("back");
    rerender({ filters: {} });
    expect(result.current.page).toBe(1);
    expect(result.current.search).toBe("ram");

    await go("back");
    rerender({ filters: {} });
    expect(result.current.search).toBe("");

    await go("forward");
    rerender({ filters: {} });
    expect(result.current.search).toBe("ram");
  });
});

describe("a pending search across a browser navigation", () => {
  /**
   * The debounce is cancelled by its own effect's cleanup, which runs when
   * `typed` or `committed` changes — and a Back that changes a filter or the
   * page changes **neither**. So the timer survived the navigation and
   * committed afterwards: a term the reader had already left, pushed on top
   * of the destination Back had chosen, as a history entry nobody made.
   *
   * A navigation cannot be recognised by comparing URLs, because a filter
   * choice looks identical — `pushState` to `?status=PAID` and Back to
   * `/billing` both leave `search` untouched and change one other key.
   * `popstate` is the only thing that tells them apart, which is why the
   * hook listens for it.
   */

  it("stands down when Back changes a filter and leaves the search alone", async () => {
    // `/billing`, then `/billing?status=PAID`: two entries, as choosing the
    // filter would have left them.
    window.history.pushState(null, "", `${PATH}?status=PAID`);
    const { result, rerender } = screenList({ status: "PAID" });
    await waitFor(() => {
      expect(requests.length).toBe(1);
    });
    const push = vi.spyOn(window.history, "pushState");

    // Typed, debounce running…
    act(() => {
      result.current.setSearch("ram");
    });

    // …and Back before the 250 ms is up. `search` is absent either side of it.
    await go("back");
    rerender({ filters: {} });
    await settle();

    expect(url()).toBe(PATH);
    expect(push).not.toHaveBeenCalled();
    expect(result.current.search).toBe("");
    // The destination's own request: no term, and no filter either.
    await waitFor(() => {
      expect(lastRequest()).toBe("/api/v1/invoices?page=1&pageSize=25");
    });
  });

  it("stands down when Back changes only the page", async () => {
    const { result, rerender } = screenList();
    act(() => {
      result.current.setPage(3);
    });
    expect(url()).toContain("page=3");
    const push = vi.spyOn(window.history, "pushState");

    act(() => {
      result.current.setSearch("ram");
    });
    await go("back");
    rerender({ filters: {} });
    await settle();

    expect(url()).toBe(PATH);
    expect(push).not.toHaveBeenCalled();
    expect(result.current.page).toBe(1);
    expect(result.current.search).toBe("");
    await waitFor(() => {
      expect(lastRequest()).toBe("/api/v1/invoices?page=1&pageSize=25");
    });
  });

  it("stands down when Back changes the search itself", async () => {
    const { result, rerender } = screenList();
    act(() => {
      result.current.setSearch("ram");
    });
    await settle();
    expect(url()).toContain("search=ram");
    const push = vi.spyOn(window.history, "pushState");

    act(() => {
      result.current.setSearch("ramesh");
    });
    await go("back");
    rerender({ filters: {} });
    await settle();

    expect(url()).toBe(PATH);
    expect(push).not.toHaveBeenCalled();
    expect(result.current.search).toBe("");
    expect(lastRequest()).not.toContain("search=");
  });

  it("stands down when Forward arrives while it is waiting", async () => {
    window.history.pushState(null, "", `${PATH}?status=PAID`);
    const { result, rerender } = screenList({ status: "PAID" });
    await go("back");
    rerender({ filters: {} });
    const push = vi.spyOn(window.history, "pushState");

    act(() => {
      result.current.setSearch("ram");
    });
    await go("forward");
    rerender({ filters: { status: "PAID" } });
    await settle();

    expect(url()).toBe(`${PATH}?status=PAID`);
    expect(push).not.toHaveBeenCalled();
    expect(result.current.search).toBe("");
    await waitFor(() => {
      expect(lastRequest()).toBe("/api/v1/invoices?page=1&pageSize=25&status=PAID");
    });
  });

  it("leaves a list that is not a screen to its own typing", async () => {
    // A catalogue inside a drawer searches local state. The page behind it
    // navigating is not that box's business, so the term stays.
    window.history.pushState(null, "", `${PATH}?status=PAID`);
    const { result } = renderHook(() => usePaginatedList("tests", {}));

    act(() => {
      result.current.setSearch("cbc");
    });
    await go("back");
    await settle();

    expect(result.current.search).toBe("cbc");
    await waitFor(() => {
      expect(lastRequest()).toContain("search=cbc");
    });
  });
});

describe("a list that is not a screen", () => {
  it("keeps page and search to itself", async () => {
    const push = vi.spyOn(window.history, "pushState");
    const { result } = renderHook(() => usePaginatedList("tests", {}));

    act(() => {
      result.current.setSearch("cbc");
    });
    await settle();
    act(() => {
      result.current.setPage(2);
    });

    // The catalogue inside a drawer still searches and pages…
    expect(result.current.search).toBe("cbc");
    expect(result.current.page).toBe(2);
    await waitFor(() => {
      expect(lastRequest()).toContain("page=2");
    });
    // …without writing any of it to the page's URL.
    expect(push).not.toHaveBeenCalled();
    expect(url()).toBe(PATH);
  });
});

describe("a server that stops answering and comes back", () => {
  const goQuiet = () => act(() => serverSilent());

  const comeBack = () =>
    act(async () => {
      failing = false;
      serverAnswered();
      await Promise.resolve();
    });

  it("loads the list by itself", async () => {
    failing = true;
    goQuiet();
    const { result } = screenList();
    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });

    await comeBack();
    await waitFor(() => {
      expect(result.current.error).toBeNull();
    });
    expect(requests).toHaveLength(2);
  });

  it("does not ask again for a list the server refused", async () => {
    failing = true;
    const { result } = screenList();
    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });

    goQuiet();
    await comeBack();
    expect(result.current.error).not.toBeNull();
    expect(requests).toHaveLength(1);
  });
});
