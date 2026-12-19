"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { ListOrdered, X } from "lucide-react";

import { formatMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { useCatalogueSearch } from "@/features/orders/use-catalogue-search";
import type { OrderableTest } from "@/features/orders/types";
import { groupDue, groupTotal } from "./case-figures";
import type { InvestigationGroup as Group } from "./case-state";

/** One page of this department's catalogue. Small: it is a type-ahead. */
const PAGE_SIZE = 20;

/**
 * One department's investigations, and the money taken against them.
 *
 * ## The picker narrows rows; it does not query a department
 *
 * `CatalogueQueryDto` offers `search` and `status` and **no
 * `departmentId`** — registered as B-20, and the reason
 * `TestSelectionStep`'s department rail filters in the browser rather than
 * inventing a server filter. This does the same: it searches the catalogue
 * through the shared reader and keeps the rows whose `departmentId` is this
 * group's, and the count beneath says that is what it is doing.
 *
 * One `useCatalogueSearch` per group rather than one shared between them,
 * because each group's box is its own query — a shared search would make
 * typing in the USG group filter the LAB group's chips.
 *
 * ## It is a combobox over a listbox
 *
 * The same pattern as the registration workspace's patient search: the
 * input is the combobox, the rows are a listbox, and the active row is
 * carried by `aria-activedescendant` so it is announced rather than only
 * highlighted. Tracked by **id** rather than index, because the rows are
 * replaced on every debounced keystroke and an index would point at a
 * different test each time one arrived.
 */
export function InvestigationGroup({
  group,
  problems,
  onChange,
  onRemove,
}: {
  group: Group;
  problems?: { paid?: string; discount?: string };
  onChange: (patch: Partial<Group>) => void;
  onRemove: () => void;
}) {
  const baseId = useId();
  const listId = `${baseId}-options`;
  const boxId = `${baseId}-box`;
  const optionDomId = useCallback((id: string) => `${baseId}-option-${id}`, [baseId]);

  const [wanted, setWanted] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const catalogue = useCatalogueSearch({ pageSize: PAGE_SIZE });
  const chosenIds = useMemo(() => new Set(group.chosen.map((test) => test.id)), [group.chosen]);

  /** This department's matches, less what is already on the bill. */
  const rows = useMemo(
    () =>
      catalogue.tests.filter(
        (test) => test.departmentId === group.departmentId && !chosenIds.has(test.id),
      ),
    [catalogue.tests, group.departmentId, chosenIds],
  );

  /**
   * The active option, resolved during render — no clamping and no reset
   * effect, so there is never a render in which the highlight sits on a row
   * that is not there.
   */
  const activeId =
    wanted !== null && rows.some((row) => row.id === wanted) ? wanted : (rows[0]?.id ?? null);

  useEffect(() => {
    if (activeId === null || !open) return;
    const node = document.getElementById(optionDomId(activeId));
    // jsdom has no layout engine and does not implement `scrollIntoView`.
    if (node && typeof node.scrollIntoView === "function")
      node.scrollIntoView({ block: "nearest" });
  }, [activeId, open, optionDomId]);

  const total = groupTotal(group);
  const due = groupDue(group);

  function add(test: OrderableTest) {
    onChange({ chosen: [...group.chosen, test] });
    catalogue.setSearch("");
    setWanted(null);
  }

  function drop(id: string) {
    onChange({ chosen: group.chosen.filter((test) => test.id !== id) });
  }

  function move(delta: 1 | -1) {
    if (rows.length === 0) return;
    const at = rows.findIndex((row) => row.id === activeId);
    setWanted(rows[(at + delta + rows.length) % rows.length]?.id ?? null);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      move(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      move(-1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = rows.find((row) => row.id === activeId);
      if (target && open) add(target);
    } else if (event.key === "Escape") {
      if (open) {
        event.preventDefault();
        setOpen(false);
      }
    } else if (event.key === "Backspace" && catalogue.search === "") {
      // The token-box convention: backspace on an empty box takes the last
      // chip. Guarded on an empty box so it never eats a character.
      const last = group.chosen[group.chosen.length - 1];
      if (last) drop(last.id);
    }
  }

  const listOpen = open && !catalogue.failed && rows.length > 0;

  return (
    <div className="flex flex-col gap-md border-t border-border pt-lg first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-start gap-lg">
        <div className="flex min-w-[20rem] flex-1 items-start gap-sm">
          <IconButton
            size="sm"
            label={`Remove ${group.label} from this bill`}
            icon={<X aria-hidden="true" className="size-4" />}
            onClick={onRemove}
            className="mt-xs"
          />

          <div className="flex min-w-0 flex-1 flex-col gap-xs">
            <label htmlFor={boxId} className="text-label text-ink">
              {group.label} investigations
            </label>

            {/* Chips and the type-ahead share one bordered box, so the
                chosen tests read as the field's contents rather than as a
                list beside it. The ring moves to the box for the same
                reason it does on the mobile-number group in stage ①. */}
            <div
              className={
                "flex min-h-[4.5rem] w-full flex-wrap content-start items-start gap-xs rounded-md " +
                "border border-border-strong bg-surface p-sm transition-colors duration-fast " +
                "hover:border-ink-muted " +
                "has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 " +
                "has-[input:focus-visible]:outline-primary"
              }
            >
              {group.chosen.map((test) => (
                <span
                  key={test.id}
                  className="inline-flex max-w-full items-center gap-xs rounded-sm bg-surface-subtle py-xs pr-xs pl-sm text-small text-ink"
                >
                  <span className="truncate">
                    {test.name} ({formatMoney(test.price)})
                  </span>
                  <IconButton
                    size="sm"
                    label={`Remove ${test.name}`}
                    icon={<X aria-hidden="true" className="size-3.5" />}
                    onClick={() => drop(test.id)}
                    className="size-[20px]"
                  />
                </span>
              ))}

              <input
                id={boxId}
                type="text"
                autoComplete="off"
                value={catalogue.search}
                placeholder={group.chosen.length === 0 ? "Search this department…" : ""}
                onChange={(event) => {
                  catalogue.setSearch(event.target.value);
                  setOpen(true);
                }}
                onFocus={() => setOpen(true)}
                onBlur={() => setOpen(false)}
                onKeyDown={onKeyDown}
                role="combobox"
                aria-expanded={listOpen}
                aria-controls={listOpen ? listId : undefined}
                aria-autocomplete="list"
                aria-activedescendant={
                  listOpen && activeId !== null ? optionDomId(activeId) : undefined
                }
                className="h-7 min-w-[8rem] flex-1 bg-transparent px-xs text-body text-ink placeholder:text-ink-disabled focus-visible:outline-none"
              />
            </div>

            {listOpen ? (
              <ul
                id={listId}
                role="listbox"
                aria-label={`${group.label} investigations`}
                className="max-h-60 overflow-y-auto rounded-md border border-border bg-surface py-xs shadow-popover"
              >
                {rows.map((row) => (
                  <li
                    key={row.id}
                    id={optionDomId(row.id)}
                    role="option"
                    aria-selected={row.id === activeId}
                    // `onMouseDown`, not `onClick`: the input's blur closes
                    // the list, and a click would land after it had gone.
                    onMouseDown={(event) => {
                      event.preventDefault();
                      add(row);
                    }}
                    className={
                      "flex cursor-pointer items-baseline justify-between gap-md px-md py-xs text-small " +
                      (row.id === activeId ? "bg-surface-subtle text-ink" : "text-ink-secondary")
                    }
                  >
                    <span className="truncate">{row.name}</span>
                    <span className="shrink-0 text-caption text-ink-muted" data-numeric>
                      {formatMoney(row.price)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="flex flex-wrap items-baseline justify-between gap-md">
              {/* Named for what it is: these are the rows loaded, narrowed
                  in the browser, not a department the server was asked
                  about (§S.9 D-3). */}
              <Link
                href="/master-data/tests"
                className="inline-flex items-center gap-xs text-caption text-primary hover:underline"
              >
                <ListOrdered aria-hidden="true" className="size-3.5" />
                Ratelist
              </Link>

              <p className="text-caption text-ink-muted">
                Total {formatMoney(total)} · Due {formatMoney(due)}
              </p>
            </div>
          </div>
        </div>

        <div className="w-[9rem] shrink-0">
          <TextField
            label="Paid"
            // Named for its group as well as itself: with three departments
            // on a bill there are three fields called "Paid", and a screen
            // reader announcing the third as simply "Paid" cannot say which
            // money it is. The visible word is still "Paid", which is what
            // WCAG 2.5.3 asks of a name that extends a label.
            aria-label={`${group.label} paid`}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            error={problems?.paid}
            value={group.paid}
            onChange={(event) => onChange({ paid: event.target.value })}
          />
        </div>

        <div className="w-[9rem] shrink-0">
          <TextField
            label="Discount"
            aria-label={`${group.label} discount`}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            error={problems?.discount}
            value={group.discount}
            onChange={(event) => onChange({ discount: event.target.value })}
          />
        </div>
      </div>

      {group.collectedAt === null ? (
        <div>
          <Button type="button" size="sm" onClick={() => onChange({ collectedAt: "" })}>
            Add sample collected at
          </Button>
        </div>
      ) : (
        <div className="flex max-w-[30rem] items-end gap-sm">
          <div className="min-w-0 flex-1">
            <TextField
              label="Sample collected at"
              hint="Optional — where the specimen was drawn."
              autoComplete="off"
              value={group.collectedAt}
              onChange={(event) => onChange({ collectedAt: event.target.value })}
            />
          </div>
          <Button type="button" size="sm" onClick={() => onChange({ collectedAt: null })}>
            Remove
          </Button>
        </div>
      )}

      {catalogue.failed ? (
        <p className="text-caption text-error" role="alert">
          The catalogue could not be read.{" "}
          <button type="button" onClick={catalogue.retry} className="underline">
            Try again
          </button>
        </p>
      ) : null}
    </div>
  );
}
