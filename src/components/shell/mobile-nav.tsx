"use client";

import { useRef } from "react";
import { X } from "lucide-react";

import { IconButton } from "@/components/ui/icon-button";
import { useDialog } from "@/components/ui/use-dialog";
import { BrandLockup } from "./brand-lockup";
import { QuickBillButton } from "./quick-bill";
import { isActive, isVisible, NAV_GROUPS } from "./nav-items";
import { MenuLink } from "./menu-link";
import { NAV_HEADING, navIconTone, navRowTone } from "./nav-row";
import { RailArt } from "./rail-art";
import { tenantIdentity } from "./tenant-identity";
import { ConnectionIndicator } from "./connection-indicator";

/**
 * Navigation below the tablet breakpoint — docs/DESIGN.md §14, §55.
 *
 * ## What this replaces
 *
 * A horizontally scrolling strip in the header containing **every**
 * permitted entry — up to twenty-three of them. Finding "Billing" meant
 * swiping through nine icons, and the strip also declared a second
 * `<nav aria-label="Main">` in the same document as the sidebar, so a
 * screen reader offered two identically named landmarks
 * (docs/UI_IMPLEMENTATION_PLAN.md §J.2 #8).
 *
 * It is a proper off-canvas drawer: grouped like the rail, closing on
 * navigation and on Escape, with focus trapped while open and restored to
 * the menu button on close. It wears the rail's own surface,
 * `.bg-sidebar-gradient` — the drawer *is* the rail at this breakpoint, so
 * the two share one class rather than two copies of the same stops.
 */
export function MobileNav({
  open,
  onClose,
  pathname,
  can,
  tenantCode,
  branchLabel,
}: {
  open: boolean;
  onClose: () => void;
  pathname: string;
  can: (permission: string) => boolean;
  tenantCode: string;
  /** The selected branch, or a summary of the grant. As `Sidebar`. */
  branchLabel: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialog(panelRef, { open, onClose });

  const identity = tenantIdentity(tenantCode, branchLabel);

  if (!open) return null;

  const groups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => isVisible(item, can)),
  })).filter((group) => group.items.length > 0);

  return (
    <div className="no-print fixed inset-0 z-(--z-overlay) tablet:hidden">
      <div className="absolute inset-0 bg-ink/32" onClick={onClose} aria-hidden="true" />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Navigation"
        tabIndex={-1}
        className="relative flex h-full w-[280px] max-w-[85vw] flex-col overflow-hidden bg-sidebar-gradient shadow-dialog outline-none"
      >
        <RailArt className="bottom-[42px]" />

        <div className="flex shrink-0 items-center justify-between gap-sm border-b border-sidebar-border px-md py-md">
          <div className="min-w-0">
            <BrandLockup wordmark />
            {/* The same identity the rail shows, through the same function —
                this drawer *is* the rail at this breakpoint, and the two
                used to disagree: it named the laboratory and the rail did
                not. Omitted when empty, as there. */}
            {identity === "" ? null : (
              <p className="mt-sm truncate px-xs text-caption text-sidebar-ink">{identity}</p>
            )}
          </div>
          <IconButton
            label="Close navigation"
            icon={<X aria-hidden="true" className="size-4" />}
            onClick={onClose}
            className="text-sidebar-ink hover:bg-sidebar-active-bg"
          />
        </div>

        <QuickBillButton touch onNavigate={onClose} />

        <nav
          aria-label="Main navigation"
          className="sidebar-scroll relative flex min-h-0 flex-1 flex-col gap-lg overflow-y-auto px-sm pt-sm pb-lg"
        >
          {groups.map((group) => (
            <div key={group.id} className="flex shrink-0 flex-col gap-[2px]">
              {group.label === undefined ? null : (
                <p className={"flex h-7 items-center px-sm " + NAV_HEADING}>{group.label}</p>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isActive(pathname, item.href);

                return (
                  <MenuLink
                    key={item.href}
                    href={item.href}
                    // Closing on navigation is the whole point of a drawer:
                    // leaving it open over the screen just reached would
                    // hide the thing the tap asked for.
                    onClick={onClose}
                    aria-current={active ? "page" : undefined}
                    className={
                      "flex min-h-[44px] items-center gap-md px-sm py-sm " + navRowTone(active)
                    }
                  >
                    <Icon aria-hidden="true" className={"shrink-0 " + navIconTone(active)} />
                    {item.label}
                  </MenuLink>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="relative shrink-0 border-t border-sidebar-border px-lg py-md">
          <ConnectionIndicator rail />
        </div>
      </div>
    </div>
  );
}
