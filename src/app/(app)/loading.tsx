import { DetailSkeleton } from "@/components/ui/skeleton";

/**
 * The authenticated area's route-level loading state — docs/DESIGN.md §47.
 *
 * There was none. A navigation between screens showed the previous page
 * until the next one was ready, which on a slow connection reads as a click
 * that did nothing.
 *
 * A skeleton rather than a spinner, because §47 asks for one, and this
 * shape — a header and a grid of facts — is the most common of the screens
 * behind it. A screen whose own shape differs enough to matter renders its
 * own skeleton once its data is in flight; this covers the gap before the
 * screen exists at all.
 */
export default function Loading() {
  return <DetailSkeleton label="Loading" />;
}
