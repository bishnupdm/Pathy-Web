/**
 * Breakpoints — docs/DESIGN.md §54.
 *
 * Numeric px values (not `var(…)`) because these are consumed by
 * `matchMedia` and layout logic, where a CSS custom property cannot resolve.
 */

export const breakpoint = {
  mobileMax: 767,
  tablet: 768,
  tabletMax: 1023,
  desktop: 1024,
  wide: 1440,
} as const;

export const mediaQuery = {
  mobile: `(max-width: ${breakpoint.mobileMax}px)`,
  tablet: `(min-width: ${breakpoint.tablet}px) and (max-width: ${breakpoint.tabletMax}px)`,
  desktop: `(min-width: ${breakpoint.desktop}px)`,
  wide: `(min-width: ${breakpoint.wide}px)`,
  reducedMotion: "(prefers-reduced-motion: reduce)",
} as const;

export type BreakpointToken = keyof typeof breakpoint;
