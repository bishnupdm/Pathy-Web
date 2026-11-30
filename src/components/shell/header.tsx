"use client";

import { Menu as MenuIcon, Search } from "lucide-react";

import { BranchSelector } from "./branch-selector";
import { ConnectionIndicator } from "./connection-indicator";
import { UserMenu } from "./user-menu";

/**
 * The content area's header — docs/DESIGN.md §15.
 *
 *     [⌕ Search…  ⌘K]            [Branch ▾]  [● Online]  [⬤ User ▾]
 *
 * It belongs to the content area rather than spanning the rail: the rail is
 * the application, the header is the context you are working in.
 *
 * It does not repeat the page title — that is `PageHeader`'s job — and it
 * holds **no notification bell**, because there is no notification backend
 * and an indicator that never lights is worse than none (§15).
 */
export function Header({
  onOpenSearch,
  onOpenNav,
}: {
  onOpenSearch: () => void;
  /** Opens the off-canvas rail. Mobile only. */
  onOpenNav: () => void;
}) {
  return (
    <header className="no-print flex h-[56px] shrink-0 items-center gap-md border-b border-border bg-surface px-lg tablet:px-xxl">
      <button
        type="button"
        onClick={onOpenNav}
        aria-label="Open navigation"
        className="-ml-xs shrink-0 rounded-md p-sm text-ink-secondary transition-colors duration-fast hover:bg-surface-subtle hover:text-ink tablet:hidden"
      >
        <MenuIcon aria-hidden="true" className="size-5" />
      </button>

      {/* A button rather than an input: the palette owns the real field, and
          two search boxes on one screen would be two places to type. */}
      <button
        type="button"
        onClick={onOpenSearch}
        className="flex h-[36px] min-w-0 flex-1 items-center gap-sm rounded-md border border-border bg-canvas px-md text-left text-small text-ink-muted transition-colors duration-fast hover:border-border-strong hover:text-ink-secondary tablet:max-w-[420px]"
      >
        <Search aria-hidden="true" className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate">Search patients, orders, samples…</span>
        <kbd className="hidden shrink-0 rounded-sm border border-border bg-surface px-xs font-sans text-caption text-ink-muted tablet:inline">
          ⌘K
        </kbd>
      </button>

      <div className="ml-auto flex shrink-0 items-center gap-sm">
        <BranchSelector />
        <span className="hidden tablet:inline">
          <ConnectionIndicator />
        </span>
        <UserMenu />
      </div>
    </header>
  );
}
