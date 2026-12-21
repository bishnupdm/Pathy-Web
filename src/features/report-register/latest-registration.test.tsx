// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

import { useLatestRegistration } from "./use-latest-registration";

/**
 * Where the register sends somebody whose day is empty.
 *
 * ## Why this is worth a test
 *
 * It is the fix for a real report: two bills on the bills screen and an
 * empty register, because one opens on the last seven days and the other
 * opens on today. The register was right and said so unhelpfully, and the
 * repair is a suggestion rather than a wider window
 * (`use-latest-registration.ts` says why).
 *
 * Three ways a suggestion like this goes wrong, and each is a case below:
 *
 * - **It costs a request on every ordinary day.** The probe must not fire
 *   while the list is loading or when the list has rows.
 * - **It suggests a day that is also empty.** The branch and the search
 *   have to travel with it, and the bound has to be the day on screen
 *   rather than today — otherwise paging back into a quiet week drags the
 *   reader forward again.
 * - **It names the wrong day.** The row's instant is converted in the
 *   operator's calendar, so a registration late on the 20th is the 20th to
 *   the person reading it, whatever UTC thinks.
 */

interface Call {
  path: string;
  query: Record<string, string | number | undefined>;
}

const calls: Call[] = [];
let answer: { registeredAt: string }[] = [];

vi.mock("@/lib/api-client", () => ({
  apiData: (path: string, options?: { query?: Record<string, string | number | undefined> }) => {
    calls.push({ path, query: options?.query ?? {} });
    return Promise.resolve(answer);
  },
}));

/** A probe that renders nothing but what the hook decided. */
function Probe(props: { enabled: boolean; to: string; branchId?: string; search?: string }) {
  const latest = useLatestRegistration(props);
  return <output data-testid="day">{latest.day ?? "none"}</output>;
}

describe("the register's empty day", () => {
  beforeEach(() => {
    calls.length = 0;
    answer = [];
  });

  afterEach(cleanup);

  it("asks nothing while the day is not known to be empty", () => {
    render(<Probe enabled={false} to="2026-12-21" />);

    // The ordinary path, every working day. A screen that probed before
    // knowing the list was empty would double every register page view.
    expect(calls).toHaveLength(0);
    expect(screen.getByTestId("day").textContent).toBe("none");
  });

  it("asks for the newest single row over the whole book up to this day", async () => {
    answer = [{ registeredAt: "2026-12-20T18:20:08.385Z" }];

    render(<Probe enabled to="2026-12-21" branchId="branch-1" search="menon" />);

    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });

    const [call] = calls;
    expect(call?.path).toBe("/api/v1/report-register");
    // `to` is the day on screen, never today: paging back must suggest
    // backwards. One row, newest first, is the whole of the question.
    expect(call?.query.to).toBe("2026-12-21");
    expect(call?.query.sort).toBe("NEWEST");
    expect(call?.query.pageSize).toBe(1);
    expect(call?.query.stage).toBe("ALL");
    // Carried, so the day suggested is not itself blank under this filter.
    expect(call?.query.branchId).toBe("branch-1");
    expect(call?.query.search).toBe("menon");
  });

  it("names the day in the operator's own calendar", async () => {
    // 23:50 on the 20th in IST, which is still the 20th in UTC — and the
    // 21st in Tokyo. Whichever machine reads this, the answer is the day
    // the person at the bench would call it, because the register's dates
    // are the operator's (`DateNavigator` says so).
    const at = new Date("2026-12-20T18:20:08.385Z");
    const expected = `${String(at.getFullYear())}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
    answer = [{ registeredAt: at.toISOString() }];

    render(<Probe enabled to="2026-12-21" />);

    await waitFor(() => {
      expect(screen.getByTestId("day").textContent).toBe(expected);
    });
  });

  it("says nothing extra when the book really is empty", async () => {
    answer = [];

    render(<Probe enabled to="2026-12-21" />);

    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });

    // A new laboratory has no earlier day to be sent to, and inventing one
    // would be worse than the dead end this replaced.
    expect(screen.getByTestId("day").textContent).toBe("none");
  });

  it("omits an empty search rather than sending a blank one", async () => {
    answer = [{ registeredAt: "2026-12-20T18:20:08.385Z" }];

    render(<Probe enabled to="2026-12-21" search="" />);

    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });

    expect(calls[0]?.query.search).toBeUndefined();
  });
});
