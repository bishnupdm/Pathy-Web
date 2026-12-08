// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { Sidebar } from "./sidebar";

/**
 * The collapsed rail's hover label.
 *
 * It used to be the native `title` attribute, which a browser can refuse to
 * show at all (OS tooltip settings, a slow/disabled show delay, some
 * trackpad and remote-desktop setups) with nothing in this codebase able to
 * detect that. This replaces it with a label this component renders and
 * controls itself, so what it does on hover and focus is exactly this test.
 */
describe("Sidebar, collapsed", () => {
  afterEach(cleanup);

  function renderCollapsed() {
    render(
      <Sidebar
        pathname="/dashboard"
        can={() => true}
        tenantCode="T1"
        branchLabel=""
        collapsed
        onToggleCollapsed={() => {}}
        badges={{}}
      />,
    );
  }

  /** The first collapsed nav link, or a loud failure if the rail rendered none. */
  function firstLink(): HTMLElement {
    const [link] = screen.getAllByRole("link");
    if (!link) throw new Error("expected the collapsed rail to render at least one nav link");
    return link;
  }

  it("shows no floating label until something is hovered or focused", () => {
    renderCollapsed();
    expect(firstLink()).toBeTruthy();
    expect(document.querySelector("span.fixed")).toBeNull();
  });

  it("shows the hovered link's label, and only while hovered", () => {
    renderCollapsed();
    const link = firstLink();
    const label = link.textContent ?? "";
    expect(label).not.toBe("");

    fireEvent.mouseEnter(link);
    // The link's own (visually hidden) text, plus the floating label.
    expect(screen.getAllByText(label)).toHaveLength(2);

    fireEvent.mouseLeave(link);
    expect(screen.getAllByText(label)).toHaveLength(1);
  });

  it("shows it on keyboard focus too, not just the mouse", () => {
    renderCollapsed();
    const link = firstLink();
    const label = link.textContent ?? "";

    fireEvent.focus(link);
    expect(screen.getAllByText(label)).toHaveLength(2);

    fireEvent.blur(link);
    expect(screen.getAllByText(label)).toHaveLength(1);
  });

  it("never attaches it to the link via title, which some browsers simply refuse to show", () => {
    renderCollapsed();
    for (const link of screen.getAllByRole("link")) {
      expect(link.getAttribute("title")).toBeNull();
    }
  });
});

/**
 * A closed group hides its entries — and the current page is one of them,
 * so the rail could end up with nothing at all marked `aria-current` and no
 * hint of where the page being looked at actually lives. The group header
 * carries that in the entries' place.
 */
describe("Sidebar, a closed group holding the current page", () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  function renderWithMasterDataClosed(pathname: string) {
    window.localStorage.setItem("lms.sidebar.collapsedGroups", JSON.stringify(["master-data"]));
    render(
      <Sidebar
        pathname={pathname}
        can={() => true}
        tenantCode="T1"
        branchLabel=""
        collapsed={false}
        onToggleCollapsed={() => {}}
        badges={{}}
      />,
    );
  }

  it("says so on the group, when the group it closed is the one being used", () => {
    renderWithMasterDataClosed("/master-data/tests");

    // The entry itself is gone...
    expect(screen.queryByRole("link", { name: "Tests" })).toBeNull();
    // ...so the header says where the current page went.
    expect(screen.getByText("contains the current page")).toBeTruthy();
  });

  it("stays quiet when the closed group holds nothing current", () => {
    renderWithMasterDataClosed("/dashboard");

    expect(screen.getByRole("link", { name: "Dashboard" })).toBeTruthy();
    expect(screen.queryByText("contains the current page")).toBeNull();
  });
});
