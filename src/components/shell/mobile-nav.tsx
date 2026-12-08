"use client";

import { useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { X } from "lucide-react";

import { appConfig } from "@/config/app";
import { IconButton } from "@/components/ui/icon-button";
import { useDialog } from "@/components/ui/use-dialog";
import { isActive, isVisible, NAV_GROUPS } from "./nav-items";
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
}: {
  open: boolean;
  onClose: () => void;
  pathname: string;
  can: (permission: string) => boolean;
  tenantCode: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialog(panelRef, { open, onClose });

  if (!open) return null;

  const groups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => isVisible(item, can)),
  })).filter((group) => group.items.length > 0);

  return (
    <div className="no-print fixed inset-0 z-50 tablet:hidden">
      <div className="absolute inset-0 bg-ink/32" onClick={onClose} aria-hidden="true" />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Navigation"
        tabIndex={-1}
        className="relative flex h-full w-[280px] max-w-[85vw] flex-col bg-sidebar-gradient shadow-dialog outline-none"
      >
        <div className="flex shrink-0 items-center justify-between gap-sm border-b border-sidebar-border px-lg py-lg">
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
            <p className="mt-xs truncate text-caption text-sidebar-ink-muted">{tenantCode}</p>
          </div>
          <IconButton
            label="Close navigation"
            icon={<X aria-hidden="true" className="size-4" />}
            onClick={onClose}
            className="text-sidebar-ink-muted hover:bg-sidebar-active-bg hover:text-sidebar-ink"
          />
        </div>

        <nav
          aria-label="Main navigation"
          className="sidebar-scroll flex min-h-0 flex-1 flex-col gap-xs overflow-y-auto p-sm"
        >
          {groups.map((group) => (
            <div key={group.id} className="flex flex-col gap-xs">
              <p className="px-md pt-md pb-xs text-caption font-semibold text-sidebar-ink-muted">
                {group.label}
              </p>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isActive(pathname, item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    // Closing on navigation is the whole point of a drawer:
                    // leaving it open over the screen just reached would
                    // hide the thing the tap asked for.
                    onClick={onClose}
                    aria-current={active ? "page" : undefined}
                    className={
                      "flex min-h-[44px] items-center gap-sm rounded-md px-md py-sm text-body transition-colors duration-fast " +
                      (active
                        ? "bg-sidebar-active-bg font-medium text-sidebar-ink"
                        : "text-sidebar-ink-muted hover:bg-sidebar-active-bg hover:text-sidebar-ink")
                    }
                  >
                    <Icon aria-hidden="true" className="size-4 shrink-0" />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-sidebar-border px-lg py-md">
          <ConnectionIndicator />
        </div>
      </div>
    </div>
  );
}
