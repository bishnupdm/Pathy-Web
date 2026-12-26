"use client";

import { useEffect, useRef } from "react";
import type { CSSProperties, ReactNode } from "react";

import { keepScroll } from "./keep-scroll";
import type { ContactGlyph } from "./types";

/**
 * Editing the document itself
 * (docs/UI_IMPLEMENTATION_PLAN.md §AE.3).
 *
 * ## Why the affordances are opt-in
 *
 * `ReportSheet`, `BillPreview` and `ReceiptPreview` draw real documents on
 * three live screens as well as the sample in this workspace. Editing is
 * handed in as a **controller** rather than switched on by a flag, so a
 * component that was not given one renders exactly what it rendered before
 * — no caret, no ring, no handler. A live report can never become
 * accidentally editable, which matters more here than in most places: the
 * thing on that screen is a clinical statement.
 *
 * ## Plain text, always
 *
 * `contentEditable` on a browser means a user can paste a heading, a
 * table, a font, a colour, an image — and every one of those would reach
 * the model as markup and then reach a PDF renderer. So every read is
 * `textContent`, every paste is intercepted and flattened, and Enter is
 * refused rather than inserting a `<div>`. The model only ever receives a
 * string.
 *
 * ## The caret is not re-rendered
 *
 * React writing `children` back into a focused `contentEditable` moves the
 * caret to the start on every keystroke. So the element is written once on
 * mount, and after that the DOM owns its own text while it is being
 * edited — React is told what changed, not the other way round. The value
 * is re-synchronised only when it changes from outside (a reset, a version
 * switch), which is what the `value !== textContent` guard is for.
 */
export interface ChromeEdit {
  /** The field the inspector is currently open on, if any. */
  selected: string | null;
  /** The header's or footer's settings are open, so its lines are drawn. */
  adjusting?: boolean;
  /** Open the inspector on a field — or close it with `null`. */
  select: (field: string | null) => void;
  /** Commit a text change. Called on blur, not on every keystroke. */
  setText: (field: string, value: string) => void;
  /** True for a value this screen shows but does not own — a branch's. */
  locked?: (field: string) => boolean;
  /** Contact details nobody has given, offered on the page to fill in. */
  emptyContacts?: readonly ContactGlyph[];
}

/**
 * A string on the document that can be typed over.
 *
 * `placeholder` is what an empty field shows — "Add tagline" rather than a
 * zero-height box nobody can click. It is shown only while editing: a
 * printed document never carries an instruction to fill something in.
 */
export function EditableText({
  field,
  value,
  placeholder,
  edit,
  className,
  style,
  as: Tag = "span",
}: {
  field: string;
  value: string;
  placeholder?: string;
  edit?: ChromeEdit;
  className?: string;
  style?: CSSProperties;
  as?: "span" | "p" | "b" | "i" | "div";
}) {
  const ref = useRef<HTMLElement>(null);

  // Written on mount and whenever the value changes from **outside** —
  // never in response to the user's own typing, which would reset the
  // caret to the start of the field on every keystroke.
  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    if (element.textContent !== value) element.textContent = value;
  }, [value]);

  // And after any other render, unless somebody is typing in it. A claim
  // typed into the last empty slot moves to the slot it prints in, and the
  // slot it was typed into has to go back to empty.
  useEffect(() => {
    const element = ref.current;
    if (element === null || element === document.activeElement) return;
    if (element.textContent !== value) element.textContent = value;
  });

  const locked = edit?.locked?.(field) === true;

  if (edit === undefined || locked) {
    return (
      <Tag
        className={className}
        style={style}
        title={locked ? "Set on the branch, so it cannot be changed here." : undefined}
      >
        {value}
      </Tag>
    );
  }

  const empty = value.trim() === "";
  const selected = edit.selected === field;

  return (
    <Tag
      ref={ref as never}
      className={className}
      contentEditable
      suppressContentEditableWarning
      data-doc-field={field}
      data-doc-empty={empty ? "" : undefined}
      style={{
        ...style,
        outline: "none",
        cursor: "text",
        borderRadius: "0.6mm",
        boxShadow: selected ? "0 0 0 0.4mm var(--doc-edit-ring)" : undefined,
        ...(empty ? { minWidth: "18mm", opacity: 0.55 } : {}),
      }}
      onMouseDown={(event) => {
        keepScroll(event.currentTarget);
      }}
      onFocus={() => {
        edit.select(field);
      }}
      onBlur={(event) => {
        // Clicking in and out again is not an edit.
        const next = (event.currentTarget.textContent ?? "").trim();
        if (next !== value.trim()) edit.setText(field, next);
      }}
      onPaste={(event) => {
        // Flattened here rather than sanitised later: the only thing that
        // should ever enter the model is the text somebody meant to paste.
        // A clipboard carries markup — a heading, a table, a colour — and
        // all of it would otherwise reach a PDF renderer.
        event.preventDefault();

        const text = event.clipboardData.getData("text/plain").replace(/\s+/g, " ").trim();
        if (text === "") return;

        // `Range` rather than `document.execCommand`, which is deprecated
        // and absent from jsdom. The selection is collapsed after the
        // inserted node so the caret lands where a paste should leave it.
        const selection = window.getSelection();
        const range = selection?.rangeCount === 0 ? null : selection?.getRangeAt(0);

        if (range === null || range === undefined) {
          event.currentTarget.textContent = `${event.currentTarget.textContent ?? ""}${text}`;
          return;
        }

        range.deleteContents();
        const node = document.createTextNode(text);
        range.insertNode(node);
        range.setStartAfter(node);
        range.collapse(true);
        selection?.removeAllRanges();
        selection?.addRange(range);
      }}
      onKeyDown={(event) => {
        // Enter would insert a block element. These are single-line fields
        // on a band of fixed height, so it commits instead.
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        }
        if (event.key === "Escape") {
          event.currentTarget.textContent = value;
          event.currentTarget.blur();
        }
      }}
      // The placeholder is an editing affordance, so it is drawn by CSS
      // from `data-doc-empty` and never becomes part of the text.
      data-doc-placeholder={placeholder}
    />
  );
}

/**
 * A region of the document that opens the inspector when clicked.
 *
 * For everything that is not a string — the band's colour, its height, the
 * logo, whether it repeats. The ring is drawn on hover as well as on
 * selection, because a document that looks inert until you click it does
 * not read as editable at all.
 *
 * `role="button"` and a key handler, so every region is reachable without
 * a mouse. A scaled A4 sheet is a poor click target at 65%, and keyboard
 * users should not have to zoom in to configure a footer.
 */
export function Selectable({
  field,
  label,
  edit,
  children,
  className,
  style,
}: {
  field: string;
  /** Announced to a screen reader — "Header band", "Footer band". */
  label: string;
  edit?: ChromeEdit;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  if (edit === undefined) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }

  const selected = edit.selected === field;

  return (
    <div
      className={`${className ?? ""} doc-selectable`}
      data-doc-band={field}
      data-doc-selected={selected ? "" : undefined}
      role="button"
      tabIndex={0}
      aria-label={label}
      aria-pressed={selected}
      style={style}
      onMouseDown={(event) => {
        keepScroll(event.currentTarget);
      }}
      onClick={(event) => {
        // Anywhere on the band, its logo and artwork included, except text
        // that can be typed over: that click was meant for the text.
        if ((event.target as Element).closest("[contenteditable]") === null) edit.select(field);
      }}
      onKeyDown={(event) => {
        // Only the band's own keys. Text inside it is typed with the same
        // ones, and taking the space bar here made a space impossible to type.
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          edit.select(field);
        }
      }}
    >
      {children}
    </div>
  );
}
