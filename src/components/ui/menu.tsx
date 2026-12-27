"use client";

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { Check, ChevronDown } from "lucide-react";

import { buttonLook } from "./button";
import type { ButtonVariant } from "./button";

/**
 * A dropdown menu — docs/DESIGN.md §58.
 *
 * For the user menu, the branch switcher and a row's overflow actions.
 *
 * ## Never the only route to a destructive action
 *
 * §45: "Never hide destructive actions inside unclear icons." An overflow
 * menu is a convenience for secondary actions; anything irreversible keeps
 * a visible affordance of its own as well.
 *
 * ## Keyboard
 *
 * Arrow keys move, Home and End jump, Escape closes and returns focus to the
 * trigger, Tab closes and moves on. Implemented with roving focus rather
 * than `aria-activedescendant`, because the items are real buttons and
 * links — so a mouse, a keyboard and a screen reader all operate the same
 * elements.
 */
/**
 * How a `MenuLink` dismisses the menu it was clicked in.
 *
 * `MenuItem` deliberately does not consume it. An action item leaves the
 * menu standing so a picker can show its tick move — which is what the
 * branch selector relies on — whereas a navigation item has to close,
 * because the page behind it changes and a menu left hanging over the new
 * screen reads as a fault.
 */
const MenuCloseContext = createContext<() => void>(() => undefined);

export function Menu({
  trigger,
  label,
  align = "end",
  bordered = false,
  button,
  disabled = false,
  children,
}: {
  /** The button's content. The component supplies the button itself. */
  trigger: ReactNode;
  /** The trigger's accessible name. */
  label: string;
  align?: "start" | "end";
  /** Beside other buttons, where a bare icon would not read as one. */
  bordered?: boolean;
  /** Looks like this `Button`, for a menu that is one of a page's main actions. */
  button?: ButtonVariant;
  disabled?: boolean;
  /** `MenuItem`s, `MenuSeparator`s and `MenuLabel`s. */
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }

  // Close on an outside click or a focus that leaves the menu entirely.
  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onFocusIn = (event: FocusEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("focusin", onFocusIn);
    // A click inside an embedded PDF reaches this page only as a lost focus.
    const onBlur = () => setOpen(false);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("focusin", onFocusIn);
    };
  }, [open]);

  // Opens the other way where it would run off the page's left edge, as it does
  // under a button that has wrapped to the start of a narrow screen.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!open || !list || align !== "end") return;
    const edge = list.closest("main")?.getBoundingClientRect().left ?? 0;
    if (list.getBoundingClientRect().left < edge) {
      list.style.right = "auto";
      list.style.left = "0";
    }
  }, [open, align]);

  // Focus the first item when opened from the keyboard or the mouse. A menu
  // that opens without moving focus leaves a keyboard user stranded.
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>("[data-menu-item]")?.focus();
  }, [open]);

  function onListKeyDown(event: React.KeyboardEvent) {
    const items = Array.from(
      listRef.current?.querySelectorAll<HTMLElement>("[data-menu-item]") ?? [],
    );
    if (items.length === 0) return;

    const index = items.indexOf(document.activeElement as HTMLElement);

    /** Wraps at both ends, and tolerates a list that changed under us. */
    const focusAt = (position: number) => {
      const wrapped = ((position % items.length) + items.length) % items.length;
      items[wrapped]?.focus();
    };

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        focusAt(index + 1);
        break;
      case "ArrowUp":
        event.preventDefault();
        focusAt(index - 1);
        break;
      case "Home":
        event.preventDefault();
        focusAt(0);
        break;
      case "End":
        event.preventDefault();
        focusAt(items.length - 1);
        break;
      case "Escape":
        event.preventDefault();
        close(true);
        break;
      case "Tab":
        // Let Tab do its normal thing, but do not leave an open menu behind.
        setOpen(false);
        break;
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={label}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={
          button !== undefined
            ? `group ${buttonLook(button)}`
            : "group inline-flex items-center gap-sm rounded-md text-small text-ink-secondary transition-colors duration-fast hover:bg-surface-subtle hover:text-ink aria-expanded:bg-surface-subtle aria-expanded:text-ink " +
              (bordered
                ? "h-(--control-height-desktop) border border-border-strong bg-surface px-md"
                : "px-sm py-xs")
        }
      >
        {trigger}
      </button>

      {open ? (
        <MenuCloseContext.Provider value={() => setOpen(false)}>
          <div
            ref={listRef}
            id={menuId}
            role="menu"
            aria-label={label}
            onKeyDown={onListKeyDown}
            className={
              "absolute top-[calc(100%+4px)] z-(--z-overlay) min-w-55 overflow-hidden rounded-xl " +
              "border border-border bg-surface py-xs shadow-popover " +
              (align === "end" ? "right-0" : "left-0")
            }
          >
            {children}
          </div>
        </MenuCloseContext.Provider>
      ) : null}
    </div>
  );
}

/** For a trigger that names its value: turns over while the menu is open. */
export function MenuChevron({ className = "text-ink-muted" }: { className?: string }) {
  return (
    <ChevronDown
      aria-hidden="true"
      className={`size-3.5 shrink-0 ${className} transition-transform duration-fast group-aria-expanded:rotate-180`}
    />
  );
}

/** A heading inside a menu. Not focusable, not an item. */
export function MenuLabel({ children }: { children: ReactNode }) {
  return <p className="px-md py-xs text-caption font-semibold text-ink-muted">{children}</p>;
}

export function MenuSeparator() {
  return <hr className="my-xs border-0 border-t border-border" />;
}

/**
 * One action.
 *
 * `data-menu-item` is what the arrow-key handler walks, so anything added to
 * a menu that should be reachable must carry it. Choosing one closes the menu.
 */
export function MenuItem({
  onSelect,
  disabled,
  checked,
  tone = "default",
  children,
}: {
  onSelect: () => void;
  disabled?: boolean;
  /** For one of a set of choices: whether it is the current one. */
  checked?: boolean;
  tone?: "default" | "danger";
  children: ReactNode;
}) {
  const close = useContext(MenuCloseContext);

  return (
    <button
      type="button"
      role={checked === undefined ? "menuitem" : "menuitemradio"}
      aria-checked={checked}
      data-menu-item
      disabled={disabled}
      onClick={() => {
        close();
        onSelect();
      }}
      className={
        "flex w-full items-center gap-sm px-md py-sm text-left text-small transition-colors duration-fast " +
        "disabled:cursor-not-allowed disabled:text-ink-disabled " +
        (tone === "danger" ? "text-error hover:bg-error-soft" : "text-ink hover:bg-surface-subtle")
      }
    >
      {children}
    </button>
  );
}

/**
 * One destination.
 *
 * A real anchor rather than a button that pushes a route, so a middle click
 * or ⌘-click opens it in a new tab and a screen reader announces a link —
 * which is what the keyboard handler was already written for ("the items are
 * real buttons and links"). It carries `data-menu-item` so the arrow keys
 * reach it, and closes the menu on its way.
 */
export function MenuLink({ href, children }: { href: string; children: ReactNode }) {
  const close = useContext(MenuCloseContext);

  return (
    <Link
      href={href}
      role="menuitem"
      data-menu-item
      onClick={close}
      className={
        "flex w-full items-center gap-sm px-md py-sm text-left text-small text-ink " +
        "transition-colors duration-fast hover:bg-surface-subtle"
      }
    >
      {children}
    </Link>
  );
}

/**
 * The selected marker.
 *
 * A fixed-width slot whether or not it is ticked, so the labels line up —
 * and `aria-hidden`, because the menu item's selected state is what a screen
 * reader should hear, not a tick character.
 */
export function MenuTick({ selected }: { selected: boolean }) {
  return (
    <span aria-hidden="true" className="flex w-4 shrink-0 justify-center">
      {selected ? <Check className="size-4 text-primary" /> : null}
    </span>
  );
}
