/**
 * Which laboratory, and where in it — docs/DESIGN.md §13, §14, §63.
 *
 * The rail used to accept `tenantCode` and render only the branch, behind a
 * leading separator with nothing before it; the mobile drawer rendered only
 * the code. So the two disagreed about identity, and the desktop rail — which
 * is what every operational user looks at — never named the laboratory at
 * all. In a multi-tenant system that is how somebody edits the wrong one
 * (`app/(app)/layout.tsx`: "a user who has forgotten which laboratory they
 * are working in is one click from editing the wrong one").
 *
 * One function rather than the same expression in two components, for the
 * reason `isVisible` in `nav-items.ts` is one function: the rail and the
 * drawer must not be able to drift apart again.
 *
 * It is a formatter and nothing else. Tenant resolution stays where it is —
 * the code comes from the session's active membership and the branch label
 * from `BranchProvider`, neither of which this knows or cares about.
 */

/**
 * `ALPHA · Andheri`, `ALPHA`, `Andheri`, or an empty string.
 *
 * Empty parts are dropped rather than joined, so a missing branch cannot
 * produce a dangling separator and a caller with neither gets a value it can
 * test and omit. Callers must not render an empty string as a paragraph —
 * that is the blank line this was written to remove.
 */
export function tenantIdentity(tenantCode: string, branchLabel: string): string {
  return [tenantCode, branchLabel]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" · ");
}
