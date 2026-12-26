/**
 * The signed-in person, as a circle — docs/DESIGN.md §15, §61.
 *
 * Initials come from their name, and from the address they sign in with when
 * no name is recorded.
 *
 * It lives here rather than inside the user menu because the menu and the
 * profile screen both render it. Two copies would be two chances for the
 * same person to be initialled differently in the header and on their own
 * page.
 *
 * Always `aria-hidden`: every caller already names the person beside it,
 * and two letters read aloud are noise.
 */
const SIZES = {
  /** The header menu's trigger. */
  sm: "size-8 text-caption",
  /** The header menu's identity block. */
  lg: "size-12 text-section-title",
  /** The person's own account page. */
  xl: "size-16 text-page-title",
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

/** `Asha Rao` is AR and `Asha` is A. Null when there is no name to read. */
export function initialsFromName(name: string | undefined): string | null {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  if (first === undefined) return null;
  const last = parts.length > 1 ? parts[parts.length - 1] : undefined;
  return `${[...first][0] ?? ""}${last === undefined ? "" : ([...last][0] ?? "")}`;
}

export function Avatar({
  name,
  email,
  size = "sm",
}: {
  name?: string;
  email: string;
  size?: keyof typeof SIZES;
}) {
  return (
    <span
      aria-hidden="true"
      className={
        "flex shrink-0 items-center justify-center rounded-pill bg-primary-soft " +
        `font-semibold text-primary uppercase ${SIZES[size]}`
      }
    >
      {initialsFromName(name) ?? initialsFromEmail(email)}
    </span>
  );
}
