/**
 * LMS design tokens — single import surface.
 *
 * Literal values are declared in `app/globals.css` (`@theme`); these modules
 * re-export them to TypeScript. See docs/DESIGN.md §75.
 *
 * Components must consume tokens rather than hardcoding colours, spacing or
 * radii (DESIGN.md §90).
 */

export { color, sidebarColor, statusColor, syncColor } from "./colors";
export type { ColorToken, SidebarColorToken, StatusTone, SyncTone } from "./colors";

export { fontFamily, measure, typography } from "./typography";
export type { TypographyToken } from "./typography";

export { spacing, radius, control } from "./spacing";
export type { SpacingToken, RadiusToken } from "./spacing";

export { elevation } from "./shadows";
export type { ElevationToken } from "./shadows";

export { breakpoint, mediaQuery } from "./breakpoints";
export type { BreakpointToken } from "./breakpoints";

export { duration } from "./motion";
export type { DurationToken } from "./motion";
