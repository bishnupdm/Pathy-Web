/**
 * Colour tokens — docs/DESIGN.md §5, §6, §7.
 *
 * Values are declared once in `app/globals.css`. This module exposes them to
 * TypeScript as CSS custom-property references, so inline styles, canvas /
 * chart code and component variants all resolve to the same value.
 *
 * Do not add literal hex values here. A new colour belongs in `globals.css`
 * first (DESIGN.md §90, §93: no arbitrary colours).
 *
 * Each token's contrast ratio is recorded beside its value in `globals.css`.
 * Three of them carry a floor that is a WCAG requirement rather than a
 * preference — `accent`, `warningFill` and `borderStrong` — and each says so
 * below.
 */

export const color = {
  primary: "var(--color-primary)",
  primaryHover: "var(--color-primary-hover)",
  primaryPressed: "var(--color-primary-pressed)",
  primarySoft: "var(--color-primary-soft)",

  /**
   * Soft blue accent — 3.77:1 against the surface.
   *
   * Rules, markers, chart strokes. It clears
   * the 3:1 floor for a graphical object and does **not** clear the 4.5:1
   * floor for text, so it is never a text colour (DESIGN.md §5, §94.1).
   */
  accent: "var(--color-accent)",

  canvas: "var(--color-canvas)",
  surface: "var(--color-surface)",
  surfaceSubtle: "var(--color-surface-subtle)",
  /** The band at the head of a card. Never `inkMuted` on it: 4.45:1. */
  cardHeader: "var(--color-card-header)",
  /** A table's column headings. */
  tableHeader: "var(--color-table-header)",
  /** A block standing in for something still loading. */
  skeleton: "var(--color-skeleton)",

  ink: "var(--color-ink)",
  inkSecondary: "var(--color-ink-secondary)",
  inkMuted: "var(--color-ink-muted)",
  /** Disabled text only — 3.93:1, which WCAG 1.4.3 exempts (DESIGN.md §94.1). */
  inkDisabled: "var(--color-ink-disabled)",

  border: "var(--color-border)",
  /**
   * The boundary of every input, select, textarea and secondary button.
   *
   * WCAG 1.4.11 requires 3:1 for a control boundary; this is 3.63:1 on the
   * surface and 3.36:1 on the canvas. Lightening it re-opens the failure it
   * was changed to fix (DESIGN.md §94.2).
   */
  borderStrong: "var(--color-border-strong)",

  success: "var(--color-success)",
  successSoft: "var(--color-success-soft)",
  warning: "var(--color-warning)",
  warningSoft: "var(--color-warning-soft)",
  /** Amber fill — 1.82:1. Bars, dots and chart marks. Never text, never an icon. */
  warningFill: "var(--color-warning-fill)",
  error: "var(--color-error)",
  errorSoft: "var(--color-error-soft)",
  info: "var(--color-info)",
  infoSoft: "var(--color-info-soft)",
} as const;

/**
 * The dark navigation rail (DESIGN.md §5, §14).
 *
 * Its own object rather than more entries in `color`, because these are the
 * only tokens in the system that assume a dark background behind them —
 * `sidebarInk` on the canvas would be white on off-white. Nothing outside
 * the rail may use them.
 *
 * This is not dark mode. A future dark mode needs its own full token set,
 * and would have to revisit these: a dark rail against a dark canvas loses
 * the framing that justifies it (DESIGN.md §83).
 */
export const sidebarColor = {
  /** The head of the rail's descent, and the colour every ratio below is
   * measured against. */
  background: "var(--color-sidebar)",
  /** The foot of it. Consumers want `.bg-sidebar-gradient`, which pairs the
   * two; this is here so the pair has no literal outside `globals.css`. */
  deepBackground: "var(--color-sidebar-deep)",
  /** 11.61:1 at the head of the rail, 16.81:1 at its foot. */
  ink: "var(--color-sidebar-ink)",
  /** 5.40:1 at the head of the rail, 7.82:1 at its foot. */
  inkMuted: "var(--color-sidebar-ink-muted)",
  activeBackground: "var(--color-sidebar-active-bg)",
  border: "var(--color-sidebar-border)",
  /** The connection dot at the foot. */
  online: "var(--color-sidebar-online)",
  /** The `.sidebar-scroll` thumb, at rest and on hover. */
  scrollbar: "var(--color-sidebar-scrollbar)",
  scrollbarHover: "var(--color-sidebar-scrollbar-hover)",
} as const;

/**
 * Business status palette (DESIGN.md §6).
 *
 * Colour alone never communicates status — every consumer must also render
 * the status text, and an icon or tooltip where the meaning is ambiguous.
 */
export const statusColor = {
  neutral: { bg: "var(--color-status-neutral-bg)", fg: "var(--color-status-neutral-fg)" },
  pending: { bg: "var(--color-status-pending-bg)", fg: "var(--color-status-pending-fg)" },
  processing: { bg: "var(--color-status-processing-bg)", fg: "var(--color-status-processing-fg)" },
  submitted: { bg: "var(--color-status-submitted-bg)", fg: "var(--color-status-submitted-fg)" },
  verification: {
    bg: "var(--color-status-verification-bg)",
    fg: "var(--color-status-verification-fg)",
  },
  verified: { bg: "var(--color-status-verified-bg)", fg: "var(--color-status-verified-fg)" },
  completed: { bg: "var(--color-status-completed-bg)", fg: "var(--color-status-completed-fg)" },
  rejected: { bg: "var(--color-status-rejected-bg)", fg: "var(--color-status-rejected-fg)" },
  cancelled: { bg: "var(--color-status-cancelled-bg)", fg: "var(--color-status-cancelled-fg)" },
} as const;

/**
 * Synchronisation status palette (DESIGN.md §7).
 *
 * Kept deliberately separate from `statusColor`: business state and sync
 * state are different concepts and must never be merged into one badge
 * (PRD.md §16, ARCHITECTURE.md §19).
 */
export const syncColor = {
  offline: { bg: "var(--color-sync-offline-bg)", fg: "var(--color-sync-offline-fg)" },
  syncing: { bg: "var(--color-sync-syncing-bg)", fg: "var(--color-sync-syncing-fg)" },
  synced: { bg: "var(--color-sync-synced-bg)", fg: "var(--color-sync-synced-fg)" },
  error: { bg: "var(--color-sync-error-bg)", fg: "var(--color-sync-error-fg)" },
  conflict: { bg: "var(--color-sync-conflict-bg)", fg: "var(--color-sync-conflict-fg)" },
} as const;

export type ColorToken = keyof typeof color;
export type SidebarColorToken = keyof typeof sidebarColor;
export type StatusTone = keyof typeof statusColor;
export type SyncTone = keyof typeof syncColor;
