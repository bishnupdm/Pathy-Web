/**
 * Elevation tokens — docs/DESIGN.md §12.
 *
 * The application leans on borders and surface contrast rather than depth.
 * Coloured, glowing or decorative shadows are not permitted (§84).
 */

export const elevation = {
  none: "none",
  subtle: "var(--shadow-subtle)",
  card: "var(--shadow-card)",
  popover: "var(--shadow-popover)",
  dialog: "var(--shadow-dialog)",
} as const;

export type ElevationToken = keyof typeof elevation;
