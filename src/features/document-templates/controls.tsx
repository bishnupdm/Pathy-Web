"use client";

import { useId, useState } from "react";
import type { ReactNode } from "react";
import { Minus, Plus } from "lucide-react";

import { IconButton } from "@/components/ui/icon-button";

/**
 * The small controls this workspace is built from
 * (docs/UI_IMPLEMENTATION_PLAN.md §AD.9).
 *
 * Three of them, and none duplicates a shared component. `TextField`,
 * `SelectField` and `TextAreaField` already exist and are used directly;
 * what is here is a toggle, a millimetre stepper and a colour well, which
 * the library has no equivalent of and which this screen needs dozens of.
 *
 * They are deliberately **dense**: this panel carries sixty-odd settings
 * beside a preview that should get most of the window, so a control with a
 * label above it and 12px of air below is the wrong shape here. The label
 * sits beside the control and the row is one `--control-height` tall.
 */

/** A labelled on/off, as a real checkbox rather than a styled div. */
export function Toggle({
  label,
  hint,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  const id = useId();

  return (
    <div className="flex items-start gap-sm py-xs">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
        className="mt-[3px] size-4 shrink-0 rounded-sm border-border-strong accent-primary"
      />
      <label htmlFor={id} className="min-w-0 text-small text-ink">
        {label}
        {hint === undefined ? null : (
          <span className="block text-caption text-ink-muted">{hint}</span>
        )}
      </label>
    </div>
  );
}

/**
 * A measurement on the page, in millimetres.
 *
 * Millimetres rather than a slider or a percentage because that is the unit
 * the paper is in and the one a laboratory's designer will quote. The
 * competitor's screen this was measured against asks for the same thing in
 * centimetres; millimetres are the finer of the two and the one every
 * stylesheet in this project is already written in.
 */
export function Millimetres(props: Omit<Parameters<typeof Measurement>[0], "unit">) {
  return <Measurement unit="mm" {...props} />;
}

/**
 * A number with its unit beside it.
 *
 * What is being typed is held here until it is a size the page can take.
 * Correcting it per keystroke turned "25" into 35 wherever the smallest
 * size is 3: the "2" became a 3 before the "5" arrived.
 *
 * With `buttons` a whole step down and up stand around it, which a phone needs:
 * it has no arrows of its own in the box.
 */
export function Measurement({
  unit,
  label,
  value,
  min = 0,
  max = 80,
  buttons = false,
  disabled = false,
  onChange,
}: {
  unit: string;
  label: string;
  value: number;
  min?: number;
  max?: number;
  buttons?: boolean;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const step = (by: 1 | -1) => {
    // From 12.7 the next whole ones are 12 and 13.
    const next = by === 1 ? Math.floor(value) + 1 : Math.ceil(value) - 1;
    return (
      <IconButton
        label={by === 1 ? `${label}: larger` : `${label}: smaller`}
        size="sm"
        icon={by === 1 ? <Plus className="size-4" /> : <Minus className="size-4" />}
        disabled={disabled || (by === 1 ? value >= max : value <= min)}
        onClick={() => {
          onChange(clamp(next, min, max));
        }}
      />
    );
  };
  /** What is in the box while somebody types. Null shows the value. */
  const [typed, setTyped] = useState<string | null>(null);

  return (
    <div className="flex items-center justify-between gap-md py-xs">
      <label htmlFor={id} className="min-w-0 text-small text-ink">
        {label}
      </label>
      <span className="flex shrink-0 items-center gap-xs">
        {buttons ? step(-1) : null}
        <input
          id={id}
          type="number"
          inputMode="decimal"
          step={0.5}
          min={min}
          max={max}
          value={typed ?? value}
          disabled={disabled}
          // What is typed takes the place of the number there. Added to it, 14
          // became 1412.7.
          onFocus={(event) => {
            event.target.select();
          }}
          onChange={(event) => {
            setTyped(event.target.value);
            const next = measurement(event.target.value);
            if (next !== null && next === clamp(next, min, max)) onChange(next);
          }}
          onBlur={() => {
            // A size outside the limits becomes the nearest one allowed; an
            // emptied box goes back to the size it had.
            const next = typed === null ? null : measurement(typed);
            if (next !== null && clamp(next, min, max) !== value) onChange(clamp(next, min, max));
            setTyped(null);
          }}
          className={
            "h-8 rounded-md border border-border-strong bg-surface px-sm text-small text-ink tabular-nums " +
            (buttons
              ? "w-14 [appearance:textfield] text-center [&::-webkit-inner-spin-button]:appearance-none"
              : "w-20 text-right")
          }
        />
        {buttons ? step(1) : null}
        <span className="text-caption text-ink-muted">{unit}</span>
      </span>
    </div>
  );
}

/**
 * A brand colour.
 *
 * Two controls over one value: the native well for picking and a text box
 * for pasting the hex a brand guide states. The second is why this is not
 * just an `<input type="color">` — nobody has their brand colour in their
 * head as a position in a gradient.
 */
export function ColorWell({
  label,
  value,
  fallback,
  disabled = false,
  onChange,
}: {
  label: string;
  /** Null means "the document's own ink", which `fallback` shows. */
  value: string | null;
  fallback: string;
  disabled?: boolean;
  onChange: (value: string | null) => void;
}) {
  const id = useId();
  const shown = value ?? fallback;
  /** What is in the box while it is not a colour yet. */
  const [typed, setTyped] = useState<string | null>(null);

  return (
    <div className="flex items-center justify-between gap-md py-xs">
      <label htmlFor={id} className="min-w-0 text-small text-ink">
        {label}
        {typed !== null ? (
          <span className="block text-caption text-error">Use a code like {fallback}</span>
        ) : value === null ? (
          <span className="block text-caption text-ink-muted">Default</span>
        ) : null}
      </label>
      <span className="flex shrink-0 items-center gap-xs">
        <input
          id={id}
          type="color"
          value={shown}
          disabled={disabled}
          onChange={(event) => {
            setTyped(null);
            onChange(event.target.value.toLowerCase());
          }}
          className="size-8 cursor-pointer rounded-md border border-border-strong bg-surface p-[2px]"
        />
        <input
          type="text"
          value={typed ?? value ?? ""}
          aria-invalid={typed !== null}
          placeholder={fallback}
          disabled={disabled}
          spellCheck={false}
          onChange={(event) => {
            const next = event.target.value.trim().toLowerCase();
            const color = next === "" ? null : hexColor(next);
            // Only a whole colour goes further. Half of one drew nothing and
            // was refused on Save.
            setTyped(next !== "" && color === null ? event.target.value : null);
            if (next === "" || color !== null) onChange(color);
          }}
          onBlur={() => {
            setTyped(null);
          }}
          aria-label={`${label} hex value`}
          className="h-8 w-24 rounded-md border border-border-strong bg-surface px-sm text-small text-ink tabular-nums"
        />
      </span>
    </div>
  );
}

/** Settings most laboratories never touch, closed until asked for. */
export function MoreOptions({ children }: { children: ReactNode }) {
  return (
    <details className="group/more mt-xs">
      <summary className="cursor-pointer py-xs text-small text-primary hover:underline">
        More options
      </summary>
      <div className="flex flex-col gap-xs border-l border-border pl-md">{children}</div>
    </details>
  );
}

/**
 * One collapsible group of settings.
 *
 * They share a `name`, so opening one closes the last: a list of eight short
 * titles can be read at a glance and eight open forms cannot.
 */
export function Section({
  icon,
  title,
  description,
  children,
  defaultOpen = false,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <details
      name="template-settings"
      open={defaultOpen}
      className="group border-b border-border last:border-b-0 [&_summary::-webkit-details-marker]:hidden"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-md px-lg py-md hover:bg-surface-subtle">
        <span aria-hidden="true" className="shrink-0 text-primary [&_svg]:size-5">
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-label text-ink">{title}</span>
          {description === undefined ? null : (
            <span className="block text-caption text-ink-muted">{description}</span>
          )}
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="size-4 shrink-0 text-ink-muted transition-transform duration-fast group-open:rotate-90"
        >
          <path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      </summary>
      <div className="flex flex-col gap-sm px-lg pt-xs pb-lg">{children}</div>
    </details>
  );
}

/** Mutually exclusive choices: chips, or side-by-side cards when pictured. */
export function ChoiceRow<T extends string>({
  label,
  value,
  options,
  disabled = false,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string; description?: string; picture?: ReactNode }[];
  disabled?: boolean;
  onChange: (value: T) => void;
}) {
  const name = useId();

  return (
    <div className="flex flex-col gap-xs py-xs">
      <span className="text-small text-ink">{label}</span>
      <div
        role="radiogroup"
        aria-label={label}
        className={
          options.some((option) => option.picture !== undefined)
            ? "grid grid-cols-2 gap-sm"
            : "flex flex-wrap gap-xs"
        }
      >
        {options.map((option) => {
          const id = `${name}-${option.value}`;
          const selected = option.value === value;

          return (
            <label
              key={option.value}
              htmlFor={id}
              /*
               * The radio under this chip is `sr-only` — absolutely
               * positioned and clipped to zero area — so the focus a click
               * gives it makes the browser scroll ancestors to "reveal"
               * something that has no area to reveal. Measured on this
               * screen: the panel scrolled through 302 animation frames
               * and then the page jumped 1009px, with
               * `document.activeElement` being the hidden input.
               *
               * `preventDefault` on mousedown suppresses that implicit
               * focus; the explicit one that follows asks for no scroll.
               * The click still activates the radio — the label's
               * activation happens on click, not on mousedown.
               */
              onMouseDown={(event) => {
                event.preventDefault();
                event.currentTarget.querySelector("input")?.focus({ preventScroll: true });
              }}
              className={
                // `relative` keeps the hidden radio inside its chip. Without it
                // the radio sits far down the page, and moving to it with the
                // arrow keys scrolled the whole application out of view.
                "relative cursor-pointer rounded-md border text-caption transition-colors duration-fast " +
                (option.picture === undefined ? "px-sm py-[5px] " : "p-md ") +
                (selected
                  ? "border-primary bg-primary-soft text-primary"
                  : "border-border-strong bg-surface text-ink-secondary hover:bg-surface-subtle") +
                (disabled ? " cursor-not-allowed opacity-60" : "")
              }
            >
              <input
                id={id}
                type="radio"
                name={name}
                className="sr-only"
                checked={selected}
                disabled={disabled}
                onChange={() => {
                  onChange(option.value);
                }}
              />
              {option.picture === undefined ? (
                option.label
              ) : (
                <>
                  {/* Room is short under the page on a small screen, so a choice its
                      words explain goes without. */}
                  <span
                    className={
                      "mb-sm " +
                      (option.description === undefined ? "block" : "hidden desktop:block")
                    }
                  >
                    {option.picture}
                  </span>
                  <span className="block text-label">{option.label}</span>
                  {option.description === undefined ? null : (
                    <span className="block text-ink-secondary">{option.description}</span>
                  )}
                </>
              )}
            </label>
          );
        })}
      </div>
    </div>
  );
}

/** `#17b3a3`, with or without the `#`. Null for anything else. */
function hexColor(text: string): string | null {
  const digits = text.replace(/^#/, "");
  return /^[0-9a-f]{6}$/.test(digits) ? `#${digits}` : null;
}

/** `Number("")` is 0, which is a size; an empty box is not. To a tenth, as it is saved. */
function measurement(text: string): number | null {
  if (text.trim() === "") return null;
  const value = Number(text);
  return Number.isNaN(value) ? null : Math.round(value * 10) / 10;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
