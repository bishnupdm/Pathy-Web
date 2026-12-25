// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { MobileNav } from "./mobile-nav";
import { tenantIdentity } from "./tenant-identity";

/** As `sidebar.test.tsx`: the Quick Bill pill navigates, so it needs one. */
const routerPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush, replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams(),
}));

/**
 * The drawer *is* the rail below the tablet breakpoint, so it has to say the
 * same thing about which laboratory you are in (PRA-001).
 *
 * It used to render `tenantCode` alone while the rail rendered the branch
 * alone — two components, two different answers to one question. Both now
 * read `tenantIdentity`, and this asserts they agree rather than trusting
 * that they will stay in step.
 */
describe("MobileNav identity", () => {
  afterEach(cleanup);

  function renderDrawer(tenantCode: string, branchLabel: string) {
    render(
      <MobileNav
        open
        onClose={() => {}}
        pathname="/dashboard"
        can={() => true}
        tenantCode={tenantCode}
        branchLabel={branchLabel}
      />,
    );
  }

  it("names the laboratory and the branch together", () => {
    renderDrawer("ALPHA", "Andheri");
    expect(screen.getByText("ALPHA · Andheri")).toBeTruthy();
  });

  it("names the laboratory alone when no branch is chosen", () => {
    renderDrawer("ALPHA", "");
    expect(screen.getByText("ALPHA")).toBeTruthy();
  });

  it("renders no identity paragraph when there is nothing to say", () => {
    const { container } = render(
      <MobileNav
        open
        onClose={() => {}}
        pathname="/dashboard"
        can={() => true}
        tenantCode=""
        branchLabel=""
      />,
    );
    expect(container.querySelector("p.mt-sm")).toBeNull();
  });

  /**
   * The drawer keeps its line; the **expanded rail no longer has one**.
   *
   * These two used to be asserted equal, because the drawer named the
   * laboratory and the rail did not — the defect PRA-001 fixed. The rail's
   * line was then removed by explicit instruction, 2026-12-25, which makes
   * that comparison a test of a premise that no longer holds. What is still
   * worth holding is that the drawer — which *is* the rail at this
   * breakpoint, and is where somebody on a phone checks which laboratory
   * they are in — states it through `tenantIdentity` rather than composing
   * its own.
   */
  it("names the laboratory and the branch, through the shared formatter", () => {
    const { container } = render(
      <MobileNav
        open
        onClose={() => {}}
        pathname="/dashboard"
        can={() => true}
        tenantCode="ALPHA"
        branchLabel="Andheri"
      />,
    );

    expect(container.querySelector("p.mt-sm")?.textContent).toBe(
      tenantIdentity("ALPHA", "Andheri"),
    );
  });
});

/**
 * The drawer's copy of the Quick Bill pill.
 *
 * Every nav entry in here closes the drawer on the way out, because leaving
 * it open over the screen the tap asked for would hide that screen. The
 * pill is not a nav entry and does not take `onClick` from the same place,
 * so this asserts it behaves the same way — and in the right order, since a
 * drawer still on screen when the route changes is the bug.
 */
describe("MobileNav quick bill", () => {
  afterEach(cleanup);

  it("closes the drawer and opens the quick-bill sheet", () => {
    const closed: string[] = [];
    render(
      <MobileNav
        open
        onClose={() => closed.push("closed")}
        pathname="/dashboard"
        can={() => true}
        tenantCode="ALPHA"
        branchLabel="Andheri"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Quick Bill" }));

    expect(closed).toEqual(["closed"]);
    expect(routerPush.mock.calls).toEqual([["/quickbill"]]);
  });
});
