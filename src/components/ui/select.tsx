"use client";

import { Children, Fragment, isValidElement, useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode, SelectHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

/**
 * The application's dropdown, written exactly as a `<select>` is:
 *
 *     <Select aria-label="Status" value={…} onChange={…} className={FILTER_CONTROL}>
 *       <option value="ALL">All</option>
 *     </Select>
 *
 * A real `<select>` stays underneath, unseen and out of the tab order.
 * Choosing sets it and fires its own `change`, so a caller's handler gets the
 * event it always did and a form still validates and submits the value.
 *
 * Focus never leaves the button: the highlighted option is named by
 * `aria-activedescendant`, which is what keeps a dialog's focus trap and a
 * section that saves when focus leaves it both working.
 *
 * An option with no text is the placeholder. It shows as "Select…" and is
 * not offered in the list.
 */
interface Choice {
  value: string;
  label: string;
  disabled: boolean;
}

function textOf(node: ReactNode): string {
  return Children.toArray(node)
    .map((child) =>
      isValidElement<{ children?: ReactNode }>(child)
        ? textOf(child.props.children)
        : String(child),
    )
    .join("");
}

function choicesOf(children: ReactNode): Choice[] {
  return Children.toArray(children).flatMap((child) => {
    if (
      !isValidElement<{ value?: string | number; disabled?: boolean; children?: ReactNode }>(child)
    ) {
      return [];
    }
    if (child.type === Fragment) return choicesOf(child.props.children);

    const label = textOf(child.props.children);
    return [
      { value: String(child.props.value ?? label), label, disabled: child.props.disabled === true },
    ];
  });
}

interface Position {
  /** The dialog the button is in, or the page. */
  host: Element;
  left: number;
  minWidth: number;
  maxHeight: number;
  top?: number;
  bottom?: number;
}

const GAP = 4;
const EDGE = 8;
const TALLEST = 320;
/** An option is 36px, and the list has 4px of padding and a border. */
const heightOf = (options: number) => Math.min(TALLEST, options * 36 + 10);
/** How long a pause ends a typed prefix, as a native list does. */
const TYPING_MS = 600;

/** Below the button where the list fits, or else wherever has more room. */
function positionFor(button: HTMLElement, options: number): Position {
  const rect = button.getBoundingClientRect();
  const below = window.innerHeight - rect.bottom - GAP - EDGE;
  const above = rect.top - GAP - EDGE;
  const place = {
    // Inside a dialog's own element, or a screen reader told that the rest of
    // the page is inert could not reach the list.
    host: button.closest('[aria-modal="true"]') ?? document.body,
    left: Math.max(EDGE, rect.left),
    minWidth: rect.width,
  };

  return below >= Math.min(heightOf(options), above)
    ? { ...place, top: rect.bottom + GAP, maxHeight: Math.min(TALLEST, below) }
    : {
        ...place,
        bottom: window.innerHeight - rect.top + GAP,
        maxHeight: Math.min(TALLEST, above),
      };
}

export type SelectProps = Pick<
  SelectHTMLAttributes<HTMLSelectElement>,
  | "children"
  | "className"
  | "id"
  | "disabled"
  | "onChange"
  | "name"
  | "required"
  | "aria-label"
  | "aria-describedby"
  | "aria-invalid"
> & { value?: string };

export function Select({
  children,
  className = "",
  id,
  value = "",
  disabled,
  onChange,
  name,
  required,
  "aria-label": ariaLabel,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
}: SelectProps) {
  const listId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const nativeRef = useRef<HTMLSelectElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", at: 0 });

  const [position, setPosition] = useState<Position | null>(null);
  const [active, setActive] = useState(-1);
  const open = position !== null;

  const all = choicesOf(children);
  const choices = all.filter((choice) => choice.label !== "");
  const current = all.find((choice) => choice.value === value);
  const widest = all.reduce((a, b) => (b.label.length > a.length ? b.label : a), "");

  function show(at?: number): void {
    if (!buttonRef.current || disabled) return;
    const selected = choices.findIndex((choice) => choice.value === value);
    setActive(at ?? (selected >= 0 ? selected : choices.findIndex((choice) => !choice.disabled)));
    setPosition(positionFor(buttonRef.current, choices.length));
  }

  function close(): void {
    setPosition(null);
  }

  function choose(choice: Choice | undefined): void {
    if (!choice || choice.disabled) return;
    close();
    const native = nativeRef.current;
    if (!native || choice.value === value) return;
    // React listens for the element's own `change`, so this is the event a
    // person choosing from the browser's list would have caused.
    native.value = choice.value;
    native.dispatchEvent(new Event("change", { bubbles: true }));
  }

  /** The next enabled option from `from`, or where it already was. */
  function step(from: number, by: 1 | -1): void {
    for (let at = from; at >= 0 && at < choices.length; at += by) {
      if (!choices[at]?.disabled) {
        setActive(at);
        return;
      }
    }
  }

  function typeAhead(key: string): void {
    const now = Date.now();
    const text = (now - typed.current.at > TYPING_MS ? "" : typed.current.text) + key.toLowerCase();
    typed.current = { text, at: now };

    const matches = (choice: Choice) =>
      !choice.disabled && choice.label.toLowerCase().startsWith(text);
    const found = choices.findIndex(matches);
    if (!open) show(found >= 0 ? found : undefined);
    else if (found >= 0) setActive(found);
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const typing = Date.now() - typed.current.at <= TYPING_MS && typed.current.text !== "";

    if (event.key.length === 1 && (event.key !== " " || typing)) {
      event.preventDefault();
      typeAhead(event.key);
      return;
    }

    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
        event.preventDefault();
        if (!open) show();
        else
          step(active + (event.key === "ArrowDown" ? 1 : -1), event.key === "ArrowDown" ? 1 : -1);
        break;
      case "Home":
      case "End":
        if (!open) return;
        event.preventDefault();
        if (event.key === "Home") step(0, 1);
        else step(choices.length - 1, -1);
        break;
      case "Enter":
      case " ":
        // Closed, the button's own click opens it.
        if (!open) return;
        event.preventDefault();
        choose(choices[active]);
        break;
      case "Escape":
        if (!open) return;
        event.preventDefault();
        close();
        break;
      case "Tab":
        close();
        break;
    }
  }

  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: PointerEvent): void {
      const target = event.target as Node;
      if (!buttonRef.current?.contains(target) && !listRef.current?.contains(target)) close();
    }
    function onScroll(event: Event): void {
      if (!listRef.current?.contains(event.target as Node)) close();
    }

    document.addEventListener("pointerdown", onPointerDown);
    // Capture, because the scroll may belong to a table or a drawer.
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // Absent in jsdom.
    listRef.current?.querySelector("[data-active]")?.scrollIntoView?.({ block: "nearest" });
  }, [open, active]);

  return (
    <span className="relative inline-flex max-w-full align-middle has-[>.h-full]:h-full has-[>.w-full]:w-full">
      {/* First, so that a `<label>` wrapping this names the button. */}
      <button
        ref={buttonRef}
        id={id}
        type="button"
        role="combobox"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? `${listId}-${String(active)}` : undefined}
        aria-label={ariaLabel}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        aria-required={required}
        onClick={() => (open ? close() : show())}
        onKeyDown={onKeyDown}
        onBlur={close}
        className={`inline-flex cursor-pointer items-center gap-sm text-left ${className}`}
      >
        {/* As wide as its longest option, so choosing never moves the row.
            Drawn rather than written, so nothing reads it out. */}
        <span
          data-widest={widest}
          className="grid min-w-0 flex-1 after:invisible after:h-0 after:overflow-hidden after:whitespace-nowrap after:content-[attr(data-widest)]"
        >
          <span className={`truncate ${current?.label ? "" : "text-ink-muted"}`}>
            {current?.label || (disabled ? "" : "Select…")}
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={
            "size-4 shrink-0 text-ink-muted transition-transform duration-fast " +
            (open ? "rotate-180" : "")
          }
        />
      </button>

      <select
        ref={nativeRef}
        name={name}
        value={value}
        disabled={disabled}
        required={required}
        onChange={onChange}
        // Reached only when the browser refuses a form for its value.
        onFocus={() => buttonRef.current?.focus()}
        tabIndex={-1}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-1 size-full opacity-0"
      >
        {children}
      </select>

      {position === null
        ? null
        : createPortal(
            <div
              ref={listRef}
              id={listId}
              role="listbox"
              aria-label={ariaLabel ?? "Options"}
              style={{
                left: position.left,
                top: position.top,
                bottom: position.bottom,
                minWidth: position.minWidth,
                maxHeight: position.maxHeight,
              }}
              // Focus stays on the button, and a click here is not a click
              // on whatever row or label the button sits in.
              onMouseDown={(event) => event.preventDefault()}
              onClick={(event) => event.stopPropagation()}
              className={
                "fixed z-(--z-overlay) max-w-[calc(100vw-16px)] overflow-y-auto rounded-lg border border-border " +
                "bg-surface p-xs shadow-popover transition-opacity duration-fast starting:opacity-0"
              }
            >
              {choices.map((choice, index) => {
                const selected = choice.value === value;
                return (
                  <div
                    key={choice.value}
                    id={`${listId}-${String(index)}`}
                    role="option"
                    aria-selected={selected}
                    aria-disabled={choice.disabled || undefined}
                    data-active={index === active ? "" : undefined}
                    onPointerMove={() => {
                      if (!choice.disabled && index !== active) setActive(index);
                    }}
                    onClick={() => choose(choice)}
                    className={
                      "flex min-h-9 items-center gap-md rounded-sm px-md py-xs text-body " +
                      (choice.disabled
                        ? "cursor-not-allowed text-ink-disabled "
                        : "cursor-pointer ") +
                      (index === active ? "bg-primary-soft " : "") +
                      (selected ? "font-medium text-primary" : "text-ink")
                    }
                  >
                    <span className="min-w-0 flex-1">{choice.label}</span>
                    <Check
                      aria-hidden="true"
                      className={`size-4 shrink-0 ${selected ? "" : "invisible"}`}
                    />
                  </div>
                );
              })}
              {choices.length === 0 ? (
                <p className="px-md py-sm text-small text-ink-muted">Nothing to choose from.</p>
              ) : null}
            </div>,
            position.host,
          )}
    </span>
  );
}
