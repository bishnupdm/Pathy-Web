"use client";

import { useCallback, useId, useMemo, useRef, useState } from "react";
import { RotateCcw, X } from "lucide-react";

import { formatMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { SearchInput } from "@/components/ui/search-input";
import { useCatalogueCursor } from "@/features/orders/use-catalogue-cursor";
import { useCatalogueSearch } from "@/features/orders/use-catalogue-search";
import type { Choice } from "@/features/orders/use-order-selection";

const NONE: ReadonlySet<string> = new Set();

/**
 * One box for every test and package.
 *
 * The search is the server's, over the whole catalogue. It replaced a box
 * per department that searched the first twenty matches of the *whole* list
 * and then filtered them, so a department's own test could be missing with
 * nothing said about it.
 */
export function TestPicker({
  chosen,
  onChange,
  error,
  already = NONE,
  listLabel = "On this bill",
}: {
  chosen: readonly Choice[];
  onChange: (next: readonly Choice[]) => void;
  error?: string;
  /** Tests and packages the case has before any of this. They cannot be picked. */
  already?: ReadonlySet<string>;
  /** Names the list of what has been picked, for a screen reader. */
  listLabel?: string;
}) {
  const baseId = useId();
  const listId = `${baseId}-list`;
  const errorId = `${baseId}-error`;
  const optionDomId = useCallback((id: string) => `${baseId}-${id}`, [baseId]);
  const input = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const catalogue = useCatalogueSearch();
  const { search, debounced, loading, failed, tests, packages, shown, matched } = catalogue;

  const options = useMemo<Choice[]>(
    () => [
      ...packages.map((item) => ({ kind: "package" as const, item })),
      ...tests.map((item) => ({ kind: "test" as const, item })),
    ],
    [packages, tests],
  );
  const chosenIds = useMemo(
    () => new Set([...already, ...chosen.map((choice) => choice.item.id)]),
    [already, chosen],
  );

  const cursor = useCatalogueCursor({
    flattened: options,
    chosenIds,
    optionDomId,
    onAdd: (choice) => {
      onChange([...chosen, choice]);
      setAnnouncement(`${choice.item.name} added.`);
      catalogue.setSearch("");
      setOpen(false);
    },
  });

  /** What is listed answers what is typed, rather than the letters before. */
  const settled = search === debounced && !loading && !failed;

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      if (open || search !== "") event.preventDefault();
      setOpen(false);
      catalogue.setSearch("");
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Enter"].includes(event.key)) return;
    if (!open || !settled) {
      // Enter before the answer arrives would add whatever was listed for
      // the previous letters: the wrong test on somebody's bill.
      event.preventDefault();
      setOpen(true);
      return;
    }
    cursor.onKeyDown(event);
  }

  return (
    <div className="flex flex-col gap-md">
      <p role="status" aria-live="polite" className="sr-only-label">
        {announcement}
      </p>

      <div
        className="relative"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }}
      >
        <SearchInput
          ref={input}
          label="Search tests and packages"
          placeholder="Test or package name or code"
          autoComplete="off"
          value={search}
          onChange={(event) => {
            catalogue.setSearch(event.target.value);
            setOpen(true);
          }}
          onClear={() => {
            catalogue.setSearch("");
            input.current?.focus();
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={
            open && settled && cursor.activeId !== null ? optionDomId(cursor.activeId) : undefined
          }
          aria-invalid={error === undefined ? undefined : true}
          aria-describedby={error === undefined ? undefined : errorId}
          className="max-w-none"
        />

        {open ? (
          <div className="absolute inset-x-0 top-full z-(--z-overlay) mt-xs overflow-hidden rounded-md border border-border bg-surface shadow-popover">
            {failed ? (
              <div className="flex flex-wrap items-center justify-between gap-sm px-md py-sm">
                <p className="text-small text-ink">The tests could not be loaded.</p>
                <Button
                  type="button"
                  size="sm"
                  icon={<RotateCcw aria-hidden="true" className="size-4" />}
                  onClick={catalogue.retry}
                >
                  Try again
                </Button>
              </div>
            ) : shown === 0 ? (
              <p role="status" className="px-md py-sm text-small text-ink-muted">
                {settled ? "No test or package matches that." : "Searching…"}
              </p>
            ) : (
              <>
                <ul
                  id={listId}
                  role="listbox"
                  aria-label="Tests and packages"
                  aria-busy={!settled}
                  // Its end is not the start of scrolling the page, which would
                  // carry the list up over the page's own header.
                  className={`max-h-72 overflow-y-auto overscroll-contain py-xs ${settled ? "" : "opacity-60"}`}
                >
                  {options.map((choice) => {
                    const added = chosenIds.has(choice.item.id);
                    const active = settled && cursor.activeId === choice.item.id;
                    return (
                      <li
                        key={choice.item.id}
                        id={optionDomId(choice.item.id)}
                        role="option"
                        aria-selected={active}
                        aria-disabled={added || undefined}
                        // Keeps focus in the box, so the next test can be typed.
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => cursor.pick(choice)}
                        className={
                          "flex items-baseline justify-between gap-md px-md py-sm text-small " +
                          (added
                            ? "text-ink-muted"
                            : `cursor-pointer text-ink hover:bg-surface-subtle ${active ? "bg-surface-subtle" : ""}`)
                        }
                      >
                        <ChoiceName choice={choice} />
                        <span data-numeric className="shrink-0">
                          {already.has(choice.item.id)
                            ? "On this case"
                            : added
                              ? "Added"
                              : formatMoney(choice.item.price)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                {catalogue.hasMore ? (
                  <div
                    className="flex items-center justify-between gap-md border-t border-border px-md py-xs"
                    onMouseDown={(event) => event.preventDefault()}
                  >
                    <p className="text-caption text-ink-muted" data-numeric>
                      Showing {shown} of {matched}
                    </p>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={loading}
                      onClick={catalogue.loadMore}
                    >
                      Show more
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </div>
        ) : null}
      </div>

      {error === undefined ? null : (
        <p id={errorId} role="alert" className="text-caption text-error">
          {error}
        </p>
      )}

      {chosen.length === 0 ? null : (
        <ul aria-label={listLabel} className="divide-y divide-border">
          {chosen.map((choice) => (
            <li key={choice.item.id} className="flex items-center gap-md py-xs text-body text-ink">
              <ChoiceName choice={choice} />
              <span data-numeric className="ml-auto shrink-0">
                {formatMoney(choice.item.price)}
              </span>
              <IconButton
                size="sm"
                label={`Remove ${choice.item.name}`}
                icon={<X aria-hidden="true" className="size-4" />}
                onClick={() => {
                  onChange(chosen.filter((other) => other.item.id !== choice.item.id));
                  setAnnouncement(`${choice.item.name} removed.`);
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ChoiceName({ choice }: { choice: Choice }) {
  return (
    <span className="min-w-0 break-words">
      {choice.item.name}{" "}
      <span className="text-caption text-ink-muted">
        {choice.item.code}
        {choice.kind === "package" ? " · Package" : ""}
      </span>
    </span>
  );
}
