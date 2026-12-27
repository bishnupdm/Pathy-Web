// @vitest-environment jsdom

import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { Header } from "./header";

let path = "/patients";
vi.mock("next/navigation", () => ({ usePathname: () => path }));

vi.mock("./branch-selector", () => ({ BranchSelector: () => null }));
vi.mock("./user-menu", () => ({ UserMenu: () => null }));

afterEach(cleanup);

it("offers support to everybody, by name even where only the icon shows", () => {
  render(<Header onOpenSearch={vi.fn()} onOpenNav={vi.fn()} />);
  expect(screen.getByRole("link", { name: "Support" }).getAttribute("href")).toBe("/support");
});

it("marks support as the open page only while it is", () => {
  const current = () => screen.getByRole("link", { name: "Support" }).getAttribute("aria-current");

  const { rerender } = render(<Header onOpenSearch={vi.fn()} onOpenNav={vi.fn()} />);
  expect(current()).toBeNull();

  path = "/support";
  rerender(<Header onOpenSearch={vi.fn()} onOpenNav={vi.fn()} />);
  expect(current()).toBe("page");
});
