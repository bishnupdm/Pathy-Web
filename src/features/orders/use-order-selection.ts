"use client";

import { useMemo, useRef, useState } from "react";

import { ApiError, apiData } from "@/lib/api-client";
import { formatMoney, subtractMoney, sumMoney, toMinorUnits } from "@/lib/money";
import type { Order, OrderPriority, Orderable, OrderableTest } from "./types";

/**
 * One catalogue entry, with what it is.
 *
 * A discriminated union rather than a `kind` beside a shared shape, because
 * only the test branch carries the specimen fields the plan reads — and a
 * cast at the point of use would be a cast at the one place that must not
 * be wrong about which tube a test needs.
 */
export type Choice = { kind: "test"; item: OrderableTest } | { kind: "package"; item: Orderable };

/** One thing the user has chosen to order. */
export type Selection = Choice & {
  /** Decimal string. Empty means none. */
  discount: string;
};

/**
 * `OrderItemDto.discount` on the server, character for character.
 *
 * Mirrored rather than imported because the browser has no access to the
 * DTO, and duplicated deliberately: the alternative is a receptionist
 * discovering a typo in a discount from a 400 after they have committed in
 * front of the patient. The server is still the authority — this only moves
 * the same refusal earlier.
 */
export const AMOUNT_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;

/**
 * What is wrong with a line's discount, in the words of the rule refusing
 * it, or null when nothing is.
 *
 * Both checks are the server's own: the pattern is `OrderItemDto`'s, and
 * "a discount cannot exceed the price of the line it applies to" is a CHECK
 * constraint (`OrdersService.setItemDiscount` reports it). The comparison is
 * in integer paise through `bigint`, the same sanctioned exception the
 * payment drawer's balance check uses — never a parse to `number`
 * (docs/DATABASE.md §2).
 */
export function discountProblem(row: Selection): string | null {
  const typed = row.discount.trim();
  if (typed === "") return null;

  if (!AMOUNT_PATTERN.test(typed)) {
    return "An amount with at most two decimal places, and no minus sign.";
  }

  if (toMinorUnits(typed) > toMinorUnits(row.item.price)) {
    return `More than the ${formatMoney(row.item.price)} this line costs.`;
  }

  return null;
}

/**
 * What a selection comes to, exactly.
 *
 * A pure function rather than only a memo inside the hook, because the
 * workspace's context bar pins the same figure at the foot of the page while
 * the stage that owns the selection is only one of four. Two callers, one
 * arithmetic — and that arithmetic is integer paise through `bigint`
 * (`lib/money.ts`), never a JavaScript number, which cannot represent 0.1
 * (docs/DATABASE.md §2).
 *
 * **`sumMoney` and `subtractMoney` are not to be refactored.** They are the
 * sanctioned exception, and the exactness above is the whole reason they
 * exist: the figure shown here and the figure the server stores are arrived
 * at independently and must agree to the paisa.
 */
export function selectionTotals(rows: readonly Selection[]): {
  gross: string;
  discount: string;
  net: string;
} {
  const gross = sumMoney(rows.map((row) => row.item.price));
  const discount = sumMoney(rows.map((row) => row.discount));
  return { gross, discount, net: subtractMoney(gross, discount) };
}

export interface OrderSelection {
  /** Ids already chosen, for the catalogue to mark and to refuse re-adding. */
  chosenIds: ReadonlySet<string>;
  /**
   * The running total, exact.
   *
   * Decimal strings throughout. The server totals an order in PostgreSQL in
   * NUMERIC; this is the one place the browser adds money up itself, and it
   * does so in integer paise through `bigint` (`lib/money.ts`) — never in a
   * JavaScript number, which cannot represent 0.1 (docs/DATABASE.md §2).
   * The figure shown and the figure the server stores are arrived at
   * independently and must agree exactly.
   */
  totals: { gross: string; discount: string; net: string };
  /** The chosen tests, memoised — the specimen plan reads these. */
  chosenTests: readonly OrderableTest[];
  /** The chosen packages, memoised; they contribute the tests they contain. */
  chosenPackages: readonly Orderable[];
  /** Whether any line's discount is one the server would refuse. */
  badDiscount: boolean;
  add: (choice: Choice) => void;
  remove: (id: string) => void;
  clearAll: () => void;
  setDiscount: (id: string, discount: string) => void;
  /** The last thing that happened to the selection, for a screen reader. */
  announcement: string;
  saving: boolean;
  error: string | null;
  setError: (error: string | null) => void;
  /**
   * Place the order, or report why it cannot be.
   *
   * Returns the order on success and null on refusal, having set `error`.
   */
  place: (options: {
    visitId: string;
    priority: OrderPriority;
    /** Chosen tests with no configured specimen type — from the plan. */
    unconfigured: readonly string[];
  }) => Promise<Order | null>;
}

/**
 * What has been chosen for an order, and the one request that places it —
 * docs/DESIGN.md §30.
 *
 * ## Why this is a hook and not part of the builder
 *
 * Two screens assemble an order now: `OrderBuilder` on
 * `/visits/[visitId]/order`, and the registration workspace's three-column
 * selection stage. They look nothing alike and must behave identically,
 * because what they produce is the same `POST /api/v1/orders` — so **the
 * body, the money and the two refusals are written once, here**, and each
 * screen owns only its layout.
 *
 * A second copy of `place` is how a discount reaches the server unchecked,
 * or how one screen starts sending a `patientId` the other does not. The
 * order takes its patient and branch **from the visit** and no amount
 * travels with it (`CreateOrderDto`).
 *
 * ## The selection is the caller's
 *
 * `selected` comes in and changes go out through `onChange`. The builder
 * keeps it in component state; the registration workspace holds it one level
 * up, so switching stage or panel does not discard a half-built order. This
 * hook is deliberately not the owner of that choice.
 */
export function useOrderSelection({
  selected,
  onChange,
}: {
  selected: readonly Selection[];
  onChange: (next: Selection[]) => void;
}): OrderSelection {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  /**
   * One order per gesture, guaranteed.
   *
   * `saving` disables the control, but state is asynchronous: two clicks
   * dispatched in the same tick both see `saving === false`, and the cost of
   * that is a patient charged twice and a second set of tubes to draw. A ref
   * is written synchronously, so the second call returns before it can reach
   * the network. Released only on refusal — a placed order leaves the lock
   * on, because the screen that placed it is moving on to showing it.
   */
  const placing = useRef(false);

  const chosenIds = useMemo(() => new Set(selected.map((row) => row.item.id)), [selected]);

  const totals = useMemo(() => selectionTotals(selected), [selected]);

  /**
   * The two halves of the selection, memoised.
   *
   * Not inline `flatMap` calls at the point of use: a new array identity on
   * every render re-derives the specimen plan on every render, which is the
   * shape of a render loop once anything stores the plan.
   */
  const chosenTests = useMemo(
    () => selected.flatMap((row) => (row.kind === "test" ? [row.item] : [])),
    [selected],
  );
  const chosenPackages = useMemo(
    () => selected.flatMap((row) => (row.kind === "package" ? [row.item] : [])),
    [selected],
  );

  const badDiscount = selected.some((row) => discountProblem(row) !== null);

  function add(choice: Choice): void {
    if (chosenIds.has(choice.item.id)) return;

    onChange([...selected, { ...choice, discount: "" }]);
    setError(null);
    setAnnouncement(`${choice.item.name} added. ${String(selected.length + 1)} selected.`);
  }

  function remove(id: string): void {
    const going = selected.find((row) => row.item.id === id);
    onChange(selected.filter((row) => row.item.id !== id));
    setAnnouncement(
      `${going?.item.name ?? "Item"} removed. ${String(selected.length - 1)} selected.`,
    );
  }

  function clearAll(): void {
    onChange([]);
    setError(null);
    setAnnouncement("Selection cleared.");
  }

  function setDiscount(id: string, discount: string): void {
    onChange(selected.map((row) => (row.item.id === id ? { ...row, discount } : row)));
  }

  async function place({
    visitId,
    priority,
    unconfigured,
  }: {
    visitId: string;
    priority: OrderPriority;
    unconfigured: readonly string[];
  }): Promise<Order | null> {
    // An order must carry at least one line — `ArrayMinSize(1)` on the DTO.
    // Refused here so the button and the review agree about it.
    if (selected.length === 0) {
      setError("Add at least one test or package before placing the order.");
      return null;
    }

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
      return null;
    }

    // Defensive: the control is disabled while this holds, and the line that
    // is wrong already says so under its own input.
    if (badDiscount) {
      setError("Correct the discounts marked below before placing the order.");
      return null;
    }

    if (placing.current) return null;
    placing.current = true;

    setSaving(true);
    setError(null);

    try {
      return await apiData<Order>("/api/v1/orders", {
        method: "POST",
        body: {
          visitId,
          priority,
          items: selected.map((row) => ({
            ...(row.kind === "test" ? { testId: row.item.id } : { packageId: row.item.id }),
            ...(row.discount.trim() === "" ? {} : { discount: row.discount.trim() }),
          })),
        },
      });
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : "Could not place the order. Try again.",
      );
      // Left saving on success, deliberately: the screen that placed an
      // order moves on to showing it, and a button that re-enables first
      // can be pressed twice (docs/DESIGN.md §80). A refusal is the one case
      // where both the flag and the lock come off, because the receptionist
      // has to be able to try again.
      placing.current = false;
      setSaving(false);
      return null;
    }
  }

  return {
    chosenIds,
    totals,
    chosenTests,
    chosenPackages,
    badDiscount,
    add,
    remove,
    clearAll,
    setDiscount,
    announcement,
    saving,
    error,
    setError,
    place,
  };
}
