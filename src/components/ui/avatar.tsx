/**
 * The signed-in person, as a circle — docs/DESIGN.md §15, §61.
 *
 * ## The initials come from an email address
 *
 * `GET /auth/me` returns no display name, so there is nothing else to derive
 * them from. That is a recorded product gap rather than an oversight
 * (docs/UI_IMPLEMENTATION_PLAN.md §O.1), and nothing here may be written to
 * depend on a name existing.
 *
 * It lives here rather than inside the user menu because the menu and the
 * profile screen both render it. Two copies would be two chances for the
 * same person to be initialled differently in the header and on their own
 * page.
 *
 * Always `aria-hidden`: every caller already renders the address beside it,
 * and two letters read aloud are noise.
 */
const SIZES = {
  /** The header menu's trigger. */
  sm: "size-7 text-caption",
  /** The identity block at the head of the profile screen. */
  lg: "size-12 text-section-title",
} as const;

/**
 * Two letters for `r.nair@lab.test`, two for `tech@lab.test`.
 *
 * Splits the local part on the separators an address actually uses, and
 * falls back to its first two characters. Never empty: an empty circle reads
 * as a rendering fault.
 */
export function initialsFromEmail(email: string): string {
  const local = email.split("@")[0] ?? email;
  const parts = local.split(/[._-]+/).filter(Boolean);

  return parts.length >= 2
    ? `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`
    : local.slice(0, 2) || "?";
}

export function Avatar({ email, size = "sm" }: { email: string; size?: keyof typeof SIZES }) {
  return (
    <span
      aria-hidden="true"
      className={
        "flex shrink-0 items-center justify-center rounded-pill bg-primary-soft " +
        `font-semibold text-primary uppercase ${SIZES[size]}`
      }
    >
      {initialsFromEmail(email)}
    </span>
  );
}
