"use client";

import { useId } from "react";

export interface CheckboxChoice {
  value: string;
  label: string;
  hint?: string | null;
}

/**
 * A set of grants, as checkboxes.
 *
 * Roles, branches and permissions are all "which of these does this person
 * hold", and all three are answered by reading the whole list rather than by
 * opening a dropdown — an administrator deciding what a technician may do
 * needs to see what they are *not* granting as much as what they are
 * (docs/DESIGN.md §20).
 *
 * A real `fieldset`/`legend` so the group is announced as one thing, and the
 * hint is tied to its own input rather than to the group, because every row
 * has a different one.
 */
export function CheckboxGroup({
  legend,
  choices,
  selected,
  onChange,
  disabled,
  empty,
  columns = 1,
  hideLegend = false,
}: {
  legend: string;
  /** For a caller whose own heading already says it. Still announced. */
  hideLegend?: boolean;
  choices: readonly CheckboxChoice[];
  selected: readonly string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  empty: string;
  columns?: 1 | 2;
}) {
  const id = useId();
  const held = new Set(selected);

  function toggle(value: string) {
    const next = new Set(held);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    onChange([...next]);
  }

  return (
    <fieldset className="flex min-w-0 flex-col gap-xs border-0 p-0">
      <legend className={hideLegend ? "sr-only-label" : "text-label text-ink"}>{legend}</legend>

      {choices.length === 0 ? (
        <p className="text-caption text-ink-muted">{empty}</p>
      ) : (
        <div
          className={
            "grid gap-xs " + (columns === 2 ? "grid-cols-1 tablet:grid-cols-2" : "grid-cols-1")
          }
        >
          {choices.map((choice) => {
            const inputId = `${id}-${choice.value}`;
            const hintId = choice.hint ? `${inputId}-hint` : undefined;

            return (
              <div key={choice.value} className="flex min-w-0 items-start gap-sm">
                <input
                  id={inputId}
                  type="checkbox"
                  checked={held.has(choice.value)}
                  disabled={disabled}
                  aria-describedby={hintId}
                  onChange={() => toggle(choice.value)}
                  className="mt-xs size-4 shrink-0 accent-primary"
                />
                <label htmlFor={inputId} className="min-w-0">
                  <span className="block text-body text-ink">{choice.label}</span>
                  {choice.hint ? (
                    <span id={hintId} className="block text-caption text-ink-muted">
                      {choice.hint}
                    </span>
                  ) : null}
                </label>
              </div>
            );
          })}
        </div>
      )}
    </fieldset>
  );
}
