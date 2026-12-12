// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

import { StickyBar } from "./sticky-bar";
import { DataTable } from "./data-table";

/**
 * The stacking contract (PRA-021).
 *
 * Before this, every sticky and floating element picked its own number: the
 * patient identity bar and a table's sticky body cells both sat at 10, and
 * the result sheet's identity strip had climbed to 30 to clear a table
 * header at 20. Nothing collided only because the table headers never
 * engaged at all — which PRA-009 is about to change.
 *
 * Two properties are pinned here, and the second is the one that matters:
 *
 * 1. Every page bar resolves its layer from one token, so none of them can
 *    drift apart again.
 * 2. A table's sticky cells are **isolated**. `--z-table-header` (20) is
 *    numerically above `--z-page-sticky` (10) and must still paint below
 *    it; `isolation: isolate` on the scroll container is what makes that
 *    true. Remove it and a table header climbs over the patient identity
 *    the reader scrolled past.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

afterEach(cleanup);

describe("StickyBar", () => {
  it("pins to the top at the page-sticky layer by default", () => {
    render(<StickyBar>identity</StickyBar>);
    const bar = screen.getByText("identity");

    expect(bar.className).toContain("sticky");
    expect(bar.className).toContain("top-0");
    expect(bar.className).toContain("z-(--z-page-sticky)");
  });

  it("pins to the bottom when asked, at the same layer", () => {
    render(<StickyBar edge="bottom">context</StickyBar>);
    const bar = screen.getByText("context");

    expect(bar.className).toContain("bottom-0");
    expect(bar.className).not.toContain("top-0");
    expect(bar.className).toContain("z-(--z-page-sticky)");
  });

  it("never carries a raw z-index — the layer is the token or nothing", () => {
    render(
      <StickyBar level="band" className="px-xl py-md">
        banded
      </StickyBar>,
    );
    expect(screen.getByText("banded").className).not.toMatch(/\bz-\d+\b/);
  });

  it("keeps each caller's own surface, bleed and padding", () => {
    // The four bars differ in exactly these, and the differences are real:
    // a gutter bleed, a negative top margin, a band, a reserved height.
    const { rerender } = render(
      <StickyBar className="-mx-xxl bg-canvas px-xxl pb-md">patient</StickyBar>,
    );
    const plain = screen.getByText("patient");
    expect(plain.className).toContain("-mx-xxl");
    expect(plain.className).toContain("bg-canvas");
    // No surface level asked for, so none applied.
    expect(plain.className).not.toContain("bg-surface-subtle");

    rerender(
      <StickyBar level="band" as="aside" aria-label="This registration" edge="bottom">
        registration
      </StickyBar>,
    );
    const banded = screen.getByLabelText("This registration");
    expect(banded.tagName).toBe("ASIDE");
    expect(banded.className).toContain("bg-surface-subtle");
    expect(banded.className).toContain("bottom-0");
  });
});

describe("a table's sticky cells", () => {
  const columns = [
    { key: "a", header: "Patient", render: () => "Ramesh" },
    { key: "b", header: "Order", render: () => "ORD-1" },
  ];

  function renderTable() {
    render(
      <DataTable
        columns={columns}
        rows={[{ id: "r1" }]}
        rowKey={(row: { id: string }) => row.id}
        caption="Rows"
        emptyState={<p>none</p>}
      />,
    );
  }

  it("resolves the header row from the table-header token", () => {
    renderTable();
    const header = screen.getByRole("columnheader", { name: "Patient" });

    expect(header.className).toContain("sticky");
    expect(header.className).toContain("z-(--z-table-header)");
    expect(header.className).not.toMatch(/\bz-20\b/);
  });

  it("is isolated, which is what keeps it below a page bar", () => {
    renderTable();
    const wrapper = screen.getByRole("table").parentElement;
    if (wrapper === null) throw new Error("expected the table's scroll container");

    // Without this the header's 20 would beat a page bar's 10 outright —
    // the numbers alone do not express the requirement, the isolation does.
    expect(wrapper.className).toContain("isolate");
  });

  it("orders a page bar above a whole table, both rendered together", () => {
    render(
      <div>
        <StickyBar className="bg-canvas">Ramesh Kulkarni · PAT-00412</StickyBar>
        <DataTable
          columns={columns}
          rows={[{ id: "r1" }]}
          rowKey={(row: { id: string }) => row.id}
          caption="Rows"
          emptyState={<p>none</p>}
        />
      </div>,
    );

    const bar = screen.getByText("Ramesh Kulkarni · PAT-00412");
    const wrapper = screen.getByRole("table").parentElement;
    if (wrapper === null) throw new Error("expected the table's scroll container");

    // The bar is positioned and layered; the table is isolated and
    // unpositioned, so it cannot reach past its own context.
    expect(bar.className).toContain("z-(--z-page-sticky)");
    expect(wrapper.className).toContain("isolate");
    expect(wrapper.className).not.toMatch(/\bz-/);
    expect(within(wrapper).getByRole("columnheader", { name: "Patient" }).className).toContain(
      "z-(--z-table-header)",
    );
  });
});
