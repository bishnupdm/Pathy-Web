// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { DataTable } from "./data-table";
import { Drawer } from "./drawer";
import { Menu, MenuItem } from "./menu";

/**
 * A row's menu is drawn over the page. Inside its table it was cut off by the
 * table's own scrolling box, so its last items could not be reached.
 */
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const RowMenu = ({ onSelect = vi.fn() }: { onSelect?: () => void }) => (
  <Menu label="More actions" trigger="…">
    <MenuItem onSelect={onSelect}>Send report</MenuItem>
    <MenuItem onSelect={vi.fn()}>Open bill</MenuItem>
  </Menu>
);

const button = () => screen.getByRole("button", { name: "More actions" });
const menu = () => screen.queryByRole("menu");
const item = (name: string) => screen.getByRole("menuitem", { name });

/** jsdom lays nothing out: the button is where a test says, the menu 220 by 200. */
function layOut(at: { left: number; top: number }): void {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    if (this.getAttribute("role") === "menu") return new DOMRect(0, 0, 220, 200);
    if (this.tagName === "BUTTON") return new DOMRect(at.left, at.top, 32, 24);
    return new DOMRect();
  });
}

describe("Menu", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("is drawn outside the table its button is in", async () => {
    render(
      <DataTable
        columns={[{ key: "a", header: "Actions", render: () => <RowMenu /> }]}
        rows={[{ id: "r1" }]}
        rowKey={(row: { id: string }) => row.id}
        caption="Rows"
        emptyState={<p>none</p>}
      />,
    );
    await userEvent.click(button());

    expect(screen.getByRole("table").parentElement?.contains(menu())).toBe(false);
    expect(menu()?.parentElement).toBe(document.body);
  });

  it("stays inside a dialog, where a screen reader can reach it", async () => {
    render(
      <Drawer open title="Bill" onClose={vi.fn()}>
        <RowMenu />
      </Drawer>,
    );
    await userEvent.click(button());
    expect(screen.getByRole("dialog").contains(menu())).toBe(true);
  });

  // The window is 1024 by 768 in jsdom.
  it.each([
    ["under its button, their right edges in line", { left: 900, top: 100 }, "712px", "128px", ""],
    ["above it at the foot of the window", { left: 900, top: 700 }, "712px", "auto", "72px"],
    ["the other way at the left edge", { left: 20, top: 100 }, "20px", "128px", ""],
    ["inside the window at the right edge", { left: 1010, top: 100 }, "796px", "128px", ""],
  ])("opens %s", async (_, at, left, top, bottom) => {
    layOut(at);
    render(<RowMenu />);
    await userEvent.click(button());

    const style = menu()?.style;
    expect(style?.left).toBe(left);
    expect(style?.top).toBe(top);
    if (bottom !== "") expect(style?.bottom).toBe(bottom);
  });

  it("closes when the table behind it scrolls, and gives focus back", async () => {
    render(
      <div data-testid="table">
        <RowMenu />
      </div>,
    );
    await userEvent.click(button());
    expect(document.activeElement).toBe(item("Send report"));

    const list = menu();
    if (list) fireEvent.scroll(list);
    expect(menu()).not.toBeNull();

    fireEvent.scroll(screen.getByTestId("table"));
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(button());
  });

  it("closes on a press outside, and not on one inside", async () => {
    const onSelect = vi.fn();
    render(
      <>
        <RowMenu onSelect={onSelect} />
        <p>elsewhere</p>
      </>,
    );
    await userEvent.click(button());
    await userEvent.click(screen.getByText("elsewhere"));
    expect(menu()).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();

    await userEvent.click(button());
    await userEvent.click(item("Send report"));
    expect(onSelect).toHaveBeenCalledOnce();
    expect(menu()).toBeNull();
  });

  it("goes on with Tab from its button, not from the end of the page", async () => {
    render(
      <>
        <RowMenu />
        <button type="button">Next</button>
        <button type="button">Last</button>
      </>,
    );
    await userEvent.click(button());
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(item("Open bill"));

    await userEvent.tab();
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Next" }));
  });

  it("closes on Escape and gives focus back", async () => {
    render(<RowMenu />);
    await userEvent.click(button());
    await userEvent.keyboard("{Escape}");
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(button());
  });
});
