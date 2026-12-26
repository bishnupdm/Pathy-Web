// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { IconAction } from "./icon-link";

describe("the tip on an icon", () => {
  afterEach(cleanup);

  function hover() {
    const onClick = vi.fn();
    const { container } = render(<IconAction label="Print bill" icon={null} onClick={onClick} />);
    const button = screen.getByRole("button", { name: "Print bill" });
    fireEvent(
      button,
      Object.assign(new MouseEvent("pointerover", { bubbles: true }), { pointerType: "mouse" }),
    );
    return { button, container, onClick };
  }

  it("is drawn outside the table, which would clip it", () => {
    const { container } = hover();
    expect(container.contains(screen.getByText("Print bill"))).toBe(false);
  });

  it("goes away when the pointer leaves, on scroll and on a press", () => {
    const { button, onClick } = hover();
    fireEvent(button, new MouseEvent("pointerout", { bubbles: true }));
    expect(screen.queryByText("Print bill")).toBeNull();
    cleanup();

    hover();
    fireEvent.scroll(window);
    expect(screen.queryByText("Print bill")).toBeNull();
    cleanup();

    const again = hover();
    fireEvent.click(again.button);
    expect(again.onClick).toHaveBeenCalledOnce();
    expect(screen.queryByText("Print bill")).toBeNull();
    expect(onClick).not.toHaveBeenCalled();
  });
});
