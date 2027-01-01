import { redirect } from "next/navigation";

/**
 * Retired — report identity is now part of Settings → Document Templates
 * (docs/UI_IMPLEMENTATION_PLAN.md §AD.11).
 *
 * Everything this screen configured is there: the letterhead became the
 * report template's header band, the address block and legal name became
 * the laboratory's shared branding, the standing footer note became the
 * footer section, and the signatory list came across unchanged.
 *
 * Kept as a redirect rather than deleted, for the reason `/reports` is: the
 * path is in bookmarks, in browsing history and in links this codebase
 * cannot reach. A server-side `replace`, so it does not sit in the history
 * stack waiting for Back to bounce off it.
 *
 * **The branch route it called is untouched.** `GET`/`PUT
 * /branches/:id/report-identity` and the signatory endpoints are still the
 * only way those fields are written — the branch is still where a
 * location's own legal name, address and accreditation live, and the new
 * tenant-wide branding is the fallback beneath them, never a replacement.
 */
export default function RetiredReportIdentityRoute() {
  redirect("/settings/document-templates/report");
}
