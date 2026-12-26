"use client";

import { useCallback, useId, useMemo, useRef, useState } from "react";
import { Check, Plus, RotateCcw, X } from "lucide-react";

import { formatMoney, subtractMoney } from "@/lib/money";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { controlBorder, SelectField } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { MoneySummary } from "@/components/ui/money-summary";
import { SearchInput } from "@/components/ui/search-input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { StickyBar } from "@/components/ui/sticky-bar";
import { Surface } from "@/components/ui/surface";
import { patientName } from "@/features/patients/types";
import type { Patient, Visit } from "@/features/patients/types";
import { SpecimenPlanPanel } from "./specimen-plan";
import { useCatalogueCursor } from "./use-catalogue-cursor";
import { useCatalogueSearch } from "./use-catalogue-search";
import { discountProblem, useOrderSelection } from "./use-order-selection";
import type { Choice, Selection } from "./use-order-selection";
import { useSpecimenPlan } from "./use-specimen-plan";
import { ORDER_PRIORITIES, PRIORITY_LABEL } from "./types";
import type { Order, Orderable, OrderPriority } from "./types";

/** Which half of the screen a narrow viewport is showing. */
type Panel = "catalogue" | "selected";

/**
 * Assemble and place an order — docs/DESIGN.md §30.
 *
 * The layout the design asks for: who it is for, a fast search, what has been
 * chosen, and a total that is never in doubt. Search results and the
 * selection sit side by side so adding a test does not scroll the total off
 * the screen.
 *
 * ## What this file is now, and what it is not
 *
 * It is the **layout** of `/visits/[visitId]/order`. Everything an order
 * *is* moved out when the registration workspace grew a three-column
 * selection stage of its own, because the two screens must behave
 * identically where it matters and look nothing alike where it does not:
 *
 * - `useCatalogueSearch` — one debounced query over both catalogues, a reply
 *   that knows which query it answers, and a failure recorded against it.
 * - `useOrderSelection` — the lines, the discounts, the exact running total
 *   and the single `POST /api/v1/orders`.
 * - `useCatalogueCursor` — `↓` `↑` `Enter` over the listbox, by row id.
 * - `useSpecimenPlan` — which tubes the order will need, before it exists.
 *
 * Nothing about the request this screen sends differs from the workspace's
 * (R-1, acceptance 1), because neither screen writes that request: the hook
 * does.
 *
 * ## The running total is exact
 *
 * The server totals an order in PostgreSQL, in NUMERIC. The preview in
 * `useOrderSelection` is the one place the browser has to add money up
 * itself, and it does so in integer paise through `bigint` (see
 * `lib/money.ts`) — never in a JavaScript number, which cannot represent 0.1
 * (docs/DATABASE.md §2). The per-line figure below uses `subtractMoney` for
 * the same reason. The figure shown here and the figure the server stores are
 * arrived at independently and must agree exactly.
 *
 * ## Keyboard
 *
 * The catalogue is a real listbox, and the search box is its combobox:
 * `↓` and `↑` move the active option, `Enter` adds it, `Esc` clears the
 * search, and focus never leaves the box — including after a row is added
 * with the mouse, which otherwise drops focus on the body and leaves the
 * arrow keys dead. A receptionist ordering a six-test panel should not touch
 * the mouse once (docs/UI_IMPLEMENTATION_PLAN.md §G.5). The three properties
 * that make that true rather than decorative are documented on
 * `useCatalogueCursor`.
 *
 * ## It says what it is doing
 *
 * A catalogue read that failed used to clear both lists, rendering "No tests
 * match" — so an unreachable server and an empty laboratory looked
 * identical, and the only recovery offered was to search again. There are
 * now four distinct states: searching, unreadable (with a retry), nothing
 * matched, and matched — and the matched state says how many of the matches
 * it is showing, because it only ever shows the first page.
 *
 * ## The identity band is optional
 *
 * This screen has nothing else pinning who the order is for while the
 * catalogue scrolls, so it keeps the sticky "Ordering for" band. The
 * registration workspace pins the same patient, visit and money at the
 * bottom of the page and passes `showIdentityBand={false}`; nothing else
 * about the component changes.
 */
export function OrderBuilder({
  patient,
  visit,
  onPlaced,
  showIdentityBand = true,
}: {
  patient: Patient;
  visit: Visit;
  onPlaced: (order: Order) => void;
  /** Hide the sticky patient/total band — the caller already shows it. */
  showIdentityBand?: boolean;
}) {
  const [selected, setSelected] = useState<Selection[]>([]);
  const [priority, setPriority] = useState<OrderPriority>("ROUTINE");
  /** Which panel a narrow viewport shows. Ignored from `desktop` up. */
  const [panel, setPanel] = useState<Panel>("catalogue");

  const searchRef = useRef<HTMLInputElement | null>(null);
  const baseId = useId();
  const listId = `${baseId}-catalogue`;
  const optionDomId = useCallback((id: string) => `${baseId}-option-${id}`, [baseId]);

  const catalogue = useCatalogueSearch();
  const selection = useOrderSelection({ selected, onChange: setSelected });
  const specimens = useSpecimenPlan({
    tests: selection.chosenTests,
    packages: selection.chosenPackages,
  });

  /**
   * Destructured because the JSX below reads each of these several times,
   * and `catalogue.loading` repeated eleven times reads worse than the state
   * it replaced. The actions stay qualified, so it is always clear which
   * hook a write goes to.
   */
  const { search, debounced, loading, failed, shown, matched, groupedTests, packages } = catalogue;
  const { chosenIds, totals, announcement, saving, error, badDiscount } = selection;

  function focusSearch() {
    searchRef.current?.focus();
  }

  /**
   * Packages first, then tests — the order they are rendered in, so the
   * keyboard cursor and the eye agree. The tests follow their **grouped**
   * order for the same reason: grouping them for the eye and leaving the
   * cursor on the flat list would move the highlight somewhere nobody is
   * looking.
   */
  const flattened = useMemo<Choice[]>(
    () => [
      ...packages.map((item) => ({ kind: "package" as const, item })),
      ...groupedTests.flatMap((group) =>
        group.rows.map((item) => ({ kind: "test" as const, item })),
      ),
    ],
    [packages, groupedTests],
  );

  const cursor = useCatalogueCursor({
    flattened,
    chosenIds,
    optionDomId,
    onAdd: (choice) => {
      selection.add(choice);
      // After a click the row — an option, not a button — is not focusable,
      // so focus would land on the body and the arrow keys would stop
      // working.
      focusSearch();
    },
  });

  const activeId = cursor.activeId;

  function onSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (cursor.onKeyDown(event)) return;

    if (event.key === "Escape" && search !== "") {
      // Only when there is something to clear: otherwise this would swallow
      // the key from whatever opened this screen.
      event.preventDefault();
      catalogue.setSearch("");
    }
  }

  /** Chosen tests that need a specimen type nobody has configured. */
  const unconfigured = specimens.plan.unconfigured;

  async function place() {
    const order = await selection.place({ visitId: visit.id, priority, unconfigured });
    if (order) onPlaced(order);
  }

  /** Whether the listbox itself is on screen, which the combobox declares. */
  const listOpen = !failed && shown > 0;

  /**
   * One panel per viewport below `desktop`, both from `desktop` up.
   *
   * Stacking them put the selection, the total and `Place order` below the
   * whole catalogue on a phone — so the figure the design pins at the top
   * was the only thing a receptionist could see of their own order. Both
   * sections stay mounted either way: this is which one is *shown*, never
   * which one exists, so nothing is remounted or refetched by a switch.
   */
  const panelClass = (which: Panel) =>
    `${panel === which ? "flex" : "hidden"} flex-col gap-md desktop:flex`;

  return (
    <div className="flex flex-col gap-xl">
      {/* Who this is for, pinned. Assembling an order is the longest single
          interaction in the product, and the identity must not scroll away
          while it happens (docs/DESIGN.md §30) — unless the caller already
          pins it elsewhere, which the registration workspace does. */}
      {showIdentityBand ? (
        <StickyBar
          level="band"
          className="flex flex-wrap items-center justify-between gap-md px-xl py-md"
        >
          <div className="min-w-0">
            <p className="text-caption text-ink-muted">Ordering for</p>
            <p className="text-card-title text-ink">{patientName(patient)}</p>
            <p className="mt-xs text-small text-ink-secondary">
              <span className="font-mono">{patient.patientCode}</span>
              {" · visit "}
              <span className="font-mono">{visit.visitNumber}</span>
              {visit.branch ? ` · ${visit.branch.name}` : ""}
            </p>
          </div>

          <div className="text-right">
            <p className="text-caption text-ink-muted">Running total</p>
            <p className="text-section-title text-ink" data-numeric>
              {formatMoney(totals.net)}
            </p>
            <p className="text-caption text-ink-muted">
              {selected.length === 1 ? "1 item" : `${String(selected.length)} items`}
            </p>
          </div>
        </StickyBar>
      ) : null}

      {/* The two panels are side by side from `desktop` up, so this is the
          narrow-viewport switch and nothing else. */}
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
        {announcement}
      </p>

      <div className="grid grid-cols-1 gap-xl desktop:grid-cols-2">
        <section aria-labelledby="catalogue-heading" className={panelClass("catalogue")}>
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
              listOpen && activeId !== null ? optionDomId(activeId) : undefined
            }
            className="max-w-none"
          />

          <div className="flex flex-wrap items-baseline justify-between gap-x-md gap-y-xs">
            {/* Announced as well as drawn: somebody typing a search gets the
                count rather than silence. */}
            <p className="text-caption text-ink-muted" role="status" aria-live="polite">
              {loading
                ? "Searching the catalogue…"
                : failed
                  ? "The catalogue could not be read."
                  : matched === 0
                    ? "Nothing matches."
                    : matched > shown
                      ? `Showing the first ${String(shown)} of ${String(matched)} matches — narrow the search to reach the rest.`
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
                selected — the case can still be created once the catalogue comes back.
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
              {Array.from({ length: 6 }, (_, index) => (
                <div
                  key={index}
                  className="flex items-center gap-lg border-b border-border px-lg py-md last:border-b-0"
                >
                  <Skeleton className="h-4 max-w-[45%] flex-1" />
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="h-4 w-20" />
                </div>
              ))}
            </SkeletonRegion>
          ) : shown === 0 ? (
            /* Says what is happening and offers the way out of it
               (docs/DESIGN.md §48). */
            <Surface level="outline" className="px-xxl py-huge text-center">
              <p className="text-body text-ink">
                {debounced === ""
                  ? "No active tests or packages are configured yet."
                  : `Nothing in the catalogue matches “${debounced}”.`}
              </p>
              <p className="mt-xs text-small text-ink-secondary">
                {debounced === ""
                  ? "Add them under Master data → Tests before creating a case."
                  : "Try part of the name, or the test code."}
              </p>
              {debounced === "" ? null : (
                <Button
                  type="button"
                  size="sm"
                  className="mt-md"
                  onClick={() => {
                    catalogue.setSearch("");
                    focusSearch();
                  }}
                >
                  Clear the search
                </Button>
              )}
            </Surface>
          ) : (
            /* One listbox over both catalogues, grouped — never filtered: the
               rows are the ones already fetched, labelled from the
               departments catalogue (§S.9 D-3). A category filter would need
               a parameter `GET /tests` does not accept.

               Bounded height, so the selection column stays beside the
               catalogue rather than being pushed below it. */
            <div
              id={listId}
              role="listbox"
              aria-label="Tests and packages"
              aria-multiselectable
              aria-busy={loading || undefined}
              className="isolate max-h-[60vh] overflow-y-auto rounded-xl border border-border bg-surface"
            >
              {packages.length > 0 ? (
                <CatalogueGroup
                  title="Packages"
                  headingId={`${baseId}-group-packages`}
                  rows={packages}
                  chosen={chosenIds}
                  activeId={activeId}
                  domId={optionDomId}
                  onAdd={(item) => cursor.pick({ kind: "package", item })}
                />
              ) : null}

              {groupedTests.map((group) => (
                <CatalogueGroup
                  key={group.departmentId ?? "none"}
                  title={group.label}
                  headingId={`${baseId}-group-${group.departmentId ?? "none"}`}
                  rows={group.rows}
                  chosen={chosenIds}
                  activeId={activeId}
                  domId={optionDomId}
                  onAdd={(item) => cursor.pick({ kind: "test", item })}
                />
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="selected-heading" className={panelClass("selected")}>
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

          {error ? <Alert tone="error">{error}</Alert> : null}

          {selected.length === 0 ? (
            <Surface level="outline" className="px-xxl py-huge text-center">
              <p className="text-body text-ink-secondary">
                Nothing selected yet. Search the catalogue and add what the patient needs.
              </p>
            </Surface>
          ) : (
            <Surface level="outline" as="ul" className="flex flex-col">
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
                    <div className="flex flex-wrap items-center gap-md">
                      <div className="min-w-0 flex-1">
                        <p className="text-body text-ink">{row.item.name}</p>
                        <p className="flex items-center gap-xs text-caption text-ink-muted">
                          <span className="font-mono">{row.item.code}</span>
                          {row.kind === "package" ? (
                            <span className="rounded-pill bg-status-neutral-bg px-xs text-status-neutral-fg">
                              package
                            </span>
                          ) : null}
                        </p>
                      </div>

                      {/* The price, and what the line actually comes to once
                          a discount is on it — the figure somebody reads
                          back to the patient. */}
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

                      <label className="flex items-center gap-xs">
                        <span className="text-caption text-ink-muted">Discount</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          aria-label={`Discount on ${row.item.name}`}
                          aria-invalid={problem === null ? undefined : true}
                          aria-describedby={problem === null ? undefined : messageId}
                          value={row.discount}
                          onChange={(event) =>
                            selection.setDiscount(row.item.id, event.target.value)
                          }
                          placeholder="0.00"
                          className={`h-8 w-22.5 rounded-md border bg-surface px-sm text-small text-ink ${controlBorder(problem !== null)}`}
                          data-numeric
                        />
                      </label>

                      <IconButton
                        label={`Remove ${row.item.name}`}
                        size="sm"
                        icon={<X aria-hidden="true" className="size-4" />}
                        onClick={() => selection.remove(row.item.id)}
                      />
                    </div>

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

          {/* Which tubes this order will need, before it is placed — the
              last moment a receptionist can still ask the patient
              (§R.2 A-9). It renders nothing until something is chosen. */}
          {selected.length === 0 ? null : (
            <SpecimenPlanPanel
              plan={specimens.plan}
              pending={specimens.pending}
              unreadable={specimens.unreadable}
              label={specimens.label}
            />
          )}

          {/* Every figure here is a decimal string from `lib/money.ts`,
              handed to `Intl` untouched. `MoneySummary` has nowhere to put
              arithmetic even if somebody wanted to add some. */}
          <MoneySummary
            caption="Case totals"
            rows={[
              { label: "Subtotal", value: formatMoney(totals.gross) },
              { label: "Discount", value: formatMoney(totals.discount), negative: true },
              { label: "Total", value: formatMoney(totals.net), emphasis: true },
            ]}
          />

          <div className="flex flex-wrap items-end justify-between gap-md">
            <div className="w-[200px]">
              <SelectField
                label="Priority"
                value={priority}
                onChange={(event) => setPriority(event.target.value as OrderPriority)}
              >
                {ORDER_PRIORITIES.map((value) => (
                  <option key={value} value={value}>
                    {PRIORITY_LABEL[value]}
                  </option>
                ))}
              </SelectField>
            </div>

            {/* Disabled while in flight — docs/DESIGN.md §80. */}
            <Button
              type="button"
              variant="primary"
              size="lg"
              loading={saving}
              loadingLabel="Creating the case…"
              disabled={selected.length === 0 || unconfigured.length > 0 || badDiscount}
              onClick={() => void place()}
            >
              Create case
            </Button>
          </div>
        </section>
      </div>
    </div>
  );
}

/**
 * One titled group of catalogue options, inside the shared listbox.
 *
 * Generic over the row so a department group keeps the test's own shape all
 * the way to `onAdd` — the specimen plan reads `sampleTypeId` off it, and a
 * widened parameter here would need a cast there.
 *
 * The rows are `option`s rather than `button`s because the whole list is one
 * listbox with one active descendant. That is also why an already-added row
 * is `aria-selected` rather than `disabled`: in a multi-selectable listbox
 * "selected" is exactly what being in the order means, and it is announced,
 * which `disabled` and a grey text colour were not.
 */
function CatalogueGroup<T extends Orderable>({
  title,
  headingId,
  rows,
  chosen,
  activeId,
  domId,
  onAdd,
}: {
  title: string;
  headingId: string;
  rows: readonly T[];
  chosen: ReadonlySet<string>;
  /** The option the keyboard is on, if it is in this group. */
  activeId: string | null;
  domId: (id: string) => string;
  onAdd: (item: T) => void;
}) {
  return (
    <div
      role="group"
      aria-labelledby={headingId}
      className="border-b border-border last:border-b-0"
    >
      {/* Sticky, so scrolling a long result list never leaves rows under a
          heading that has gone. The count says how many are in the group
          without needing it expanded or filtered. */}
      <p
        id={headingId}
        className="sticky top-0 z-10 flex items-baseline justify-between gap-md border-b border-border bg-table-header px-lg py-xs text-caption font-semibold text-ink-secondary"
      >
        <span>{title}</span>
        <span data-numeric>{rows.length}</span>
      </p>

      {rows.map((row) => {
        const already = chosen.has(row.id);
        const active = row.id === activeId;

        return (
          <div
            key={row.id}
            id={domId(row.id)}
            role="option"
            aria-selected={already}
            aria-disabled={already || undefined}
            onClick={already ? undefined : () => onAdd(row)}
            className={
              "flex items-center gap-md border-b border-border px-lg py-sm transition-colors duration-fast last:border-b-0 " +
              (already
                ? "cursor-not-allowed text-ink-disabled"
                : active
                  ? "cursor-pointer bg-primary-soft text-ink"
                  : "cursor-pointer text-ink hover:bg-surface-subtle")
            }
          >
            <span className="min-w-0 flex-1 truncate text-body">{row.name}</span>
            <span className="font-mono text-caption text-ink-muted">{row.code}</span>
            <span className="text-body" data-numeric>
              {formatMoney(row.price)}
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
  );
}
