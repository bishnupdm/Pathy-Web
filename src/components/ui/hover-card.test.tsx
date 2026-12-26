// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { HoverCardLink } from "./hover-card";

describe("HoverCardLink", () => {
  afterEach(cleanup);

  function open(pointerType = "mouse"): HTMLElement {
    render(
      <HoverCardLink href="/patients/p-1" card="P10001">
        Asha Rao
      </HoverCardLink>,
    );
    const link = screen.getByRole("link", { name: "Asha Rao" });
    // jsdom's PointerEvent support varies; `pointerover` is what React
    // derives `onPointerEnter` from.
    fireEvent(
      link,
      Object.assign(new MouseEvent("pointerover", { bubbles: true }), { pointerType }),
    );
    return link;
  }

  it("shows the details on hover, and still links to the page", async () => {
    const link = open();

    expect(link.getAttribute("href")).toBe("/patients/p-1");
    expect(screen.queryByRole("tooltip")).toBeNull();

    const card = await screen.findByRole("tooltip");
    expect(card.textContent).toBe("P10001");
    expect(link.getAttribute("aria-describedby")).toBe(card.id);
  });

  it("goes away when the pointer leaves", async () => {
    const link = open();
    await screen.findByRole("tooltip");

    fireEvent(link, new MouseEvent("pointerout", { bubbles: true }));
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
  });

  it("goes away on Escape", async () => {
    open();
    await screen.findByRole("tooltip");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("does not open for a tap, which is a navigation", async () => {
    open("touch");

    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});
