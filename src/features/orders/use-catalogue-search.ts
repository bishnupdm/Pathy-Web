"use client";

import { useEffect, useMemo, useState } from "react";

import { apiRequest } from "@/lib/api-client";
import { useCatalogueOptions } from "@/features/master-data/use-catalogue-options";
import type { CatalogueOption } from "@/features/master-data/use-catalogue-options";
import type { Orderable, OrderableTest } from "./types";

const SEARCH_DEBOUNCE_MS = 200;

/** How many of each catalogue one page asks for. The API caps a page at 100. */
export const RESULT_LIMIT = 20;

/**
 * The tests of one department, as a catalogue renders them.
 *
 * Grouping only. `CatalogueQueryDto` offers `search` and `status` and no
 * `departmentId`, so a category *filter* would mean either a server change
 * (registered as B-20) or paging the whole catalogue to fake one. The rows
 * already fetched are grouped and labelled instead, and a screen that offers
 * a department *navigation* narrows those same rows in the browser — it must
 * say that is what it is doing (§S.9 D-3).
 */
export interface TestGroup {
  /** Null for the tests that name no department. */
  departmentId: string | null;
  label: string;
  rows: OrderableTest[];
}

/**
 * One catalogue reply, tied to the query and page it answers.
 *
 * Both catalogues and both counts in one value, because they are read
 * together: a render that had this search's tests beside the last search's
 * packages would show a count that matched neither. Carrying the query is
 * also what makes "is this list current?" a comparison rather than a second
 * loading flag that can disagree with the rows on screen.
 */
interface CatalogueReply {
  query: string;
  /** The highest page merged into `tests` / `packages`. */
  page: number;
  /** False when the request failed — which is not the same as no matches. */
  ok: boolean;
  tests: OrderableTest[];
  packages: Orderable[];
  /**
   * What the server counted, which may exceed the rows it returned.
   *
   * `meta.total` is why the page cap can be stated instead of silently
   * truncating: a receptionist who searches "blood" and sees twenty rows
   * has no way to know that forty matched (docs/API.md §6).
   */
  testTotal: number;
  packageTotal: number;
}

/**
 * The empty lists, as one value each.
 *
 * `?? []` would hand the grouping and the keyboard list a new array identity
 * on every render while no reply has arrived, which re-derives both for
 * nothing — and an unstable array reaching the specimen plan is the shape of
 * a render loop.
 */
const NO_TESTS: readonly OrderableTest[] = [];
const NO_PACKAGES: readonly Orderable[] = [];

export interface CatalogueSearch {
  search: string;
  setSearch: (search: string) => void;
  /** What the rows on screen answer, once the debounce has settled. */
  debounced: string;
  /** The rows do not yet answer the query in force. */
  loading: boolean;
  /** A further page is in flight; the rows on screen are still real. */
  loadingMore: boolean;
  /** The read failed, which is not an empty catalogue. */
  failed: boolean;
  retry: () => void;
  tests: readonly OrderableTest[];
  packages: readonly Orderable[];
  /** Tests by department, named from the departments catalogue. */
  groupedTests: readonly TestGroup[];
  /** Every active department, for a navigation panel. */
  departments: readonly CatalogueOption[];
  /** How many rows are on screen. */
  shown: number;
  /** How many the server says match. */
  matched: number;
  hasMore: boolean;
  loadMore: () => void;
}

/**
 * Searching the two orderable catalogues — docs/DESIGN.md §30.
 *
 * Extracted from `OrderBuilder` so the registration workspace's selection
 * stage reads the catalogue the same way: one debounced query over both
 * endpoints, `ACTIVE` only, a reply that knows which query it answers, and a
 * failure that is **recorded against its query** rather than swallowed into
 * two empty arrays — which is what lets a screen distinguish "nothing
 * matched" from "the catalogue could not be read".
 *
 * Only `ACTIVE` entries: a retired test is kept so old orders still resolve
 * it, not so new orders can pick it — and the server refuses it anyway
 * (docs/DATABASE.md §43).
 *
 * ## Load more, never load everything
 *
 * `MAX_PAGE_SIZE` is 100 and a laboratory's catalogue is longer than that, so
 * pages are **appended on request**. Nothing here walks the catalogue to the
 * end on its own: a department navigation that needed every row would be a
 * fetch of the whole table on every visit to the screen (§S.9 D-3).
 */
export function useCatalogueSearch({
  pageSize = RESULT_LIMIT,
}: { pageSize?: number } = {}): CatalogueSearch {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [reply, setReply] = useState<CatalogueReply | null>(null);
  /** Bumped by the retry, which is the only thing that re-asks. */
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  /**
   * A changed query starts again at page one.
   *
   * Reconciled during render rather than in an effect, which would fire one
   * request for page three of a query nobody asked for before correcting
   * itself — the pattern `usePaginatedList` uses, for the same reason.
   */
  const [queried, setQueried] = useState(debounced);
  if (queried !== debounced) {
    setQueried(debounced);
    setPage(1);
  }

  useEffect(() => {
    const controller = new AbortController();
    const query = debounced;
    const asked = page;

    Promise.all([
      apiRequest<OrderableTest[]>("/api/v1/tests", {
        query: { search: query, status: "ACTIVE", page: asked, pageSize },
        signal: controller.signal,
      }),
      apiRequest<Orderable[]>("/api/v1/packages", {
        query: { search: query, status: "ACTIVE", page: asked, pageSize },
        signal: controller.signal,
      }),
    ])
      .then(([testResult, packageResult]) => {
        if (controller.signal.aborted) return;

        setReply((previous) => {
          const fresh: CatalogueReply = {
            query,
            page: asked,
            ok: true,
            tests: testResult.data,
            packages: packageResult.data,
            // A server that sends no `meta` has sent everything it has.
            testTotal: testResult.meta?.total ?? testResult.data.length,
            packageTotal: packageResult.meta?.total ?? packageResult.data.length,
          };

          // A page beyond the first extends what is on screen rather than
          // replacing it — but only within the same query, and only over a
          // reply that succeeded. Anything else is a fresh list.
          if (asked === 1 || previous === null || previous.query !== query || !previous.ok) {
            return fresh;
          }

          return {
            ...fresh,
            tests: merge(previous.tests, testResult.data),
            packages: merge(previous.packages, packageResult.data),
          };
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setReply({
          query,
          page: asked,
          ok: false,
          tests: [],
          packages: [],
          testTotal: 0,
          packageTotal: 0,
        });
      });

    return () => controller.abort();
  }, [debounced, page, pageSize, attempt]);

  /**
   * Whether the rows on screen answer the query and page in force.
   *
   * Derived from the reply rather than tracked beside it, so there is no
   * state to get stuck: a reply for an older query *is* a loading state, by
   * definition.
   */
  const current = reply !== null && reply.query === debounced && reply.page === page;
  const loading = !current;
  const failed = current && !reply.ok;

  /**
   * The rows to draw, which during a search are still the previous ones.
   *
   * Keeping them is the point: blanking the list on every keystroke makes a
   * long catalogue flash, and the rows stay correct answers to a query one
   * character shorter. A failed reply contributes nothing, so a retry shows
   * the empty state rather than stale rows the server has disowned.
   */
  const rows = reply?.ok === true ? reply : null;
  const tests = rows?.tests ?? NO_TESTS;
  const packages = rows?.packages ?? NO_PACKAGES;
  const shown = tests.length + packages.length;
  const matched = (rows?.testTotal ?? 0) + (rows?.packageTotal ?? 0);

  /**
   * The department each test belongs to, by name.
   *
   * The same picker every configuration screen uses, so the catalogue does
   * not write a second fetch for a list it already knows how to read. It
   * lists `ACTIVE` departments only, which is why an unmatched id is
   * labelled as retired rather than as absent — the test is still orderable,
   * and saying "No department" about it would be untrue.
   */
  const departments = useCatalogueOptions("departments");

  const groupedTests = useMemo<TestGroup[]>(() => {
    const named = new Map(departments.map((option) => [option.value, option.label]));
    const groups = new Map<string, TestGroup>();
    const none: TestGroup = { departmentId: null, label: "No department", rows: [] };

    for (const test of tests) {
      if (test.departmentId === null) {
        none.rows.push(test);
        continue;
      }

      const existing = groups.get(test.departmentId);
      if (existing) {
        existing.rows.push(test);
        continue;
      }

      groups.set(test.departmentId, {
        departmentId: test.departmentId,
        label: named.get(test.departmentId) ?? "Retired department",
        rows: [test],
      });
    }

    // Departments by name, then the ones that name none — which is a real
    // group and is stated as one rather than left out.
    const ordered = [...groups.values()].sort((a, b) => a.label.localeCompare(b.label));
    return none.rows.length > 0 ? [...ordered, none] : ordered;
  }, [tests, departments]);

  const hasMore =
    rows !== null && (tests.length < rows.testTotal || packages.length < rows.packageTotal);

  return {
    search,
    setSearch,
    debounced,
    loading,
    loadingMore: loading && shown > 0,
    failed,
    retry: () => {
      // Cleared so the reply for the failed query stops counting as current,
      // which is what puts the list back into its searching state.
      setReply(null);
      setPage(1);
      setAttempt((count) => count + 1);
    },
    tests,
    packages,
    groupedTests,
    departments,
    shown,
    matched,
    hasMore,
    loadMore: () => {
      if (!loading && hasMore) setPage((current) => current + 1);
    },
  };
}

/** Appended rows, with anything already on screen kept once. */
function merge<T extends { id: string }>(existing: readonly T[], incoming: readonly T[]): T[] {
  const seen = new Set(existing.map((row) => row.id));
  return [...existing, ...incoming.filter((row) => !seen.has(row.id))];
}
