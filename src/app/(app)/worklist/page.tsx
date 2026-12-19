import { redirect } from "next/navigation";

import { retiredRouteHref } from "@/features/operations/retired-route";

/**
 * Retired — this queue is the `laboratory` tab of `/operations` (§S.4.5).
 *
 * Kept as a redirect rather than deleted: this path is in bookmarks, in the
 * browser history of every person who used it, and in links this codebase
 * cannot reach. The filters on it are carried across whole, so a saved link
 * lands on the same set of rows it always did.
 *
 * A server-side `replace`, so the retired path does not sit in the history
 * stack waiting for Back to bounce off it.
 */
export default async function RetiredLaboratoryRoute({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  redirect(retiredRouteHref("laboratory", await searchParams));
}
