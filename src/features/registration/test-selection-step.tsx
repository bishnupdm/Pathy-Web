"use client";

import { useCallback, useId, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Plus, RotateCcw, X } from "lucide-react";

import { formatMoney, subtractMoney } from "@/lib/money";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { controlBorder, SelectField } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { MoneySummary } from "@/components/ui/money-summary";
import { SearchInput } from "@/components/ui/search-input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { specimenRequirement } from "@/features/orders/specimen-plan";
import { useCatalogueCursor } from "@/features/orders/use-catalogue-cursor";
import { useCatalogueSearch } from "@/features/orders/use-catalogue-search";
import { discountProblem, useOrderSelection } from "@/features/orders/use-order-selection";
import type { Choice, Selection } from "@/features/orders/use-order-selection";
import { useSpecimenPlan } from "@/features/orders/use-specimen-plan";
import { ORDER_PRIORITIES, PRIORITY_LABEL } from "@/features/orders/types";
import type { OrderPriority, OrderableTest } from "@/features/orders/types";
import { RESULT_TYPE_LABEL } from "@/features/results/types";
import { SpecimenRequirements } from "./specimen-requirements";

/**
 * How many of each catalogue the stage loads at a time.
 *
 * Larger than the order builder's twenty because this screen offers a
 * department navigation, and a navigation over five rows is not one. Still
 * one page, never the catalogue: `MAX_PAGE_SIZE` is 100, a laboratory's
 * catalogue is longer, and "load more" is how the rest of it arrives
 * (§S.9 D-3).
 */
const STAGE_PAGE_SIZE = 50;

/** Which half of the screen a viewport below `desktop` is showing. */
type Panel = "catalogue" | "selected";

/** One entry in the category rail: everything, the packages, or a department. */
interface CategoryEntry {
  key: string;
  label: string;
  count: number;
}

/**
 * Stage ② — choosing what the patient is here for, Phase UI-13.2.
 *
 * Three columns on a desktop: **what kind of test** on the left, **the
 * catalogue** in the middle, **what has been chosen** on the right, with the
 * tubes it will need underneath it. Nothing scrolls the total or the
 * selection off the screen, which is the whole reason for the shape
 * (docs/DESIGN.md §30).
 *
 * ## It writes nothing at all
 *
 * The primary action opens stage ③, which reviews the whole registration and
 * places the order. This stage sends no write of any kind: a selection is not
 * an order, and the one gesture that creates one belongs on the screen that
 * says what it is creating (docs/DESIGN.md §44). It still *validates* before
 * handing over — the three refusals `useOrderSelection.place` makes are asked
 * here too, so the review never opens on an order that would be refused.
 *
 * ## The selection outlives the stage
 *
 * `selected` is held by the workspace, not here, so switching to stage ① to
 * check a patient's phone number — or to the Selected panel on a phone —
 * does not discard a half-built order. Nothing is persisted to the server
 * before the review: an abandoned selection leaves no record anywhere, which
 * is what makes abandoning it free.
 *
 * ## The department rail narrows rows; it does not query them
 *
 * `CatalogueQueryDto` has no `departmentId` (B-20), so the rail groups and
 * filters **the rows already fetched** and says so in as many words. Counts
 * are counts of what is loaded. Inventing a server filter here, or paging the
 * whole catalogue to fake one, are the two things §S.9 D-3 rules out.
 */
export function TestSelectionStep({
  selected,
  priority,
  onSelectedChange,
  onPriorityChange,
  onReview,
}: {
  /** The lines chosen so far, owned by the workspace. */
  selected: readonly Selection[];
  priority: OrderPriority;
  onSelectedChange: (next: Selection[]) => void;
  onPriorityChange: (next: OrderPriority) => void;
  /** Open stage ③, which is where the order is placed. */
  onReview: () => void;
}) {
  const [category, setCategory] = useState("all");
  const [panel, setPanel] = useState<Panel>("catalogue");

  const searchRef = useRef<HTMLInputElement | null>(null);
  const baseId = useId();
  const listId = `${baseId}-catalogue`;
  const optionDomId = useCallback((id: string) => `${baseId}-option-${id}`, [baseId]);

  const catalogue = useCatalogueSearch({ pageSize: STAGE_PAGE_SIZE });
  const selection = useOrderSelection({ selected, onChange: onSelectedChange });
  const specimens = useSpecimenPlan({
    tests: selection.chosenTests,
    packages: selection.chosenPackages,
  });

  const { search, debounced, loading, failed, shown, matched, groupedTests, packages } = catalogue;

  /**
   * The rail's entries, from the rows actually loaded.
   *
   * A department with nothing loaded is not listed — it would be a dead end
   * with a count of zero. `groupedTests` has already labelled each one from
   * the departments catalogue, including the retired ones and the real group
   * of tests that name no department at all.
   */
  const categories = useMemo<CategoryEntry[]>(() => {
    const entries: CategoryEntry[] = [{ key: "all", label: "All tests", count: shown }];

    if (packages.length > 0) {
      entries.push({ key: "packages", label: "Packages", count: packages.length });
    }

    for (const group of groupedTests) {
      entries.push({
        key: group.departmentId ?? "none",
        label: group.label,
        count: group.rows.length,
      });
    }

    return entries;
  }, [shown, packages, groupedTests]);

  /**
   * The category in force, resolved during render.
   *
   * A search can empty the department somebody was looking at. Falling back
   * here rather than resetting the state in an effect means there is no
   * render in which the rail highlights a category that is not listed — and
   * clearing the search puts them back where they were.
   */
  const active = categories.some((entry) => entry.key === category) ? category : "all";

  /** The rows on screen, in the order they are drawn. */
  const flattened = useMemo<Choice[]>(() => {
    const asPackages = packages.map((item) => ({ kind: "package" as const, item }));
    const asTests = (rows: readonly OrderableTest[]) =>
      rows.map((item) => ({ kind: "test" as const, item }));

    if (active === "packages") return asPackages;

    if (active === "all") {
      return [...asPackages, ...groupedTests.flatMap((group) => asTests(group.rows))];
    }

    const group = groupedTests.find((candidate) => (candidate.departmentId ?? "none") === active);
    return asTests(group?.rows ?? []);
  }, [active, packages, groupedTests]);

  function focusSearch() {
    searchRef.current?.focus();
  }

  const cursor = useCatalogueCursor({
    flattened,
    chosenIds: selection.chosenIds,
    optionDomId,
    onAdd: (choice) => {
      selection.add(choice);
      // After a click the row — an option, not a button — is not focusable,
      // so focus would land on the body and the arrow keys would stop
      // working.
      focusSearch();
    },
  });

  function onSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (cursor.onKeyDown(event)) return;

    if (event.key === "Escape" && search !== "") {
      event.preventDefault();
      catalogue.setSearch("");
    }
  }

  /** The department a row belongs to, named — "Retired department" included. */
  const departmentName = useMemo(() => {
    const byId = new Map(
      groupedTests.map((group) => [group.departmentId ?? "none", group.label] as const),
    );
    return (id: string | null) => byId.get(id ?? "none") ?? null;
  }, [groupedTests]);

  const unconfigured = specimens.plan.unconfigured;
  /**
   * Why the registration cannot be reviewed yet, or null.
   *
   * The same three refusals `useOrderSelection.place` makes, asked before the
   * review opens rather than when its button is pressed: a review that
   * offers to place an order it will then refuse is worse than a control
   * that says why it is shut (acceptance: validate before navigating).
   */
  const blocked =
    selected.length === 0
      ? "Add at least one test or package."
      : unconfigured.length > 0
        ? `${unconfigured.join(", ")} ${unconfigured.length === 1 ? "has" : "have"} no configured specimen.`
        : selection.badDiscount
          ? "Correct the discount marked below."
          : null;

  const listOpen = !failed && flattened.length > 0;

  /**
   * One panel per viewport below `desktop`, all three from `desktop` up.
   *
   * Both sections stay mounted either way: this is which one is *shown*,
   * never which one exists, so switching costs no refetch and loses no
   * selection.
   */
  const showing = (which: Panel) => (panel === which ? "flex" : "hidden");

  return (
    <div className="flex flex-col gap-lg">
      <SegmentedControl
        label="Which panel to show"
        value={panel}
        segments={[
          { value: "catalogue", label: "Catalogue" },
          { value: "selected", label: "Selected", count: selected.length || undefined },
        ]}
        onChange={setPanel}
        className="desktop:hidden"
      />

      {/* What just happened to the selection. The visible confirmation is the
          row appearing and the total changing, neither of which reaches
          somebody using a screen reader. */}
      <p role="status" aria-live="polite" className="sr-only-label">
        {selection.announcement}
      </p>

      <div className="grid grid-cols-1 gap-lg tablet:grid-cols-[180px_minmax(0,1fr)] desktop:grid-cols-[200px_minmax(0,1fr)_360px]">
        {/* ------------------------------------------------ the departments */}
        <nav
          aria-label="Test categories"
          className={`${showing("catalogue")} flex-col gap-xs desktop:flex`}
        >
          <h2 className="text-label text-ink-secondary">Categories</h2>

          {/* A horizontal strip on a phone, a rail from `tablet` up: a
              vertical list of twelve departments above the catalogue would
              push the rows off a small screen entirely. */}
          <div className="flex gap-xs overflow-x-auto pb-xs tablet:flex-col tablet:overflow-x-visible tablet:pb-0">
            {categories.map((entry) => {
              const selectedCategory = entry.key === active;

              return (
                <button
                  key={entry.key}
                  type="button"
                  aria-current={selectedCategory ? "true" : undefined}
                  onClick={() => setCategory(entry.key)}
                  className={
                    "flex shrink-0 items-baseline justify-between gap-sm rounded-md px-md py-sm text-left text-small transition-colors duration-fast tablet:shrink " +
                    (selectedCategory
                      ? "bg-primary-soft font-semibold text-ink"
                      : "text-ink-secondary hover:bg-surface-subtle hover:text-ink")
                  }
                >
                  <span className="truncate">{entry.label}</span>
                  <span className="text-caption text-ink-muted" data-numeric>
                    {entry.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Said plainly, because the counts are not the laboratory's
              catalogue — they are what this screen has loaded. `GET /tests`
              takes no department parameter (B-20). */}
          <p className="text-caption text-ink-muted">
            Counts cover the {String(shown)} loaded here, not the whole catalogue.
          </p>
        </nav>

        {/* -------------------------------------------------- the catalogue */}
        <section
          aria-labelledby="catalogue-heading"
          className={`${showing("catalogue")} flex-col gap-md desktop:flex`}
        >
          <h2 id="catalogue-heading" className="text-section-title text-ink">
            Add tests and packages
          </h2>

          <SearchInput
            ref={searchRef}
            label="Search the catalogue"
            placeholder="Test or package name or code…"
            autoFocus
            value={search}
            onChange={(event) => catalogue.setSearch(event.target.value)}
            onClear={() => {
              catalogue.setSearch("");
              focusSearch();
            }}
            onKeyDown={onSearchKeyDown}
            // The combobox half of the listbox below: this is what makes the
            // active row *announced* rather than merely coloured.
            role="combobox"
            aria-expanded={listOpen}
            aria-controls={listOpen ? listId : undefined}
            aria-autocomplete="list"
            aria-activedescendant={
              listOpen && cursor.activeId !== null ? optionDomId(cursor.activeId) : undefined
            }
            className="max-w-none"
          />

          <div className="flex flex-wrap items-baseline justify-between gap-x-md gap-y-xs">
            <p className="text-caption text-ink-muted" role="status" aria-live="polite">
              {loading && shown === 0
                ? "Searching the catalogue…"
                : failed
                  ? "The catalogue could not be read."
                  : matched === 0
                    ? "Nothing matches."
                    : matched > shown
                      ? `${String(shown)} of ${String(matched)} loaded — search, or load more.`
                      : matched === 1
                        ? "1 match"
                        : `${String(matched)} matches`}
            </p>

            <p className="text-caption text-ink-muted">
              <kbd className="rounded-sm border border-border bg-surface-subtle px-xs">↑</kbd>{" "}
              <kbd className="rounded-sm border border-border bg-surface-subtle px-xs">↓</kbd> move
              · <kbd className="rounded-sm border border-border bg-surface-subtle px-xs">Enter</kbd>{" "}
              adds ·{" "}
              <kbd className="rounded-sm border border-border bg-surface-subtle px-xs">Esc</kbd>{" "}
              clears
            </p>
          </div>

          {failed ? (
            /* A read that failed is not an empty catalogue, and saying so is
               the difference between retrying and searching again for
               something that was never going to appear. */
            <Alert tone="error" title="The catalogue could not be read">
              <p>
                The test and package lists did not load. Nothing is wrong with what you have
                selected — the order can still be placed once the catalogue comes back.
              </p>
              <Button
                type="button"
                size="sm"
                className="mt-sm"
                icon={<RotateCcw aria-hidden="true" className="size-4" />}
                onClick={catalogue.retry}
              >
                Try again
              </Button>
            </Alert>
          ) : loading && shown === 0 ? (
            <SkeletonRegion
              label="Searching the catalogue"
              className="overflow-hidden rounded-xl border border-border bg-surface"
            >
              {Array.from({ length: 7 }, (_, index) => (
                <div
                  key={index}
                  className="flex items-center gap-lg border-b border-border px-lg py-md last:border-b-0"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-xs">
                    <Skeleton className="h-4 max-w-[55%]" />
                    <Skeleton className="h-3 max-w-[75%]" />
                  </div>
                  <Skeleton className="h-4 w-20" />
                </div>
              ))}
            </SkeletonRegion>
          ) : flattened.length === 0 ? (
            <Surface level="outline" className="px-xl py-xxl text-center">
              <p className="text-body text-ink">
                {debounced === ""
                  ? active === "all"
                    ? "No active tests or packages are configured yet."
                    : "Nothing loaded in this category."
                  : `Nothing in ${active === "all" ? "the catalogue" : "this category"} matches “${debounced}”.`}
              </p>
              <p className="mt-xs text-small text-ink-secondary">
                {debounced === "" && active === "all"
                  ? "Add them under Master data → Tests before taking orders."
                  : "Try part of the name, the test code, or another category."}
              </p>
              {active === "all" ? null : (
                <Button
                  type="button"
                  size="sm"
                  className="mt-md"
                  onClick={() => setCategory("all")}
                >
                  Show all tests
                </Button>
              )}
            </Surface>
          ) : (
            <>
              <div
                id={listId}
                role="listbox"
                aria-label="Tests and packages"
                aria-multiselectable
                aria-busy={catalogue.loadingMore || undefined}
                className="max-h-[58vh] overflow-y-auto rounded-xl border border-border bg-surface"
              >
                {flattened.map((choice) => {
                  const already = selection.chosenIds.has(choice.item.id);
                  const isActive = choice.item.id === cursor.activeId;
                  const meta =
                    choice.kind === "test"
                      ? testMeta(choice.item, departmentName, specimens.label)
                      : ["Package"];

                  return (
                    <div
                      key={choice.item.id}
                      id={optionDomId(choice.item.id)}
                      role="option"
                      aria-selected={already}
                      aria-disabled={already || undefined}
                      onClick={already ? undefined : () => cursor.pick(choice)}
                      className={
                        "flex items-center gap-md border-b border-border px-lg py-sm transition-colors duration-fast last:border-b-0 " +
                        (already
                          ? "cursor-not-allowed text-ink-disabled"
                          : isActive
                            ? "cursor-pointer bg-primary-soft text-ink"
                            : "cursor-pointer text-ink hover:bg-surface-subtle")
                      }
                    >
                      <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
                        <span className="truncate text-body">{choice.item.name}</span>
                        {/* Code, department, specimen and discipline on one
                            quiet line: the four things that tell two
                            similarly-named assays apart. */}
                        <span className="truncate text-caption text-ink-muted">
                          <span className="font-mono">{choice.item.code}</span>
                          {meta.map((part) => ` · ${part}`).join("")}
                        </span>
                      </div>

                      <span className="shrink-0 text-body" data-numeric>
                        {formatMoney(choice.item.price)}
                      </span>

                      <span className="flex w-13 shrink-0 items-center justify-end gap-xs text-caption text-ink-muted">
                        {already ? (
                          <>
                            <Check aria-hidden="true" className="size-3" />
                            Added
                          </>
                        ) : (
                          <>
                            <Plus aria-hidden="true" className="size-3" />
                            Add
                          </>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* One more page, on request. Never the whole catalogue. */}
              {catalogue.hasMore ? (
                <div>
                  <Button
                    type="button"
                    size="sm"
                    loading={catalogue.loadingMore}
                    loadingLabel="Loading…"
                    onClick={catalogue.loadMore}
                  >
                    Load more
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </section>

        {/* --------------------------------------------------- the selection */}
        <section
          aria-labelledby="selected-heading"
          className={`${showing("selected")} flex-col gap-md tablet:col-span-2 desktop:col-span-1 desktop:flex`}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-md">
            <h2 id="selected-heading" className="text-section-title text-ink">
              Selected
              {selected.length === 0 ? "" : ` (${String(selected.length)})`}
            </h2>

            {/* Only once there is more than one line to clear: a single row
                has its own remove button two centimetres away. */}
            {selected.length > 1 ? (
              <Button type="button" variant="ghost" size="sm" onClick={selection.clearAll}>
                Clear all
              </Button>
            ) : null}
          </div>

          {selection.error === null ? null : <Alert tone="error">{selection.error}</Alert>}

          {selected.length === 0 ? (
            <Surface level="outline" className="px-lg py-xxl text-center">
              <p className="text-body text-ink-secondary">
                Nothing selected yet. Search the catalogue and add what the patient needs.
              </p>
            </Surface>
          ) : (
            /* Named, because the column holds three lists — the chosen
               lines, the money and the tubes — and "list" alone does not
               say which one a screen reader has landed in. */
            <Surface level="outline" as="ul" aria-label="Selected lines" className="flex flex-col">
              {selected.map((row) => {
                const problem = discountProblem(row);
                const discounted = row.discount.trim() !== "" && problem === null;
                /* Exact, in integer paise — the same sanctioned arithmetic
                   as the running total, never a parse to `number`. */
                const net = discounted ? subtractMoney(row.item.price, row.discount.trim()) : null;
                const messageId = `${baseId}-discount-${row.item.id}`;

                return (
                  <li
                    key={row.item.id}
                    className="flex flex-col gap-xs border-b border-border px-lg py-md last:border-b-0"
                  >
                    <div className="flex items-start gap-sm">
                      <div className="min-w-0 flex-1">
                        <p className="text-body text-ink">{row.item.name}</p>
                        <p className="flex items-center gap-xs text-caption text-ink-muted">
                          <span className="font-mono">{row.item.code}</span>
                          {/* A package is one charge, and its tests are the
                              server's zero-priced lines — never counted here
                              as separately billable. */}
                          {row.kind === "package" ? (
                            <span className="rounded-pill bg-status-neutral-bg px-xs text-status-neutral-fg">
                              package
                            </span>
                          ) : null}
                        </p>
                      </div>

                      <span
                        className={
                          net === null
                            ? "text-body text-ink"
                            : "text-caption text-ink-muted line-through"
                        }
                        data-numeric
                      >
                        {formatMoney(row.item.price)}
                      </span>
                      {net === null ? null : (
                        <span className="text-body text-ink" data-numeric>
                          {formatMoney(net)}
                        </span>
                      )}

                      <IconButton
                        label={`Remove ${row.item.name}`}
                        size="sm"
                        icon={<X aria-hidden="true" className="size-4" />}
                        onClick={() => selection.remove(row.item.id)}
                      />
                    </div>

                    <label className="flex items-center gap-xs">
                      <span className="text-caption text-ink-muted">Discount</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Discount on ${row.item.name}`}
                        aria-invalid={problem === null ? undefined : true}
                        aria-describedby={problem === null ? undefined : messageId}
                        value={row.discount}
                        onChange={(event) => selection.setDiscount(row.item.id, event.target.value)}
                        placeholder="0.00"
                        className={`h-8 w-22.5 rounded-md border bg-surface px-sm text-small text-ink ${controlBorder(problem !== null)}`}
                        data-numeric
                      />
                    </label>

                    {/* The server's own two rules, said before the order is
                        sent rather than reported as a 400 afterwards. */}
                    {problem === null ? null : (
                      <p id={messageId} role="alert" className="text-caption text-error">
                        {problem}
                      </p>
                    )}
                  </li>
                );
              })}
            </Surface>
          )}

          {/* Every figure here is a decimal string from `lib/money.ts`,
              handed to `Intl` untouched. `MoneySummary` has nowhere to put
              arithmetic even if somebody wanted to add some. */}
          <MoneySummary
            caption="Order totals"
            rows={[
              { label: "Subtotal", value: formatMoney(selection.totals.gross) },
              { label: "Discount", value: formatMoney(selection.totals.discount), negative: true },
              { label: "Total", value: formatMoney(selection.totals.net), emphasis: true },
            ]}
          />

          {/* Live, and the reason this column is worth its width: the tubes
              change as tests are added, and this is the last moment the
              patient can be told how many there will be. */}
          <SpecimenRequirements
            plan={specimens.plan}
            pending={specimens.pending}
            unreadable={specimens.unreadable}
            label={specimens.label}
          />

          <div className="w-[200px]">
            <SelectField
              label="Priority"
              value={priority}
              onChange={(event) => onPriorityChange(event.target.value as OrderPriority)}
            >
              {ORDER_PRIORITIES.map((value) => (
                <option key={value} value={value}>
                  {PRIORITY_LABEL[value]}
                </option>
              ))}
            </SelectField>
          </div>

          <div className="flex flex-col gap-xs">
            <Button
              type="button"
              variant="primary"
              size="lg"
              disabled={blocked !== null}
              icon={<ArrowRight aria-hidden="true" className="size-4" />}
              onClick={onReview}
            >
              Review Registration
            </Button>

            {/* Why the action is shut, where the action is. A disabled
                control that does not say what it is waiting for is a dead
                end (docs/DESIGN.md §48). */}
            <p className="text-caption text-ink-muted">
              {blocked ?? "Nothing is ordered or billed until you place the order."}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

/**
 * A test row's quiet line: department, specimen and — where it is not the
 * ordinary case — the discipline it reports in.
 *
 * The specimen is the point. `specimenRequirement` is the only thing that
 * reads `requires_specimen` and `sample_type_id` together, and all three of
 * its answers are said out loud here: the tube, "No specimen" for a test
 * configured as needing none, and "Specimen not configured" for one that
 * needs a tube nobody has named — which cannot be ordered at all.
 */
function testMeta(
  test: OrderableTest,
  departmentName: (id: string | null) => string | null,
  label: (id: string | null) => string | null,
): string[] {
  const parts: string[] = [];

  const department = departmentName(test.departmentId);
  if (department !== null) parts.push(department);

  const requirement = specimenRequirement(test);
  parts.push(
    requirement === "none-needed"
      ? "No specimen"
      : requirement === "unconfigured"
        ? "Specimen not configured"
        : (label(test.sampleTypeId) ?? "Specimen type not listed"),
  );

  // Only where it is worth saying: every laboratory's catalogue is mostly
  // quantitative, and repeating the word on every row is noise.
  if (test.resultType !== "QUANTITATIVE") parts.push(RESULT_TYPE_LABEL[test.resultType]);

  return parts;
}
