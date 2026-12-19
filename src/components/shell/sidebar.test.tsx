// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { Sidebar } from "./sidebar";

/**
 * The rail renders one control that navigates on its own — the Quick Bill
 * pill — so these suites need a router. The factory only closes over
 * `routerPush`; it is read when a render calls `useRouter`, by which time
 * the binding exists. `restoreMocks` in `vitest.config.mts` clears the
 * recorded calls between cases.
 */
const routerPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush, replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams(),
}));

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

/**
 * Which laboratory the rail says you are in (PRA-001).
 *
 * `Sidebar` accepted `tenantCode` and never rendered it: the identity line
 * was `{branchLabel ? ` · ${branchLabel}` : ""}`, so the expanded rail showed
 * a branch behind a leading separator with nothing before it, an empty
 * paragraph for a single-branch membership, and the laboratory's code
 * nowhere at all. The mobile drawer rendered the code, so the two disagreed.
 */
describe("Sidebar identity", () => {
  afterEach(cleanup);

  function renderRail(tenantCode: string, branchLabel: string, collapsed = false) {
    render(
      <Sidebar
        pathname="/dashboard"
        can={() => true}
        tenantCode={tenantCode}
        branchLabel={branchLabel}
        collapsed={collapsed}
        onToggleCollapsed={() => {}}
        badges={{}}
      />,
    );
  }

  it("names the laboratory and the branch together", () => {
    renderRail("ALPHA", "Andheri");
    expect(screen.getByText("ALPHA · Andheri")).toBeTruthy();
  });

  it("names the laboratory alone when no branch is chosen", () => {
    renderRail("ALPHA", "");
    expect(screen.getByText("ALPHA")).toBeTruthy();
    // The bug: a separator with nothing before it.
    expect(screen.queryByText(/^\s*·/)).toBeNull();
  });

  it("falls back to the branch alone rather than rendering a separator", () => {
    renderRail("", "Andheri");
    expect(screen.getByText("Andheri")).toBeTruthy();
    expect(screen.queryByText(/·/)).toBeNull();
  });

  it("renders no identity paragraph at all when there is nothing to say", () => {
    const { container } = render(
      <Sidebar
        pathname="/dashboard"
        can={() => true}
        tenantCode=""
        branchLabel=""
        collapsed={false}
        onToggleCollapsed={() => {}}
        badges={{}}
      />,
    );
    // An empty <p> still occupies its `mt-sm`, which is the blank line a
    // single-branch membership used to get.
    expect(container.querySelector("aside p.mt-sm")).toBeNull();
  });

  it("still says which laboratory it is when collapsed to 72px", () => {
    renderRail("ALPHA", "Andheri", true);
    // 72px has no room for the line, so the identity moves to the `title`
    // the collapsed state already used, and to an sr-only copy beside it
    // because `title` is not reliably announced.
    expect(document.querySelector('[title="Pramalis · ALPHA · Andheri"]')).toBeTruthy();
    expect(screen.getByText("ALPHA · Andheri")).toBeTruthy();
  });

  it("keeps the product name in the collapsed tooltip when there is no tenant", () => {
    renderRail("", "", true);
    expect(document.querySelector('[title="Pramalis"]')).toBeTruthy();
  });
});

/**
 * The quick-action pill.
 *
 * It opens the quick-bill sheet, and it is still a button rather than a
 * link: it is an action the rail offers, not an entry in the navigation it
 * deliberately sits outside. These cover where it sits, that a 72px rail
 * can still say what it is, and that it goes where it says it goes.
 */
describe("Quick Bill", () => {
  afterEach(cleanup);

  function renderRail(collapsed = false) {
    render(
      <Sidebar
        pathname="/dashboard"
        can={() => true}
        tenantCode="T1"
        branchLabel=""
        collapsed={collapsed}
        onToggleCollapsed={() => {}}
        badges={{}}
      />,
    );
    return screen.getByRole("button", { name: "Quick Bill" });
  }

  it("sits above the first group, which is Operations", () => {
    const button = renderRail();
    const [first] = screen.getAllByRole("link");
    if (!first) throw new Error("expected the rail to render at least one nav link");
    expect(screen.getByText("Operations")).toBeTruthy();
    expect(button.compareDocumentPosition(first)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("is an action, so it is not inside the navigation landmark", () => {
    const button = renderRail();
    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    expect(nav.contains(button)).toBe(false);
  });

  it("keeps its accessible name when the rail collapses to 72px", () => {
    // The visible label goes to `sr-only` at 72px; the name must not go
    // with it, or the button becomes an unlabelled plus sign.
    expect(renderRail(true)).toBeTruthy();
  });

  it("takes the rail's shared label on hover when collapsed, as an entry does", () => {
    const button = renderRail(true);
    expect(document.querySelector("span.fixed")).toBeNull();
    fireEvent.mouseEnter(button);
    expect(document.querySelector("span.fixed")?.textContent).toBe("Quick Bill");
    fireEvent.mouseLeave(button);
    expect(document.querySelector("span.fixed")).toBeNull();
  });

  it("stays silent on hover when the rail is open and the label is already read", () => {
    fireEvent.mouseEnter(renderRail());
    expect(document.querySelector("span.fixed")).toBeNull();
  });

  it("opens the quick-bill sheet", () => {
    fireEvent.click(renderRail());
    expect(routerPush.mock.calls).toEqual([["/quickbill"]]);
  });

  it("takes its tooltip down on the way, so it does not outlive the screen", () => {
    // The collapsed rail's label is `fixed` and lives in the shell, not in
    // the button — nothing unmounts it when the route changes under it.
    const button = renderRail(true);
    fireEvent.mouseEnter(button);
    fireEvent.click(button);
    expect(document.querySelector("span.fixed")).toBeNull();
  });
});
