"use client";

import { useSyncExternalStore } from "react";
import { Headset, Menu as MenuIcon, Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { BranchSelector } from "./branch-selector";
import { UserMenu } from "./user-menu";

/** A keyboard does not change under a page that is open. */
const neverChanges = () => () => undefined;
const shortcutHere = () => (/Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘ K" : "Ctrl K");

/**
 * The content area's header — docs/DESIGN.md §15.
 *
 *     [⌕ Search…  ⌘K]                            [Branch ▾] [Support] | [⬤ User ▾]
 *
 * It belongs to the content area rather than spanning the rail: the rail is
 * the application, the header is the context you are working in.
 *
 * Connection state is not here: the rail's foot says it, and `OfflineBanner`
 * spans the page when there is something to say.
 *
 * Support is here for everybody, on every page: somebody with a problem should
 * not have to look for it, so its icon sits on the one
 * filled tile on this bar. A phone shows the icon alone.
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
  const onSupport = usePathname() === "/support";
  const shortcut = useSyncExternalStore(neverChanges, shortcutHere, () => "Ctrl K");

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
        className="flex h-[40px] min-w-0 flex-1 items-center gap-sm rounded-md border border-border bg-canvas px-md text-left text-small text-ink-muted transition-colors duration-fast hover:border-border-strong hover:text-ink-secondary tablet:max-w-[480px]"
      >
        <Search aria-hidden="true" className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate">
          Search<span className="hidden tablet:inline"> patients, cases, samples</span>…
        </span>
        <kbd className="hidden shrink-0 rounded-sm border border-border bg-surface px-xs font-sans text-caption text-ink-muted tablet:inline">
          {shortcut}
        </kbd>
      </button>

      <div className="ml-auto flex shrink-0 items-center gap-sm">
        <BranchSelector />
        <Link
          href="/support"
          aria-label="Support"
          aria-current={onSupport ? "page" : undefined}
          title="Support"
          className={`group inline-flex size-[40px] shrink-0 items-center justify-center gap-sm rounded-md border text-small font-semibold shadow-subtle transition-colors duration-fast tablet:w-auto tablet:pr-md tablet:pl-[5px] ${
            onSupport
              ? "border-primary bg-primary-soft text-primary"
              : "border-border bg-surface text-ink hover:border-primary hover:bg-primary-soft hover:text-primary"
          }`}
        >
          <span
            aria-hidden="true"
            className="flex size-[28px] shrink-0 items-center justify-center rounded-sm bg-primary bg-button-gradient text-surface transition-colors duration-fast group-hover:bg-primary-hover"
          >
            <Headset className="size-4" />
          </span>
          <span className="hidden tablet:inline">Support</span>
        </Link>
        <span aria-hidden="true" className="hidden h-6 w-px bg-border tablet:block" />
        <UserMenu />
      </div>
    </header>
  );
}
