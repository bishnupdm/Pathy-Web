import Link from "next/link";

import { EmptyState } from "@/components/ui/data-table";
import { PageHeader } from "@/components/ui/page-header";

/**
 * A route inside the authenticated area that does not exist —
 * docs/DESIGN.md §49.
 *
 * ## It says "does not exist here", carefully
 *
 * A record belonging to another laboratory is answered **404, never 403**,
 * because a 403 confirms the record exists (AGENTS.md; docs/MULTI_TENANCY.md).
 * A user who mistypes a URL and one who follows a link to another tenant's
 * record must therefore see the same thing, and this wording works for
 * both without hinting which happened.
 *
 * It renders inside the shell, so the navigation stays available — a dead
 * end with no way out is the thing a 404 screen exists to avoid.
 */
export default function NotFound() {
  return (
    <div className="flex flex-col gap-xl">
      <PageHeader title="Not found" />

      <div className="rounded-xl border border-border bg-surface px-xxl py-huge">
        <EmptyState
          title="That page does not exist in this laboratory."
          description="The address may be mistyped, or the record may belong to somewhere you do not have access to."
          action={
            <Link
              href="/dashboard"
              className="text-body text-primary transition-colors duration-fast hover:underline"
            >
              Back to the dashboard
            </Link>
          }
        />
      </div>
    </div>
  );
}
