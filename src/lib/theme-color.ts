"use client";

import { useCallback, useSyncExternalStore } from "react";

import { DEFAULT_THEME, STORAGE_KEY, THEME_COLORS, type ThemeColor } from "./theme-script";

/**
 * The colour this browser shows the application in (docs/DESIGN.md §5.1).
 *
 * A display preference, so `localStorage`, as the bill's page size is
 * (`features/billing/print-preference.ts`). The palettes themselves are in
 * `globals.css`, under `data-theme`; nothing here names a colour value.
 */

function read(): ThemeColor {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return THEME_COLORS.find((theme) => theme === stored) ?? DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

let cached: ThemeColor | null = null;
const listeners = new Set<() => void>();

function getSnapshot(): ThemeColor {
  cached ??= read();
  return cached;
}

/** Puts the current choice on the page, and on the browser's own bar. */
export function applyTheme(): void {
  const root = document.documentElement;
  const theme = getSnapshot();
  if (theme === DEFAULT_THEME) delete root.dataset.theme;
  else root.dataset.theme = theme;

  const bar = getComputedStyle(root).getPropertyValue("--color-sidebar").trim();
  if (bar) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bar);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  // Two tabs on one machine show one colour.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== STORAGE_KEY) return;
    cached = null;
    listener();
  };
  window.addEventListener("storage", onStorage);

  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useThemeColor(): [ThemeColor, (next: ThemeColor) => void] {
  const theme = useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_THEME);

  const choose = useCallback((next: ThemeColor) => {
    cached = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // It still applies to this page; it simply will not be remembered.
    }
    for (const listener of listeners) listener();
  }, []);

  return [theme, choose];
}
