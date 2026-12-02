"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { useAuth } from "@/lib/auth-context";
import { Surface } from "@/components/ui/surface";
import { currentView, viewHref, visibleViews } from "./definitions";

/**
 * The operational queues, as a strip on the screen that owns them —
 * docs/UI_IMPLEMENTATION_PLAN.md §S.6.4, Phase UI-15.
 *
 * Before this, the laboratory's queues existed only as filter positions on
 * four generic lists (§R.2 A-1): a verifier who had just signed the last
 * result had no list telling them a report was now due, and nobody could
 * see the queues *as a set* from anywhere. This is that set — on all four
 * screens, so the next piece of work is one click away from the last.
 *
 * ## Links, not controls
 *
 * Every pill is a real `<Link>` to a real URL. That is what makes a queue
 * shareable, bookmarkable, middle-clickable and restorable on reload
 * (acceptance 1) — and it is why the strip sets no state of its own: the
 * screen reads its filters from the URL it landed on.
 *
 * ## No counts
 *
 * Deliberately. A count per pill is a request per pill on every one of
 * four screens, and nine requests to label a navigation strip is how a
 * queue index becomes the slowest thing on the page. The counts that matter
 * are already in two cheaper places: the rail's badges for the worklist and
 * reports (UI-18), and each screen's own `meta.total` for the queue
 * actually open.
 */
export function WorklistSurface({ className = "" }: { className?: string }) {
  const { can } = useAuth();
  const pathname = usePathname();
  const params = useSearchParams();

  const views = visibleViews(can);
  if (views.length === 0) return null;

  // One queue at most, decided for the screen rather than per pill.
  const current = currentView(pathname, params);

  return (
    <Surface
      level="band"
      as="nav"
      aria-label="Operational queues"
      className={`flex flex-wrap items-center gap-x-md gap-y-xs px-lg py-sm ${className}`}
    >
      <span className="text-label text-ink-muted">Queues</span>

      <ul className="flex flex-wrap items-center gap-xs">
        {views.map((view) => {
          const marked = view.id === current?.id;

          return (
            <li key={view.id}>
              <Link
                href={viewHref(view)}
                // The queue a person is standing in, for a screen reader as
                // well as for the eye — the raised chip is not information
                // a reader can hear (docs/DESIGN.md §6).
                aria-current={marked ? "page" : undefined}
                title={view.description}
                className={
                  "block rounded-sm px-md py-xs text-small whitespace-nowrap transition-colors duration-fast " +
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary " +
                  (marked
                    ? "bg-surface font-semibold text-ink shadow-subtle"
                    : "text-ink-secondary hover:bg-surface hover:text-ink")
                }
              >
                {view.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </Surface>
  );
}
