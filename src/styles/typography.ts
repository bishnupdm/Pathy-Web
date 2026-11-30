/**
 * Typography tokens — docs/DESIGN.md §8, §9.
 *
 * Operational LMS screens use: page title 24px, section heading 18px,
 * body 14px, metadata 12–13px. Display (32px) is reserved for marketing
 * pages, optional dashboard KPI emphasis and print/report layouts — it must
 * not appear in ordinary application screens.
 */

export const fontFamily = {
  sans: "var(--font-sans)",
  mono: "var(--font-mono)",
} as const;

export const typography = {
  display: { fontSize: "32px", fontWeight: 700, lineHeight: 1.2, letterSpacing: "-0.4px" },
  pageTitle: { fontSize: "24px", fontWeight: 700, lineHeight: 1.3, letterSpacing: "-0.2px" },
  sectionTitle: { fontSize: "18px", fontWeight: 600, lineHeight: 1.4 },
  cardTitle: { fontSize: "16px", fontWeight: 600, lineHeight: 1.4 },
  body: { fontSize: "14px", fontWeight: 400, lineHeight: 1.5 },
  bodyStrong: { fontSize: "14px", fontWeight: 600, lineHeight: 1.5 },
  small: { fontSize: "13px", fontWeight: 400, lineHeight: 1.45 },
  caption: { fontSize: "12px", fontWeight: 400, lineHeight: 1.4 },
  label: { fontSize: "13px", fontWeight: 500, lineHeight: 1.4 },
  button: { fontSize: "14px", fontWeight: 600, lineHeight: 1.2 },

  /**
   * Dashboard tile values, and nothing else (DESIGN.md §9).
   *
   * Below `display` on purpose, so no operational screen ends up with two
   * competing largest elements. Do not mark it `data-numeric`: tabular
   * figures give every digit the width of a zero, which is right for a
   * column that must align and loose for a single large number.
   */
  metric: { fontSize: "28px", fontWeight: 700, lineHeight: 1.15, letterSpacing: "-0.3px" },

  /**
   * Narrative result sections and report preview body only — the one place
   * in the application where reading beats density (DESIGN.md §9). Pair it
   * with `measure.prose` below.
   */
  prose: { fontSize: "15px", fontWeight: 400, lineHeight: 1.7 },
} as const;

/**
 * The measure `prose` is set in — `max-w-(--measure-prose)` in markup.
 *
 * Not `--container-prose`: Tailwind's `max-w-prose` is a static 65ch
 * utility and does not read that variable, so naming it that way would
 * look like an override while changing nothing.
 */
export const measure = {
  prose: "var(--measure-prose)",
} as const;

export type TypographyToken = keyof typeof typography;
