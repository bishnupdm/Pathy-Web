"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

import { useAuth } from "@/lib/auth-context";
import { BranchProvider, useBranch } from "@/lib/branch-context";
import { ToastProvider } from "@/components/ui/toast";
import { CommandPalette } from "@/components/shell/command-palette";
import {
  ConnectionIndicator,
  OfflineBanner,
  WaitingBar,
} from "@/components/shell/connection-indicator";
import { Header } from "@/components/shell/header";
import { KeepPages } from "@/components/shell/keep-pages";
import { MobileNav } from "@/components/shell/mobile-nav";
import { NoLaboratory } from "@/components/shell/no-laboratory";
import { NeedsInternet } from "@/components/shell/needs-internet";
import { Notices } from "@/components/shell/notices";
import { Sidebar, useSidebarCollapsed } from "@/components/shell/sidebar";
import { RightPanelOutlet, RightPanelProvider } from "@/components/shell/right-panel";
import type { NavBadges } from "@/components/shell/sidebar";
import { Faults } from "@/features/support/faults";

/**
 * Authenticated application shell — docs/DESIGN.md §13, §14, §15.
 *
 * A dark navigation rail framing a light content area, a 56px header
 * carrying the context the operator is working in, and the content itself
 * capped so a wide monitor does not stretch a table past reading.
 *
 * This file used to be 378 lines holding the navigation definitions, the
 * sidebar, the header and a mobile strip inline. It now composes
 * `components/shell/`, and the navigation lives in one list that the rail
 * and the mobile drawer both read — so the two cannot drift.
 *
 * The tenant is visible at all times: in a multi-tenant system, a user who
 * has forgotten which laboratory they are working in is one click from
 * editing the wrong one (§63).
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, unreachable, expired, can } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !unreachable && !user) router.replace("/login");
  }, [loading, unreachable, user, router]);

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-dvh items-center justify-center text-body text-ink-muted"
      >
        Signing you in…
      </div>
    );
  }

  // Not the sign-in page: they may well be signed in, and nobody can say yet.
  if (!user && unreachable) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-lg text-center">
        <div role="status" className="max-w-120">
          <h1 className="text-section-title text-ink">Cannot reach the server</h1>
          <p className="mt-sm text-body text-ink-secondary">
            {expired
              ? "This computer has been without the internet for more than 24 hours, so it is locked. Connect it, and this page opens by itself."
              : "Check the internet connection. This page opens by itself when the server answers."}
          </p>
        </div>
      </main>
    );
  }

  if (!user) return null;

  // Authenticated but no laboratory selected. Phase 4 allows this state for
  // a user who belongs to several; choosing is an explicit act.
  if (!user.activeTenant) return <NoLaboratory user={user} />;

  // Both providers sit inside the signed-in branch: `BranchProvider` reads
  // the membership's grant, which does not exist until there is one.
  return (
    <BranchProvider>
      <ToastProvider>
        <Shell can={can} unreachable={unreachable} tenantCode={user.activeTenant.tenantCode}>
          {children}
        </Shell>
      </ToastProvider>
    </BranchProvider>
  );
}

function Shell({
  can,
  unreachable,
  tenantCode,
  children,
}: {
  can: (permission: string) => boolean;
  unreachable: boolean;
  tenantCode: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  // `branchId` is gone from here with the rail's badges: it was only ever
  // read to scope those two requests, and `/operations` now scopes its own.
  const { selected, canChoose } = useBranch();
  const [collapsed, toggleCollapsed] = useSidebarCollapsed();
  const [navOpen, setNavOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  // **No rail badges since the four queues were merged** (§S.4.5). They hung
  // on `Laboratory` and `Reports`; one `Operations` entry cannot carry two
  // unrelated figures, and adding them would report a number describing
  // neither — the rule `docs/UI_UX.md` §5.3 states for queue pills.
  //
  // Both figures moved to the tabs they belong to, where `/operations` calls
  // `useNavBadges` with these same grants. So the fetch did not multiply; it
  // moved to the one screen that renders it, and the shell no longer asks for
  // two counts on every page that is not the rail's business. The `badges`
  // prop stays on `Sidebar` — the mechanism is sound and the next entry that
  // earns a count should not have to rebuild it.
  const badges: NavBadges = useMemo(() => ({}), []);

  // ⌘K / Ctrl+K opens the palette anywhere (docs/DESIGN.md §16). Guarded so
  // it never fires while someone is typing into a field: a technician
  // entering a result must not lose the grid to a search box.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "k" || !(event.metaKey || event.ctrlKey)) return;

      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      if (typing) return;

      event.preventDefault();
      setSearchOpen(true);
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <RightPanelProvider>
      <div className="app-shell flex h-dvh overflow-hidden bg-surface">
        {/* The keyboard's way past the navigation. First in the DOM so it is
          the very first tab stop (docs/UI_IMPLEMENTATION_PLAN.md §J.2 #7). */}
        <a
          href="#main-content"
          className="sr-only-label focus:absolute focus:top-sm focus:left-sm focus:z-70 focus:h-auto focus:w-auto focus:rounded-md focus:bg-surface focus:px-lg focus:py-sm focus:text-body focus:text-ink focus:shadow-popover focus:[clip-path:none]"
        >
          Skip to main content
        </a>

        <Sidebar
          pathname={pathname}
          can={can}
          tenantCode={tenantCode}
          branchLabel={canChoose ? (selected?.name ?? "All branches") : ""}
          collapsed={collapsed}
          onToggleCollapsed={toggleCollapsed}
          badges={badges}
          footer={<ConnectionIndicator rail collapsed={collapsed} />}
        />

        <MobileNav
          open={navOpen}
          onClose={() => setNavOpen(false)}
          pathname={pathname}
          can={can}
          tenantCode={tenantCode}
          // The same expression the rail is given, so the drawer it becomes
          // below the tablet breakpoint shows the same identity.
          branchLabel={canChoose ? (selected?.name ?? "All branches") : ""}
        />

        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <Header onOpenSearch={() => setSearchOpen(true)} onOpenNav={() => setNavOpen(true)} />
          <div className="relative">
            <WaitingBar />
          </div>
          <OfflineBanner />
          <Notices />

          {/* `main` and the right sidebar sit side by side under the header,
            each scrolling on its own. The sidebar is a slot: on every
            screen that has not claimed it, `RightPanelOutlet` renders
            nothing and this row is `main` alone. */}
          <div className="flex min-h-0 flex-1 overflow-hidden">
            <main
              id="main-content"
              // `tabIndex={-1}` so the skip link can actually land here. Without
              // it the anchor scrolls but focus stays in the navigation.
              tabIndex={-1}
              // `relative` keeps words meant only for a screen reader inside what
              // scrolls. Outside it, one low on a long page made the whole
              // application slide up.
              className="slim-scroll relative min-h-0 min-w-0 flex-1 overflow-y-auto bg-canvas px-xxl py-xl outline-none"
            >
              {/* Capped and centred: a 27-inch monitor should not stretch a
                dense table to an unreadable line length (DESIGN.md §13). */}
              <div className="mx-auto w-full max-w-[1600px]">
                <NeedsInternet pathname={pathname} unconfirmed={unreachable}>
                  {children}
                </NeedsInternet>
              </div>
            </main>

            <RightPanelOutlet />
          </div>
        </div>

        <KeepPages />
        <Faults />
        <CommandPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
      </div>
    </RightPanelProvider>
  );
}
