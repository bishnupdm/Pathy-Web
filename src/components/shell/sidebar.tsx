"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { ChevronDown, PanelLeftClose, PanelLeftOpen } from "lucide-react";

import { appConfig } from "@/config/app";
import { BrandLockup } from "./brand-lockup";
import { isActive, isVisible, NAV_GROUPS } from "./nav-items";
import { QuickBillButton } from "./quick-bill";
import type { NavItem } from "./nav-items";
import { tenantIdentity } from "./tenant-identity";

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

  /** Which laboratory, and where in it. Shared with the mobile drawer. */
  const identity = tenantIdentity(tenantCode, branchLabel);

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
          "flex shrink-0 items-center border-b border-sidebar-border py-lg " +
          (collapsed ? "justify-center px-sm" : "px-lg")
        }
      >
        {collapsed ? (
          // 72px has no room for the identity line, so the `title` carries it
          // — the same affordance this state already used for the product
          // name. The `sr-only` copy beside it is because `title` is not
          // reliably announced, and a collapsed rail must still be able to
          // say which laboratory it belongs to.
          <span
            title={identity === "" ? appConfig.shortName : `${appConfig.shortName} · ${identity}`}
          >
            <BrandLockup wordmark={false} />
            {identity === "" ? null : <span className="sr-only-label">{identity}</span>}
          </span>
        ) : (
          <div className="min-w-0">
            <BrandLockup wordmark />
            {/* The laboratory's code, not its name: the session payload
                carries `tenantCode` and no display name, and widening the
                API for a label is not this phase's call
                (docs/UI_IMPLEMENTATION_PLAN.md §O.1). The branch joins it
                through `tenantIdentity`, which the mobile drawer also reads
                so the two cannot say different things.

                Omitted entirely when there is nothing to say: an empty
                paragraph still occupies its `mt-sm`, which is the blank line
                a single-branch membership used to get. */}
            {identity === "" ? null : (
              <p className="mt-sm truncate text-caption text-sidebar-ink">{identity}</p>
            )}
          </div>
        )}
      </div>

      <QuickBillButton collapsed={collapsed} onHoverLabel={handleHoverLabel} />

      <nav
        aria-label="Main navigation"
        onScroll={() => setTooltip(null)}
        className="sidebar-scroll flex min-h-0 flex-1 flex-col gap-md overflow-y-auto p-sm"
      >
        {groups.map((group) => {
          const closed = group.collapsible && closedGroups.includes(group.id);
          // A closed group hides its entries, the current page among them,
          // and the rail then shows nothing at all marked `aria-current`.
          const holdsCurrent = closed && group.items.some((i) => isActive(pathname, i.href));

          return (
            // No gap between rows: the group's own label and the `gap-md`
            // between groups carry the grouping, and 4px × 23 entries is
            // most of a screenful of scrolling in a rail this long.
            <div key={group.id} className="flex flex-col">
              {collapsed ? (
                <p className="sr-only-label">{group.label}</p>
              ) : group.collapsible ? (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={!closed}
                  className={
                    "flex items-center justify-between gap-sm rounded-md px-sm pb-xs text-caption font-medium text-sidebar-ink transition-colors duration-fast"
                  }
                >
                  <span className="flex items-center gap-xs">
                    {group.label}
                    {/* The mark is the whole signal, not half of it. The
                        heading used to brighten from `sidebar-ink-muted` to
                        `sidebar-ink` as well; every rail label is now white,
                        so the dot and the phrase carry it alone — which is
                        what WCAG 1.4.1 asks for anyway. */}
                    {holdsCurrent ? (
                      <>
                        <span aria-hidden="true" className="size-1.5 rounded-pill bg-sidebar-ink" />
                        <span className="sr-only-label">contains the current page</span>
                      </>
                    ) : null}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className={
                      "size-3 transition-transform duration-fast " + (closed ? "-rotate-90" : "")
                    }
                  />
                </button>
              ) : (
                <p className="px-sm pb-xs text-caption font-medium text-sidebar-ink">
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
            "pointer-events-none fixed z-(--z-overlay) -translate-y-1/2 whitespace-nowrap rounded-md " +
            "border border-border bg-surface px-sm py-xs text-small text-ink shadow-popover"
          }
        >
          {tooltip.label}
        </span>
      ) : null}

      {/* The foot: the connection indicator beside the collapse toggle, one
          row. Moved down from the header, which shared a row with the brand
          tile — a 36px chip with no room beside it to spare at 72px
          collapsed, so the toggle was what got clipped. Down here it is the
          rail's own last row, same left edge as every entry above it, and
          icon-only so the two sit comfortably side by side even at 72px. */}
      <div
        className={
          "flex shrink-0 items-center border-t border-sidebar-border py-md " +
          (collapsed ? "justify-center gap-sm px-sm" : "justify-between gap-sm px-lg")
        }
      >
        {footer}

        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-pressed={collapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="shrink-0 rounded-md p-xs text-sidebar-ink transition-colors duration-fast hover:bg-sidebar-ink/6"
        >
          {collapsed ? (
            <PanelLeftOpen aria-hidden="true" className="size-4" />
          ) : (
            <PanelLeftClose aria-hidden="true" className="size-4" />
          )}
          <span className="sr-only-label">{collapsed ? "Expand sidebar" : "Collapse sidebar"}</span>
        </button>
      </div>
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

  const waiting = badge !== undefined && badge > 0;

  function show(event: { currentTarget: HTMLAnchorElement }) {
    // Collapsed hides the count with the label, so the tooltip carries it:
    // the dot on the icon says something is waiting, this says how much.
    if (collapsed) {
      onHoverLabel(
        waiting ? `${item.label} · ${badge}` : item.label,
        event.currentTarget.getBoundingClientRect(),
      );
    }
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
        // `px-sm` rather than `px-md`: it puts the icon column on 16px, the
        // same left edge as the brand tile, the group labels and the foot.
        "flex items-center gap-sm rounded-md py-sm text-body transition-colors duration-fast " +
        (collapsed ? "justify-center px-sm" : "px-sm") +
        " " +
        (active
          ? // Active state is the fill plus `aria-current` (DESIGN.md §14) —
            // no left rule.
            "bg-sidebar-active-bg font-medium text-sidebar-ink"
          : // Hover is deliberately weaker than the active fill. Both wore
            // `sidebar-active-bg` before, so passing the pointer down the
            // rail made every row impersonate the current page. An alpha
            // modifier on `sidebar-ink` rather than a sixth rail token —
            // the active badge below already takes one.
            "text-sidebar-ink hover:bg-sidebar-ink/6")
      }
    >
      <span className="relative shrink-0">
        <Icon aria-hidden="true" className="size-4" />
        {/* Collapsing takes the count pill away with the label, and the
            count is the one thing on the row that is time-sensitive — a
            collapsed rail said nothing at all about work waiting. The dot
            keeps the signal; the tooltip and the `sr-only` pill below keep
            the number. */}
        {collapsed && waiting ? (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 size-1.5 rounded-pill bg-sidebar-ink"
          />
        ) : null}
      </span>
      <span className={collapsed ? "sr-only-label" : "min-w-0 flex-1 truncate"}>{item.label}</span>

      {/* Omitted, never zeroed: the dashboard leaves a section out entirely
          when the caller cannot see it, and a "0" here would claim the queue
          is clear when it means "I cannot tell" (docs/PHASES.md §25). */}
      {!waiting ? null : (
        <span
          className={
            "shrink-0 rounded-pill px-xs text-caption tabular-nums " +
            (collapsed
              ? "sr-only-label"
              : active
                ? "bg-sidebar-ink/16 text-sidebar-ink"
                : "bg-sidebar-active-bg text-sidebar-ink")
          }
        >
          {badge}
        </span>
      )}
    </Link>
  );
}
