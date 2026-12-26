"use client";

import { useEffect } from "react";
import { Palette } from "lucide-react";

import { applyTheme, useThemeColor } from "@/lib/theme-color";
import { THEME_COLORS, type ThemeColor } from "@/lib/theme-script";
import { Menu, MenuItem, MenuLabel, MenuTick } from "@/components/ui/menu";

const THEMES: Record<ThemeColor, { name: string; swatch: string }> = {
  green: { name: "Green", swatch: "bg-theme-green" },
  blue: { name: "Blue", swatch: "bg-theme-blue" },
  navy: { name: "Navy", swatch: "bg-theme-navy" },
  purple: { name: "Purple", swatch: "bg-theme-purple" },
  plum: { name: "Plum", swatch: "bg-theme-plum" },
  graphite: { name: "Graphite", swatch: "bg-theme-graphite" },
};

/** The application's colour, for this browser — docs/DESIGN.md §5.1. */
export function ThemeMenu() {
  const [theme, setTheme] = useThemeColor();

  useEffect(() => applyTheme(), [theme]);

  return (
    <Menu
      label={`Theme colour: ${THEMES[theme].name}`}
      trigger={<Palette aria-hidden="true" className="my-xs size-4 shrink-0" />}
    >
      <MenuLabel>Theme colour</MenuLabel>
      {THEME_COLORS.map((option) => (
        <MenuItem key={option} checked={option === theme} onSelect={() => setTheme(option)}>
          <span
            aria-hidden="true"
            className={`size-4 shrink-0 rounded-pill ${THEMES[option].swatch}`}
          />
          <span className="min-w-0 flex-1">{THEMES[option].name}</span>
          <MenuTick selected={option === theme} />
        </MenuItem>
      ))}
    </Menu>
  );
}
