/**
 * Motion tokens — docs/DESIGN.md §59.
 *
 * Animation is functional only: drawers, modals, dropdowns, state
 * transitions and loading feedback. `prefers-reduced-motion` is honoured
 * globally in `app/globals.css`.
 */

export const duration = {
  fast: "var(--duration-fast)",
  default: "var(--duration-default)",
  slow: "var(--duration-slow)",
} as const;

export type DurationToken = keyof typeof duration;
