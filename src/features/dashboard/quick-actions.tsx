"use client";

import Link from "next/link";
import { ArrowRight, ListChecks, Printer, UserPlus, type LucideIcon } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { tabHref } from "@/features/operations/tabs";

/**
 * Where a shift starts — docs/UI_IMPLEMENTATION_PLAN.md §E.3.
 *
 * ## Deliberately short, and deliberately bounded
 *
 * Two of these go where the rail also goes, which is a duplication worth
 * being explicit about: a dashboard is where people arrive cold, and the
 * rail is where they navigate once they know what they are doing. The
 * duplication earns its place only while the list stays this short.
 *
 * **It must not grow into a second navigation.** That is §84's "deep nested
 * navigation" arriving by the back door, and the rail is already the one
 * list of where things are. A new entry here needs a reason beyond "it is
 * also a page".
 *
 * Printing labels is the clearest case for including it: `/samples/labels`
 * is not in the rail at all, because it is an action rather than a place.
 *
 * A row above the queues rather than a column beside them: at every width it
 * is then reached before the lists, and the lists get the page.
 *
 * Every action is filtered by the permission its screen requires. `can(...)`
 * is for rendering and authorises nothing — the server refuses regardless.
 */
interface QuickAction {
  /** Stable across a permission-dependent `href`, and the render key. */
  id: string;
  href: string;
  label: string;
  description: string;
  permission: string;
  icon: LucideIcon;
}

const ACTIONS: readonly QuickAction[] = [
  {
    id: "register",
    // The patient list: searching first is the act, and registering is the
    // button on it that opens the form.
    href: "/patients",
    label: "Register a patient",
    description: "Search first, to avoid a duplicate.",
    permission: "patient:create",
    icon: UserPlus,
  },
  {
    id: "labels",
    href: "/samples/labels",
    label: "Print sample labels",
    description: "A tray at a time, onto A4 stock.",
    permission: "sample:read",
    icon: Printer,
  },
  {
    id: "worklist",
    href: tabHref("laboratory"),
    // As the rail names it (UI-18).
    label: "Open the laboratory worklist",
    description: "Most urgent first, then oldest.",
    permission: "result:read",
    icon: ListChecks,
  },
];

export function QuickActions() {
  const { can } = useAuth();
  const actions = ACTIONS.filter((action) => can(action.permission));

  if (actions.length === 0) return null;

  return (
    <nav aria-label="Quick actions">
      <ul className="grid gap-md tablet:auto-cols-fr tablet:grid-flow-col">
        {actions.map((action) => {
          const Icon = action.icon;
          return (
            <li key={action.id} className="min-w-0">
              <Link
                href={action.href}
                className="group flex h-full items-center gap-md rounded-xl border border-border bg-surface px-lg py-md transition-colors duration-fast hover:border-border-strong"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary">
                  <Icon aria-hidden="true" className="size-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-body font-medium text-ink">{action.label}</span>
                  <span className="block text-caption text-ink-muted">{action.description}</span>
                </span>
                <ArrowRight
                  aria-hidden="true"
                  className="size-4 shrink-0 text-ink-muted transition-transform duration-fast group-hover:translate-x-0.5"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
