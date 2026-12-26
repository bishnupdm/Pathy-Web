// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { pageSlots, Pagination } from "./pagination";

describe("pageSlots", () => {
  it("lists every page when there are few", () => {
    expect(pageSlots(2, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("always offers the current page and both ends, at a constant width", () => {
    for (let page = 1; page <= 20; page += 1) {
      const slots = pageSlots(page, 20);
      expect(slots).toHaveLength(7);
      expect(slots).toContain(page);
      expect(slots[0]).toBe(1);
      expect(slots.at(-1)).toBe(20);
    }
  });
});

describe("Pagination", () => {
  afterEach(cleanup);

  it("states the range alone when everything fits on one page", () => {
    render(<Pagination page={1} pageSize={25} total={3} onPageChange={vi.fn()} />);

    expect(screen.getByRole("navigation").textContent).toBe("Showing 1–3 of 3");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("marks the current page and goes to the one clicked", () => {
    const onPageChange = vi.fn();
    render(<Pagination page={2} pageSize={25} total={142} onPageChange={onPageChange} />);

    const current = screen.getByRole("button", { name: "Page 2" });
    expect(current.getAttribute("aria-current")).toBe("page");
    fireEvent.click(current);
    expect(onPageChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Page 6" }));
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous page" }));
    expect(onPageChange.mock.calls).toEqual([[6], [3], [1]]);
  });
});
