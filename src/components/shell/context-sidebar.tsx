"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { ChevronDown, PanelRightClose, PanelRightOpen, SquareArrowOutUpRight } from "lucide-react";
import type { ReactNode } from "react";

import { IconButton } from "@/components/ui/icon-button";

/**
 * The context sidebar every record screen puts beside its main column —
 * docs/UI_IMPLEMENTATION_PLAN.md §AA.
 *
 * ## Why this is one component
 *
 * The bill screen built this chrome first (§T.8, §T.11) and it was then
 * written twice more, by hand, for the report screen and the result sheets.
 * Three copies of a minimise control, three tile palettes and three
 * accordions is three places to fix a focus ring and three chances for one
 * screen to behave differently from the others. **By explicit instruction
 * on 2026-12-22 it is a single component, and new rails use it rather than
 * growing a fourth copy.**
 *
 * What a caller supplies is its **content**: a list of sections, each with a
 * name, a tile, optionally a count and a link to the record behind it, and
 * a body. What this owns is everything about how a sidebar *behaves*:
 *
 * - **Minimised is a 56px strip of labelled tiles**, and the bodies are not
 *   rendered at all — a minimised rail that still rendered its values would
 *   be a second copy of them in the page.
 * - **Opening from a tile opens that section**; opening from the rail's own
 *   control opens whichever section the caller named as its default, and
 *   none when it named none. A reader who went looking for the patient is
 *   not handed a list to search.
 * - **One section is open at a time**, and its body is rendered-but-hidden
 *   rather than unmounted, so `aria-controls` names an element that exists
 *   in both states.
 * - **It draws no card.** `RightPanelOutlet` supplies the left border and
 *   the surface; a rail that drew its own rounded outline would look like a
 *   tile dropped into a sidebar.
 *
 * ## What it deliberately does not own
 *
 * - **Where it is mounted.** A caller portals it into the shell's
 *   right-panel slot (`right-panel.tsx`).
 * - **Whether it is minimised.** That is a remembered per-browser
 *   preference, and the default differs by screen — `lib/collapsed-
 *   preference.ts` holds the mechanism and each feature's
 *   `context-preference.ts` holds its policy.
 * - **What is in a section.** Empty sections are the caller's business: a
 *   row that opens onto nothing states something false about the record, so
 *   a caller lists a section only when there is something behind it.
 *
 * ## Colour means nothing here
 *
 * The tiles are the `--color-tile-*` tokens, which are deliberately **not**
 * the status palette (`globals.css`). A status colour is a claim about a
 * record; these only help the eye find a row among five. Every row carries
 * its name in text, so §6's rule — status is never communicated by colour
 * alone — is untouched.
 */

/**
 * The tile palette, by name.
 *
 * Exported so a caller can type its own sections against it rather than
 * repeating the class strings — the mapping lives here once.
 */
export const CONTEXT_TILE = {
  violet: "bg-tile-violet-bg text-tile-violet-fg",
  amber: "bg-tile-amber-bg text-tile-amber-fg",
  rose: "bg-tile-rose-bg text-tile-rose-fg",
  green: "bg-tile-green-bg text-tile-green-fg",
  blue: "bg-tile-blue-bg text-tile-blue-fg",
  teal: "bg-tile-teal-bg text-tile-teal-fg",
} as const;

export type ContextTone = keyof typeof CONTEXT_TILE;

export interface ContextSection {
  id: string;
  label: string;
  tone: ContextTone;
  icon: ReactNode;
  /** What the row counts, where counting it says something. */
  count?: number;
  /** Where the row goes, for the sections that are also a record. */
  link?: { href: string; label: string };
  body: ReactNode;
}

export function ContextSidebar({
  label,
  title,
  sections,
  collapsed,
  onToggleCollapsed,
  defaultSection = null,
}: {
  /** The landmark's accessible name — "About this bill". */
  label: string;
  /** The heading shown while it is open. Usually the same words. */
  title: string;
  sections: readonly ContextSection[];
  collapsed: boolean;
  onToggleCollapsed: () => void;
  /**
   * Which section is open when the rail is opened by its own control, if
   * any.
   *
   * Null for a rail whose sections are all occasional — the bill's, where
   * a reader opens the one they came for. A screen whose first section is
   * what the page is read against names it, so the rail is useful the
   * moment it opens rather than after another click.
   */
  defaultSection?: string | null;
}) {
  /**
   * Which row is open, if any — deliberately not remembered across bills.
   *
   * Opening the rail from its own control shows the caller's default, as a
   * minimised rail's reader asked for; opening it from a tile shows that
   * section. A remembered selection would make the second indistinguishable
   * from the first on the next record.
   */
  const [open, setOpen] = useState<string | null>(defaultSection);

  if (collapsed) {
    return (
      <aside
        aria-label={label}
        className="flex w-[56px] flex-none flex-col items-center gap-xs p-sm"
      >
        <IconButton
          label="Show details"
          aria-expanded={false}
          icon={<PanelRightOpen aria-hidden="true" className="size-4" />}
          onClick={onToggleCollapsed}
        />
        {sections.length > 0 ? <span className="h-px w-full bg-border" /> : null}

        {/* One labelled control per section, so a minimised sidebar still
            says what it holds. Pressing one opens the rail *on that
            section*: nothing here is reachable only by remembering it is
            there. */}
        {sections.map((section) => (
          <button
            key={section.id}
            type="button"
            aria-label={
              section.count === undefined
                ? section.label
                : `${section.label} (${String(section.count)})`
            }
            title={section.label}
            onClick={() => {
              setOpen(section.id);
              onToggleCollapsed();
            }}
            className={
              "flex size-[36px] shrink-0 items-center justify-center rounded-md " +
              "transition-opacity duration-fast hover:opacity-80 " +
              CONTEXT_TILE[section.tone]
            }
          >
            {section.icon}
          </button>
        ))}
      </aside>
    );
  }

  return (
    <aside aria-label={label} className="flex w-[300px] flex-none flex-col">
      <div className="flex items-center justify-between gap-sm border-b border-border bg-card-header py-sm pr-sm pl-lg">
        <h2 className="text-card-title text-primary">{title}</h2>
        <IconButton
          label="Minimise details"
          aria-expanded={true}
          icon={<PanelRightClose aria-hidden="true" className="size-4" />}
          onClick={onToggleCollapsed}
        />
      </div>

      <ul className="flex flex-col">
        {sections.map((section) => (
          <SectionRow
            key={section.id}
            section={section}
            open={open === section.id}
            onToggle={() => setOpen(open === section.id ? null : section.id)}
          />
        ))}
      </ul>
    </aside>
  );
}

/**
 * One row: a tile, a name, and the detail underneath when it is asked for.
 *
 * The body is rendered and `hidden` rather than unmounted, so
 * `aria-controls` names an element that exists in both states. The data is
 * already in memory either way — a caller's lists are fetched by the rail —
 * so nothing is saved by tearing it down.
 */
function SectionRow({
  section,
  open,
  onToggle,
}: {
  section: ContextSection;
  open: boolean;
  onToggle: () => void;
}) {
  const bodyId = useId();

  return (
    <li className="border-b border-border last:border-b-0">
      <div className="flex items-center gap-xs py-sm pr-sm pl-md">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={bodyId}
          className={
            "flex min-w-0 flex-1 items-center gap-md rounded-md px-xs py-xs text-left " +
            "transition-colors duration-fast hover:bg-surface-subtle"
          }
        >
          <span
            aria-hidden="true"
            className={
              "flex size-[36px] shrink-0 items-center justify-center rounded-md " +
              CONTEXT_TILE[section.tone]
            }
          >
            {section.icon}
          </span>
          <span className="min-w-0 flex-1 truncate text-small font-medium text-ink">
            {section.label}
          </span>
          {section.count === undefined ? null : (
            <span className="text-caption text-ink-muted" data-numeric>
              {section.count}
            </span>
          )}
          <ChevronDown
            aria-hidden="true"
            className={
              "size-4 shrink-0 text-ink-muted transition-transform duration-fast " +
              (open ? "rotate-180" : "")
            }
          />
        </button>

        {section.link ? (
          <Link
            href={section.link.href}
            aria-label={section.link.label}
            title={section.link.label}
            className={
              "inline-flex size-[32px] shrink-0 items-center justify-center rounded-md " +
              "border border-border bg-surface text-ink-secondary " +
              "transition-colors duration-fast hover:bg-surface-subtle hover:text-ink"
            }
          >
            <SquareArrowOutUpRight aria-hidden="true" className="size-4" />
          </Link>
        ) : null}
      </div>

      {/* `gap-lg` between facts is the other half of `ContextFact`'s
          hierarchy — a 12px body gap made a six-fact section read as one
          list. `pb-lg` keeps the last value off the next row's rule. */}
      <div id={bodyId} hidden={!open} className="flex flex-col gap-lg px-lg pt-xs pb-lg">
        {section.body}
      </div>
    </li>
  );
}

/**
 * One labelled fact inside a section.
 *
 * ## The hierarchy is the readability
 *
 * This was a 13px label over a 13px value, two pixels apart, with eight
 * pixels between one fact and the next — so six facts read as one unbroken
 * column of twelve lines and nobody could tell a label from a value
 * (reported 2026-12-22 against the Patient section).
 *
 * Three changes, and all three are about rhythm rather than decoration:
 *
 * - **The label is subordinate and says so.** 12px, uppercase, letter-
 *   spaced and muted against a 14px value in ink. Inter's uppercase at this
 *   size is a different texture from its lower case, which is what lets the
 *   eye skip the labels entirely when scanning for a value.
 * - **The gap between facts is eight times the gap inside one.** 16px
 *   against 2px, where it used to be 8 against 2. Grouping is proximity
 *   before it is anything else, and that ratio is the whole of it.
 * - **The value is 14px**, the body size, because it is the thing being
 *   read. The label was previously the larger of the two.
 *
 * `note` sits **outside** the value's element rather than inside it:
 * `data-numeric` sets tabular figures, which give every digit the width of
 * a zero, and a sentence set in them reads as a table of letters.
 */
export function ContextFact({
  label,
  mono,
  numeric,
  note,
  children,
}: {
  label: string;
  mono?: boolean;
  numeric?: boolean;
  note?: string | null;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-caption font-medium tracking-[0.06em] text-ink-muted uppercase">
        {label}
      </span>
      <span
        data-numeric={numeric ? "" : undefined}
        className={`text-body text-ink ${mono ? "font-mono text-small" : ""}`}
      >
        {children}
      </span>
      {note ? <span className="mt-xs text-caption text-ink-muted">{note}</span> : null}
    </div>
  );
}
