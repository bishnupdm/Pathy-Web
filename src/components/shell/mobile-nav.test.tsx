// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { MobileNav } from "./mobile-nav";
import { Sidebar } from "./sidebar";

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

  it("says exactly what the rail says, for the same session", () => {
    const { container: drawer } = render(
      <MobileNav
        open
        onClose={() => {}}
        pathname="/dashboard"
        can={() => true}
        tenantCode="ALPHA"
        branchLabel="Andheri"
      />,
    );
    const fromDrawer = drawer.querySelector("p.mt-sm")?.textContent;

    cleanup();

    const { container: rail } = render(
      <Sidebar
        pathname="/dashboard"
        can={() => true}
        tenantCode="ALPHA"
        branchLabel="Andheri"
        collapsed={false}
        onToggleCollapsed={() => {}}
        badges={{}}
      />,
    );
    const fromRail = rail.querySelector("aside p.mt-sm")?.textContent;

    expect(fromDrawer).toBe("ALPHA · Andheri");
    expect(fromRail).toBe(fromDrawer);
  });
});
