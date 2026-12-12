"use client";

import Link from "next/link";
import { ListChecks, Printer, UserPlus, type LucideIcon } from "lucide-react";

import { useAuth } from "@/lib/auth-context";
import { registrationDestination } from "@/components/shell/nav-items";
import { Surface } from "@/components/ui/surface";

/**
 * Where a shift starts — docs/UI_IMPLEMENTATION_PLAN.md §E.3.
 *
 * ## Deliberately four, and deliberately bounded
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
    // The fallback. `registrationDestination` upgrades it to the
    // workspace for a caller the rail would offer it to (PRA-030).
    href: "/patients",
    label: "Register a patient",
    description: "Search first — a duplicate is two histories that never meet.",
    permission: "patient:create",
    icon: UserPlus,
  },
  {
    id: "labels",
    href: "/samples/labels",
    label: "Print sample labels",
    description: "A tray at a time, onto part-used A4 stock.",
    permission: "sample:read",
    icon: Printer,
  },
  {
    id: "worklist",
    href: "/worklist",
    // As the rail names it (UI-18).
    label: "Open the laboratory worklist",
    description: "Everything the laboratory still owes, oldest and most urgent first.",
    permission: "result:read",
    icon: ListChecks,
  },
];

export function QuickActions() {
  const { can } = useAuth();
  // Visibility is unchanged — `patient:create` still decides whether the
  // register action is offered at all. Only its destination is resolved.
  const registerHref = registrationDestination(can);
  const actions = ACTIONS.filter((action) => can(action.permission)).map((action) =>
    action.id === "register" ? { ...action, href: registerHref } : action,
  );

  if (actions.length === 0) return null;

  return (
    <Surface level="outline" as="section" aria-labelledby="quick-actions-heading">
      <h2
        id="quick-actions-heading"
        className="border-b border-border px-xl py-md text-card-title text-ink"
      >
        Start
      </h2>

      <ul>
        {actions.map((action) => {
          const Icon = action.icon;
          return (
            <li key={action.id} className="border-b border-border last:border-b-0">
              <Link
                href={action.href}
                className="flex gap-md px-xl py-md transition-colors duration-fast hover:bg-primary-soft/40"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary">
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-body text-ink">{action.label}</span>
                  <span className="mt-xs block text-caption text-ink-muted">
                    {action.description}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      {/* Teaching the shortcut, not offering a fifth action: the palette
          lives in the shell and opening it from here would mean threading a
          callback through the layout for one hint. */}
      <p className="border-t border-border px-xl py-sm text-caption text-ink-muted">
        Press{" "}
        <kbd className="rounded-sm border border-border bg-surface-subtle px-xs font-sans">⌘K</kbd>{" "}
        to search patients, orders and specimens from anywhere.
      </p>
    </Surface>
  );
}
