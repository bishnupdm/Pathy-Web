import type { ElementType, ReactNode } from "react";

import { Surface } from "./surface";

/**
 * A bar pinned to an edge of the scrollport — docs/DESIGN.md §13, §30.
 *
 * Four of these existed, written separately, at three different z-indexes:
 * the registration workspace's `ContextBar` (bottom, 10), the patient
 * detail's identity wrapper (top, 10), the result sheet's identity strip
 * (top, **30**), and the order builder's "Ordering for" band (top, 10).
 * The result sheet had climbed to 30 to clear a table header at 20, which
 * is how a page layer ends up decided by a table (PRA-021).
 *
 * This owns one thing: **the position and the layer**. Everything that made
 * the four different — which edge, what surface, how far it bleeds past the
 * page gutter, what it contains — stays with the caller, because those
 * differences are real:
 *
 * - The registration bar sticks to the **bottom** and reserves
 *   `--context-bar-height`, which the review step's sidebar reads so the two
 *   cannot overlap.
 * - Patient detail bleeds `-mx-xxl` to meet the page gutter.
 * - The result sheet pulls `-mt-xl` to cancel the scrollport's top padding.
 * - Two of them are `Surface level="band"`; two are bare `bg-surface`.
 *
 * So this is a positioning primitive, not a layout. It exists so that no
 * fifth bar can pick its own number — and so that raising the page layer
 * is one edit rather than four.
 */
export function StickyBar({
  edge = "top",
  level,
  as = "div",
  className = "",
  children,
  ...rest
}: {
  /** Which edge of the scrollport it pins to. */
  edge?: "top" | "bottom";
  /**
   * Renders through `Surface` at this level. Omit for a bare element — the
   * two bars that paint themselves `bg-surface` rather than taking a surface.
   */
  level?: "flat" | "outline" | "raised" | "band";
  /** `aside` or `section` where the content warrants a landmark. */
  as?: ElementType;
  className?: string;
  children: ReactNode;
} & Record<string, unknown>) {
  // The whole point of the component: one definition of where a page bar
  // sits, and one of how high it floats.
  const pinned = `sticky ${edge === "top" ? "top-0" : "bottom-0"} z-(--z-page-sticky)`;

  if (level !== undefined) {
    return (
      <Surface {...rest} level={level} as={as} className={`${pinned} ${className}`}>
        {children}
      </Surface>
    );
  }

  const Tag = as;
  return (
    <Tag {...rest} className={`${pinned} ${className}`}>
      {children}
    </Tag>
  );
}
