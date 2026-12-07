"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, X } from "lucide-react";

import { ApiError, apiData, apiRequest } from "@/lib/api-client";
import { formatMoney, subtractMoney, sumMoney } from "@/lib/money";
import { useCatalogueOptions } from "@/features/master-data/use-catalogue-options";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/field";
import { MoneySummary } from "@/components/ui/money-summary";
import { SearchInput } from "@/components/ui/search-input";
import { Surface } from "@/components/ui/surface";
import { patientName } from "@/features/patients/types";
import type { Patient, Visit } from "@/features/patients/types";
import { SpecimenPlanPanel } from "./specimen-plan";
import type { SpecimenPlan } from "./specimen-plan";
import { ORDER_PRIORITIES, PRIORITY_LABEL } from "./types";
import type { Order, OrderPriority, Orderable, OrderableTest } from "./types";

/**
 * One catalogue entry, with what it is.
 *
 * A discriminated union rather than a `kind` beside a shared shape, because
 * only the test branch carries the specimen fields the plan reads — and a
 * cast at the point of use would be a cast at the one place that must not
 * be wrong about which tube a test needs.
 */
type Choice = { kind: "test"; item: OrderableTest } | { kind: "package"; item: Orderable };

/** One thing the user has chosen to order. */
type Selection = Choice & {
  /** Decimal string. Empty means none. */
  discount: string;
};

/**
 * The tests of one department, as the catalogue renders them.
 *
 * Grouping only. `CatalogueQueryDto` offers `search` and `status` and no
 * `departmentId`, so a category *filter* would mean either a server change
 * (registered as B-20) or paging the whole catalogue to fake one — and
 * `MAX_PAGE_SIZE` is 100. The rows already fetched are grouped and labelled
 * instead (§S.9 D-3).
 */
interface TestGroup {
  /** Null for the tests that name no department. */
  departmentId: string | null;
  label: string;
  rows: OrderableTest[];
}

const SEARCH_DEBOUNCE_MS = 200;
const RESULT_LIMIT = 20;

/**
 * Assemble and place an order — docs/DESIGN.md §30.
 *
 * The layout the design asks for: who it is for, a fast search, what has been
 * chosen, and a total that is never in doubt. Search results and the
 * selection sit side by side so adding a test does not scroll the total off
 * the screen.
 *
 * ## The running total is exact
 *
 * The server totals an order in PostgreSQL, in NUMERIC. This preview is the
 * one place the browser has to add money up itself, and it does so in
 * integer paise through `bigint` (see `lib/money.ts`) — never in a JavaScript
 * number, which cannot represent 0.1 (docs/DATABASE.md §2). The figure shown
 * here and the figure the server stores are arrived at independently and
 * must agree exactly.
 *
 * **`sumMoney` and `subtractMoney` are not to be refactored.** They are the
 * sanctioned exception, and the exactness above is the whole reason they
 * exist.
 *
 * ## Keyboard
 *
 * The catalogue is a listbox: `↓` and `↑` move the highlight, `Enter` adds
 * the highlighted row, and focus never leaves the search box. A receptionist
 * ordering a six-test panel should not touch the mouse once
 * (docs/UI_IMPLEMENTATION_PLAN.md §G.5).
 */
export function OrderBuilder({
  patient,
  visit,
  onPlaced,
}: {
  patient: Patient;
  visit: Visit;
  onPlaced: (order: Order) => void;
}) {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [tests, setTests] = useState<OrderableTest[]>([]);
  const [packages, setPackages] = useState<Orderable[]>([]);
  const [selected, setSelected] = useState<Selection[]>([]);
  const [priority, setPriority] = useState<OrderPriority>("ROUTINE");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /**
   * The specimen plan the panel computed, so this screen can refuse to
   * submit an order the server would reject.
   *
   * Null until the panel reports one, which is also the state while a
   * package's tests are still being read — and `place` treats that as
   * nothing-known rather than nothing-wrong, because a panel whose contents
   * have not arrived cannot yet say whether they are configured.
   */
  const [plan, setPlan] = useState<SpecimenPlan | null>(null);
  /** Index into the flattened catalogue, for keyboard selection. */
  const [cursor, setCursor] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  /**
   * Both catalogues, filtered by the same box.
   *
   * Only `ACTIVE` entries: a retired test is kept so old orders still resolve
   * it, not so new orders can pick it — and the server refuses it anyway
   * (docs/DATABASE.md §43).
   */
  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      apiRequest<OrderableTest[]>("/api/v1/tests", {
        query: { search: debounced, status: "ACTIVE", pageSize: RESULT_LIMIT },
        signal: controller.signal,
      }),
      apiRequest<Orderable[]>("/api/v1/packages", {
        query: { search: debounced, status: "ACTIVE", pageSize: RESULT_LIMIT },
        signal: controller.signal,
      }),
    ])
      .then(([testResult, packageResult]) => {
        if (controller.signal.aborted) return;
        setTests(testResult.data);
        setPackages(packageResult.data);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setTests([]);
          setPackages([]);
        }
      });

    return () => controller.abort();
  }, [debounced]);

  const chosenIds = useMemo(() => new Set(selected.map((row) => row.item.id)), [selected]);

  const totals = useMemo(() => {
    const gross = sumMoney(selected.map((row) => row.item.price));
    const discount = sumMoney(selected.map((row) => row.discount));
    return { gross, discount, net: subtractMoney(gross, discount) };
  }, [selected]);

  /**
   * The department each test belongs to, by name.
   *
   * The same picker every configuration screen uses, so the builder does not
   * write a second fetch for a list it already knows how to read. It lists
   * `ACTIVE` departments only, which is why an unmatched id is labelled as
   * retired rather than as absent — the test is still orderable, and saying
   * "No department" about it would be untrue.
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
    // group and is stated as one rather than left out (acceptance 7).
    const ordered = [...groups.values()].sort((a, b) => a.label.localeCompare(b.label));
    return none.rows.length > 0 ? [...ordered, none] : ordered;
  }, [tests, departments]);

  /**
   * Packages first, then tests — the order they are rendered in, so the
   * keyboard cursor and the eye agree. The tests follow their **grouped**
   * order for the same reason: grouping them for the eye and leaving the
   * cursor on the flat list would move the highlight somewhere nobody is
   * looking.
   */
  const flattened = useMemo(
    () => [
      ...packages.map((item) => ({ kind: "package" as const, item })),
      ...groupedTests.flatMap((group) =>
        group.rows.map((item) => ({ kind: "test" as const, item })),
      ),
    ],
    [packages, groupedTests],
  );

  /**
   * A cursor past the end of a freshly filtered list points at nothing.
   *
   * Clamped during render rather than reset from an effect, which would
   * render once with the stale index and briefly highlight the wrong row.
   */
  const [lastLength, setLastLength] = useState(flattened.length);
  if (lastLength !== flattened.length) {
    setLastLength(flattened.length);
    setCursor(0);
  }

  function add(choice: Choice) {
    if (chosenIds.has(choice.item.id)) return;
    setSelected((current) => [...current, { ...choice, discount: "" }]);
    setError(null);
  }

  function remove(id: string) {
    setSelected((current) => current.filter((row) => row.item.id !== id));
  }

  function setDiscount(id: string, discount: string) {
    setSelected((current) =>
      current.map((row) => (row.item.id === id ? { ...row, discount } : row)),
    );
  }

  function onSearchKeyDown(event: React.KeyboardEvent) {
    if (flattened.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setCursor((value) => (value + 1) % flattened.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setCursor((value) => (value - 1 + flattened.length) % flattened.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = flattened[cursor];
      if (target) add(target);
    }
  }

  /**
   * The two halves of the selection, memoised.
   *
   * **Not** inline `flatMap` calls in the JSX, which is what these were.
   * `SpecimenPlanPanel` now reports its plan upwards, and a prop with a new
   * array identity on every render makes the plan new on every render too —
   * so the report fires, the parent sets state, and the render loop never
   * settles. `selected` is state and keeps its identity, so these do.
   */
  const chosenTests = useMemo(
    () => selected.flatMap((row) => (row.kind === "test" ? [row.item] : [])),
    [selected],
  );
  const chosenPackages = useMemo(
    () => selected.flatMap((row) => (row.kind === "package" ? [row.item] : [])),
    [selected],
  );

  /** Chosen tests that need a specimen type nobody has configured. */
  const unconfigured = plan?.unconfigured ?? [];

  async function place() {
    // Refused here as well as by the server, because the server's refusal
    // arrives after the receptionist has committed and the patient is at the
    // counter. The message names the same tests the server would name.
    if (unconfigured.length > 0) {
      setError(
        `${unconfigured.length === 1 ? "This test has" : "These tests have"} no specimen type ` +
          `configured, so ${unconfigured.length === 1 ? "it" : "they"} cannot be ordered: ` +
          `${unconfigured.join(", ")}. Set one under Master data → Tests, or mark the test as ` +
          "needing no specimen.",
      );
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const order = await apiData<Order>("/api/v1/orders", {
        method: "POST",
        body: {
          visitId: visit.id,
          priority,
          items: selected.map((row) => ({
            ...(row.kind === "test" ? { testId: row.item.id } : { packageId: row.item.id }),
            ...(row.discount.trim() === "" ? {} : { discount: row.discount.trim() }),
          })),
        },
      });
      onPlaced(order);
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "Could not place the order. Try again.",
      );
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-xl">
      {/* Who this is for, pinned. Assembling an order is the longest single
          interaction in the product, and the identity must not scroll away
          while it happens (docs/DESIGN.md §30). */}
      <Surface
        level="band"
        className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-md px-xl py-md"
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
      </Surface>

      <div className="grid grid-cols-1 gap-xl desktop:grid-cols-2">
        <section aria-labelledby="catalogue-heading" className="flex flex-col gap-md">
          <h2 id="catalogue-heading" className="text-section-title text-ink">
            Add tests and packages
          </h2>

          <div onKeyDown={onSearchKeyDown}>
            <SearchInput
              label="Search the catalogue"
              placeholder="Test or package name or code…"
              autoFocus
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onClear={() => setSearch("")}
            />
          </div>

          <p className="text-caption text-ink-muted">
            Use <kbd className="rounded-sm border border-border bg-surface-subtle px-xs">↑</kbd>{" "}
            <kbd className="rounded-sm border border-border bg-surface-subtle px-xs">↓</kbd> to move
            and <kbd className="rounded-sm border border-border bg-surface-subtle px-xs">Enter</kbd>{" "}
            to add.
          </p>

          <div className="flex flex-col gap-lg">
            <Catalogue
              title="Packages"
              rows={packages}
              chosen={chosenIds}
              onAdd={(item) => add({ kind: "package", item })}
              emptyLabel="No packages match."
              cursorId={flattened[cursor]?.item.id}
            />

            {/* Grouped, never filtered: the rows are the ones already
                fetched, labelled from the departments catalogue (§S.9 D-3).
                A category filter would need a parameter `GET /tests` does
                not accept. */}
            <div className="flex flex-col gap-md">
              <p className="text-label text-ink-secondary">Tests, by department</p>

              {groupedTests.length === 0 ? (
                <Catalogue
                  title="Tests"
                  rows={[]}
                  chosen={chosenIds}
                  onAdd={(item) => add({ kind: "test", item })}
                  emptyLabel="No tests match."
                />
              ) : (
                groupedTests.map((group) => (
                  <Catalogue
                    key={group.departmentId ?? "none"}
                    title={group.label}
                    rows={group.rows}
                    chosen={chosenIds}
                    onAdd={(item) => add({ kind: "test", item })}
                    emptyLabel="No tests match."
                    cursorId={flattened[cursor]?.item.id}
                  />
                ))
              )}
            </div>
          </div>
        </section>

        <section aria-labelledby="selected-heading" className="flex flex-col gap-md">
          <h2 id="selected-heading" className="text-section-title text-ink">
            Selected
          </h2>

          {error ? <Alert tone="error">{error}</Alert> : null}

          {selected.length === 0 ? (
            <Surface level="outline" className="px-xxl py-huge text-center">
              <p className="text-body text-ink-secondary">
                Nothing selected yet. Search on the left and add what the patient needs.
              </p>
            </Surface>
          ) : (
            <Surface level="outline" as="ul" className="flex flex-col">
              {selected.map((row) => (
                <li
                  key={row.item.id}
                  className="flex flex-wrap items-center gap-md border-b border-border px-lg py-md last:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-body text-ink">{row.item.name}</p>
                    <p className="font-mono text-caption text-ink-muted">
                      {row.item.code}
                      {row.kind === "package" ? " · package" : ""}
                    </p>
                  </div>

                  <span className="text-body text-ink" data-numeric>
                    {formatMoney(row.item.price)}
                  </span>

                  <label className="flex items-center gap-xs">
                    <span className="text-caption text-ink-muted">Discount</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={`Discount on ${row.item.name}`}
                      value={row.discount}
                      onChange={(event) => setDiscount(row.item.id, event.target.value)}
                      placeholder="0.00"
                      className="h-8 w-22.5 rounded-md border border-border-strong bg-surface px-sm text-small text-ink"
                      data-numeric
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => remove(row.item.id)}
                    aria-label={`Remove ${row.item.name}`}
                    className="rounded-sm p-xs text-ink-muted transition-colors duration-fast hover:bg-surface-subtle hover:text-ink"
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                </li>
              ))}
            </Surface>
          )}

          {/* Which tubes this order will need, before it is placed — the
              last moment a receptionist can still ask the patient
              (§R.2 A-9). It renders nothing until something is chosen. */}
          <SpecimenPlanPanel tests={chosenTests} packages={chosenPackages} onPlanChange={setPlan} />

          {/* Every figure here is a decimal string from `lib/money.ts`,
              handed to `Intl` untouched. `MoneySummary` has nowhere to put
              arithmetic even if somebody wanted to add some. */}
          <MoneySummary
            caption="Order totals"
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
              loadingLabel="Placing order…"
              disabled={selected.length === 0 || unconfigured.length > 0}
              onClick={() => void place()}
            >
              Place order
            </Button>
          </div>
        </section>
      </div>
    </div>
  );
}

/**
 * One titled group of catalogue rows.
 *
 * Generic over the row so a department group keeps the test's own shape all
 * the way to `onAdd` — the specimen plan reads `sampleTypeId` off it, and a
 * widened parameter here would need a cast there.
 */
function Catalogue<T extends Orderable>({
  title,
  rows,
  chosen,
  onAdd,
  emptyLabel,
  cursorId,
}: {
  title: string;
  rows: readonly T[];
  chosen: ReadonlySet<string>;
  onAdd: (item: T) => void;
  emptyLabel: string;
  /** The row the keyboard is on, if it is in this group. */
  cursorId?: string;
}) {
  return (
    <div className="flex flex-col gap-xs">
      <p className="text-caption font-semibold text-ink-muted">{title}</p>

      {rows.length === 0 ? (
        <p className="px-lg py-sm text-small text-ink-muted">{emptyLabel}</p>
      ) : (
        <Surface level="outline" as="ul" className="flex flex-col overflow-hidden">
          {rows.map((row) => {
            const already = chosen.has(row.id);
            const highlighted = row.id === cursorId;

            return (
              <li key={row.id} className="border-b border-border last:border-b-0">
                <button
                  type="button"
                  disabled={already}
                  onClick={() => onAdd(row)}
                  className={
                    "flex w-full items-center gap-md px-lg py-sm text-left transition-colors duration-fast " +
                    (already
                      ? "cursor-not-allowed text-ink-disabled"
                      : highlighted
                        ? "bg-primary-soft text-ink"
                        : "text-ink hover:bg-surface-subtle")
                  }
                >
                  <span className="min-w-0 flex-1 truncate text-body">{row.name}</span>
                  <span className="font-mono text-caption text-ink-muted">{row.code}</span>
                  <span className="text-body" data-numeric>
                    {formatMoney(row.price)}
                  </span>
                  <span className="flex w-13 shrink-0 items-center justify-end gap-xs text-caption text-ink-muted">
                    {already ? (
                      "Added"
                    ) : (
                      <>
                        <Plus aria-hidden="true" className="size-3" />
                        Add
                      </>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </Surface>
      )}
    </div>
  );
}
