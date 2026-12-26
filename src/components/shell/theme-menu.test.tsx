// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { THEME_COLORS, THEME_SCRIPT } from "@/lib/theme-script";
import { ThemeMenu } from "./theme-menu";

const root = document.documentElement;

function choose(name: string) {
  fireEvent.click(screen.getByRole("button", { name: /^Theme colour/ }));
  fireEvent.click(screen.getByRole("menuitemradio", { name }));
}

function runHeadScript() {
  delete root.dataset.theme;
  new Function(THEME_SCRIPT)();
}

describe("the theme colour", () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    delete root.dataset.theme;
  });

  it("changes the page, is remembered, and goes back to green", () => {
    render(<ThemeMenu />);
    choose("Blue");
    expect(root.dataset.theme).toBe("blue");

    fireEvent.click(screen.getByRole("button", { name: "Theme colour: Blue" }));
    expect(screen.getByRole("menuitemradio", { name: "Blue" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Theme colour: Blue" }));

    runHeadScript();
    expect(root.dataset.theme).toBe("blue");

    choose("Green");
    expect(root.dataset.theme).toBeUndefined();
  });

  it("ignores a stored value it does not know", () => {
    window.localStorage.setItem("labman.theme", "neon");
    runHeadScript();
    expect(root.dataset.theme).toBeUndefined();
  });

  it("has a palette for every colour offered", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    for (const theme of THEME_COLORS) {
      expect(css).toContain(`--color-theme-${theme}:`);
      if (theme !== "green") expect(css).toContain(`[data-theme="${theme}"]`);
    }
  });
});
