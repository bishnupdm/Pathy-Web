"use client";

import { useCallback, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronDown, PanelLeftClose, PanelLeftOpen } from "lucide-react";

import { appConfig } from "@/config/app";
import { isActive, isVisible, NAV_GROUPS } from "./nav-items";
import type { NavItem } from "./nav-items";

/**
 * The navigation rail — docs/DESIGN.md §14.
 *
 * Dark, in the brand green, for the reasons §14 records: it is the only
 * place the brand can live without colouring the data; it frames the warm
 * canvas so content reads as paper on a desk; and it is more legible than
 * the light rail it replaces — white on the rail is 11.61:1 against the
 * 4.6:1 the old muted labels managed.
 *
 * Its surface is `.bg-sidebar-gradient` — `sidebar` descending to
 * `sidebar-deep`, the one gradient §5 allows and the only one in the
 * application. It deepens downward on purpose: contrast against both ink
 * tokens can then only improve from the figures §14 publishes, which are
 * measured at the head. The stops live in `globals.css` with every other
 * literal, and `mobile-nav.tsx` wears the same class — if one moves, both
 * do.
 *
 * Everything the previous inline sidebar guaranteed is preserved: the
 * permission filter, `aria-current="page"`, the 72px collapsed state, and
 * the collapse preference in `localStorage`.
 */

// A UI preference, not application data, so `localStorage` rather than the
// offline database (AGENTS.md). Unchanged key: an operator who collapsed the
// rail before this rewrite keeps it collapsed after.
const COLLAPSED_KEY = "lms.sidebar.collapsed";
const GROUPS_KEY = "lms.sidebar.collapsedGroups";

/**
 * Reads a stored preference, safely on the server and in a browser that
 * refuses storage (a private window, or site data blocked).
 *
 * Read in a lazy initialiser rather than an effect — the pattern the
 * previous inline sidebar used, and the one `react-hooks/set-state-in-effect`
 * allows. Setting it from an effect would render once with the default and
 * then again with the stored value, so a collapsed rail would visibly
 * expand and re-collapse on every load.
 */
function readPreference<T>(key: string, parse: (raw: string) => T, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : parse(raw);
  } catch {
    return fallback;
  }
}

export function useSidebarCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(() =>
    readPreference(COLLAPSED_KEY, (raw) => raw === "1", false),
  );

  const toggle = useCallback(() => {
    setCollapsed((previous) => {
      const next = !previous;
      try {
        window.localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        // As above.
      }
      return next;
    });
  }, []);

  return [collapsed, toggle];
}

export interface NavBadges {
  worklist?: number;
  reports?: number;
  deliveries?: number;
}

export function Sidebar({
  pathname,
  can,
  tenantCode,
  branchLabel,
  collapsed,
  onToggleCollapsed,
  badges,
  footer,
}: {
  pathname: string;
  can: (permission: string) => boolean;
  tenantCode: string;
  /** The selected branch, or a summary of the grant. */
  branchLabel: string;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  badges: NavBadges;
  /** The connection indicator, pinned to the foot. */
  footer?: React.ReactNode;
}) {
  const [closedGroups, setClosedGroups] = useState<readonly string[]>(() =>
    readPreference<readonly string[]>(
      GROUPS_KEY,
      (raw) => {
        const parsed: unknown = JSON.parse(raw);
        // Stored by this component, but it is still input from outside the
        // program's control — a hand-edited value must not crash the rail.
        return Array.isArray(parsed) ? parsed.filter((v) => typeof v === "string") : [];
      },
      [],
    ),
  );

  // The collapsed rail's label tooltip. Rendered with `position: fixed`
  // rather than the native `title` attribute: `<nav>` scrolls vertically
  // (`overflow-y-auto`), and CSS has no way to clip one axis of a box while
  // leaving the other visible — any `absolute` popup anchored inside it
  // would be clipped at the 72px rail edge. `fixed` escapes that because
  // nothing here creates a containing block for it (no `transform` on an
  // ancestor), so one tooltip, positioned from the hovered link's own rect,
  // is kept here rather than per-link.
  const [tooltip, setTooltip] = useState<{ label: string; top: number; left: number } | null>(null);
  const handleHoverLabel = useCallback((label: string | null, rect?: DOMRect) => {
    setTooltip(
      label && rect ? { label, top: rect.top + rect.height / 2, left: rect.right + 8 } : null,
    );
  }, []);

  function toggleGroup(id: string) {
    setClosedGroups((previous) => {
      const next = previous.includes(id)
        ? previous.filter((value) => value !== id)
        : [...previous, id];
      try {
        window.localStorage.setItem(GROUPS_KEY, JSON.stringify(next));
      } catch {
        // As above.
      }
      return next;
    });
  }

  const groups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => isVisible(item, can)),
  })).filter((group) => group.items.length > 0);

  return (
    <aside
      className={
        "no-print hidden shrink-0 flex-col overflow-hidden bg-sidebar-gradient " +
        "transition-[width] duration-default tablet:flex " +
        (collapsed ? "w-[72px]" : "w-[232px]")
      }
    >
      <div
        className={
          "flex shrink-0 items-center gap-sm border-b border-sidebar-border py-lg " +
          (collapsed ? "justify-center px-sm" : "justify-between px-lg")
        }
      >
        {collapsed ? (
          <div
            className="flex size-9 shrink-0 items-center justify-center rounded-md bg-surface"
            title={appConfig.shortName}
          >
            <Image
              src="/IconLogo.png"
              alt={appConfig.shortName}
              width={126}
              height={138}
              className="h-7 w-auto"
              priority
            />
          </div>
        ) : (
          <div className="min-w-0">
            <div className="flex w-fit shrink-0 items-center gap-xs rounded-md bg-surface px-xs py-xs">
              <Image
                src="/IconLogo.png"
                alt=""
                width={126}
                height={138}
                className="h-6 w-auto"
                priority
              />
              <Image
                src="/NameLogo.png"
                alt={appConfig.shortName}
                width={490}
                height={139}
                className="h-6 w-auto"
                priority
              />
            </div>
            {/* The laboratory's code, not its name: the session payload
                carries `tenantCode` and no display name, and widening the
                API for a label is not this phase's call
                (docs/UI_IMPLEMENTATION_PLAN.md §O.1). */}
            <p className="mt-xs truncate text-caption text-sidebar-ink-muted">
              {tenantCode}
              {branchLabel ? ` · ${branchLabel}` : ""}
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-pressed={collapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="shrink-0 rounded-md p-xs text-sidebar-ink-muted transition-colors duration-fast hover:bg-sidebar-active-bg hover:text-sidebar-ink"
        >
          {collapsed ? (
            <PanelLeftOpen aria-hidden="true" className="size-4" />
          ) : (
            <PanelLeftClose aria-hidden="true" className="size-4" />
          )}
        </button>
      </div>

      <nav
        aria-label="Main navigation"
        onScroll={() => setTooltip(null)}
        className="sidebar-scroll flex min-h-0 flex-1 flex-col gap-xs overflow-y-auto p-sm"
      >
        {groups.map((group) => {
          const closed = group.collapsible && closedGroups.includes(group.id);

          return (
            <div key={group.id} className="flex flex-col gap-xs">
              {collapsed ? (
                <p className="sr-only-label">{group.label}</p>
              ) : group.collapsible ? (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={!closed}
                  className="flex items-center justify-between gap-sm rounded-md px-md pt-md pb-xs text-caption font-semibold text-sidebar-ink-muted transition-colors duration-fast hover:text-sidebar-ink"
                >
                  {group.label}
                  <ChevronDown
                    aria-hidden="true"
                    className={
                      "size-3 transition-transform duration-fast " + (closed ? "-rotate-90" : "")
                    }
                  />
                </button>
              ) : (
                <p className="px-md pt-md pb-xs text-caption font-semibold text-sidebar-ink-muted">
                  {group.label}
                </p>
              )}

              {closed
                ? null
                : group.items.map((item) => (
                    <SidebarLink
                      key={item.href}
                      item={item}
                      active={isActive(pathname, item.href)}
                      collapsed={collapsed}
                      badge={item.badge ? badges[item.badge] : undefined}
                      onHoverLabel={handleHoverLabel}
                    />
                  ))}
            </div>
          );
        })}
      </nav>

      {tooltip ? (
        // Decorative only — the link's own content already carries the
        // accessible name (the `sr-only-label` span below), so this is not
        // wired through `aria-describedby`.
        <span
          aria-hidden="true"
          style={{ top: tooltip.top, left: tooltip.left }}
          className={
            "pointer-events-none fixed z-50 -translate-y-1/2 whitespace-nowrap rounded-md " +
            "border border-border bg-surface px-sm py-xs text-small text-ink shadow-popover"
          }
        >
          {tooltip.label}
        </span>
      ) : null}

      {footer ? (
        <div
          className={
            "shrink-0 border-t border-sidebar-border py-md " + (collapsed ? "px-sm" : "px-lg")
          }
        >
          {footer}
        </div>
      ) : null}
    </aside>
  );
}

function SidebarLink({
  item,
  active,
  collapsed,
  badge,
  onHoverLabel,
}: {
  item: NavItem;
  active: boolean;
  collapsed: boolean;
  badge?: number;
  /** Reports this link's label and rect on hover/focus, null on leave/blur. */
  onHoverLabel: (label: string | null, rect?: DOMRect) => void;
}) {
  const Icon = item.icon;

  function show(event: { currentTarget: HTMLAnchorElement }) {
    if (collapsed) onHoverLabel(item.label, event.currentTarget.getBoundingClientRect());
  }
  function hide() {
    onHoverLabel(null);
  }

  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      className={
        "flex items-center gap-sm rounded-md py-sm text-body transition-colors duration-fast " +
        (collapsed ? "justify-center px-sm" : "px-md") +
        " " +
        (active
          ? // Active state is the fill plus `aria-current` (DESIGN.md §14) —
            // no left rule.
            "bg-sidebar-active-bg font-medium text-sidebar-ink"
          : "text-sidebar-ink-muted hover:bg-sidebar-active-bg hover:text-sidebar-ink")
      }
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      <span className={collapsed ? "sr-only-label" : "min-w-0 flex-1 truncate"}>{item.label}</span>

      {/* Omitted, never zeroed: the dashboard leaves a section out entirely
          when the caller cannot see it, and a "0" here would claim the queue
          is clear when it means "I cannot tell" (docs/PHASES.md §25). */}
      {badge === undefined || badge === 0 ? null : (
        <span
          className={
            "shrink-0 rounded-pill px-xs text-caption tabular-nums " +
            (collapsed
              ? "sr-only-label"
              : active
                ? "bg-sidebar-ink/16 text-sidebar-ink"
                : "bg-sidebar-active-bg text-sidebar-ink-muted")
          }
        >
          {badge}
        </span>
      )}
    </Link>
  );
}
