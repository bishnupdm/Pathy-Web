/**
 * Spacing tokens — docs/DESIGN.md §10. 4px base unit.
 *
 * Common usage:
 *   icon gap 4–8 · form field gap 16 · card padding 20–24
 *   table cell padding 12–16 · section gap 24–32 · page padding 24–32
 */

export const spacing = {
  xs: "var(--spacing-xs)",
  sm: "var(--spacing-sm)",
  md: "var(--spacing-md)",
  lg: "var(--spacing-lg)",
  xl: "var(--spacing-xl)",
  xxl: "var(--spacing-xxl)",
  xxxl: "var(--spacing-xxxl)",
  huge: "var(--spacing-huge)",
  section: "var(--spacing-section)",
  largeSection: "var(--spacing-large-section)",
} as const;

/** Border radius — DESIGN.md §11. Pill is for badges, tags and filters only. */
export const radius = {
  xs: "var(--radius-xs)",
  sm: "var(--radius-sm)",
  md: "var(--radius-md)",
  lg: "var(--radius-lg)",
  xl: "var(--radius-xl)",
  pill: "var(--radius-pill)",
} as const;

/** Control sizing — DESIGN.md §19, §21, §57. */
export const control = {
  heightDesktop: "var(--control-height-desktop)",
  heightMobile: "var(--control-height-mobile)",
  minTouchTarget: "var(--control-min-touch-target)",
} as const;

export type SpacingToken = keyof typeof spacing;
export type RadiusToken = keyof typeof radius;
