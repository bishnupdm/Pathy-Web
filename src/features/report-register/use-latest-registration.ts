"use client";

import { useEffect, useState } from "react";

import { apiData } from "@/lib/api-client";
import type { RegisterRow } from "./types";

/**
 * A sentinel lower bound, well before any laboratory this runs in.
 *
 * The register's window is mandatory on the way in — `window()` defaults an
 * absent `from` to `to`, which is the single day the screen opens on — so
 * "the whole book up to this day" has to be stated as a date rather than as
 * an omission.
 */
const EARLIEST = "1970-01-01";

/** The day a registration fell on, in the operator's own calendar. */
function dayOf(iso: string): string {
  const at = new Date(iso);
  const month = String(at.getMonth() + 1).padStart(2, "0");
  const day = String(at.getDate()).padStart(2, "0");
  return `${String(at.getFullYear())}-${month}-${day}`;
}

/**
 * The most recent day at or before `to` that actually has registrations.
 *
 * ## Why this exists
 *
 * The register opens on **today** and the bills screen opens on the **last
 * seven days**, so a laboratory whose last registration was yesterday sees
 * two bills on one screen and an empty register on the other. That is not
 * a disagreement — each screen is right about its own window — but the
 * empty state said only "Nothing was registered on this day", which is a
 * dead end rather than a signpost: the reader has no way to know whether
 * the laboratory is quiet, the filter is wrong, or the system is broken.
 *
 * So the empty day names the last day that was not empty, and offers to go
 * there. The register stays a day-book, which
 * `docs/UI_IMPLEMENTATION_PLAN.md` §U deliberately made it — widening its
 * default to match bills would answer this complaint by removing the
 * screen's reason to exist.
 *
 * ## Backwards only, and at or before the day shown
 *
 * `to` is the bound, never today, so paging back into a quiet week suggests
 * the previous working day rather than dragging the reader forward to now.
 * It is the direction a register is read in.
 *
 * ## It reuses the list endpoint
 *
 * One row, newest first, over the whole book — `sort=NEWEST` and
 * `pageSize=1` are parameters `ReportRegisterQueryDto` already takes, so
 * this needs no endpoint, no permission and no entry in `docs/API.md`. The
 * screen already holds `report:read` or it would not have rendered.
 *
 * ## The same filters, so the suggestion is not itself empty
 *
 * The branch and the search narrow this exactly as they narrow the list.
 * Sending somebody to a day that is also blank under their own search
 * would be worse than saying nothing. The **stage** is deliberately not
 * carried: a stage-filtered empty state has its own action ("Show every
 * stage"), and this one only ever renders for `ALL`.
 */
export function useLatestRegistration(query: {
  /** Asked only when the list came back empty — see `enabled`. */
  enabled: boolean;
  /** The upper bound of the window the screen is showing. */
  to: string;
  branchId?: string;
  search?: string;
}): {
  /** `YYYY-MM-DD`, or null once we know the book holds nothing earlier. */
  day: string | null;
  /** Still looking. The empty state says nothing extra until this clears. */
  loading: boolean;
} {
  const { enabled, to, branchId, search } = query;

  /**
   * What was asked, so an answer can be told from a stale one.
   *
   * The alternative is clearing the day in the effect body when the window
   * changes, which `react-hooks/set-state-in-effect` refuses and is right
   * to: it is a cascading render, and it would also flash the previous
   * day's suggestion against the new day for a frame. Stamping the answer
   * with its question and comparing on render has neither problem.
   */
  const asked = `${to}|${branchId ?? ""}|${search ?? ""}`;

  const [answer, setAnswer] = useState<{ asked: string; day: string | null }>();

  useEffect(() => {
    if (!enabled) return;

    const controller = new AbortController();

    apiData<RegisterRow[]>("/api/v1/report-register", {
      query: {
        from: EARLIEST,
        to,
        stage: "ALL",
        sort: "NEWEST",
        pageSize: 1,
        branchId,
        search: search === "" ? undefined : search,
      },
      signal: controller.signal,
    })
      .then((rows) => {
        if (controller.signal.aborted) return;
        const latest = rows[0];
        // The day the row fell on, not the window asked for: the row is the
        // only thing that knows, and a window of "everything" cannot say.
        setAnswer({ asked, day: latest ? dayOf(latest.registeredAt) : null });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        // Silent, as `useRegisterSummary` is silent: the list below has
        // already reported whatever went wrong, and an empty state that
        // apologised twice would make a quiet day look like an outage.
        setAnswer({ asked, day: null });
      });

    return () => controller.abort();
  }, [enabled, asked, to, branchId, search]);

  const current = answer?.asked === asked ? answer : undefined;

  return {
    day: enabled ? (current?.day ?? null) : null,
    // Enabled with no answer to this question yet. Derived rather than
    // stored, so it cannot disagree with the answer beside it.
    loading: enabled && current === undefined,
  };
}
