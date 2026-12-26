"use client";

import { useSyncExternalStore } from "react";

/** Beside the rail, a small laptop has room for fewer columns. Phones have
 * cards instead, which show them all. */
export const NARROW = "(min-width: 768px) and (max-width: 1279px)";

/** Whether a media query matches, kept current as the window changes. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      if (typeof window.matchMedia !== "function") return () => undefined;
      const list = window.matchMedia(query);
      list.addEventListener("change", notify);
      return () => list.removeEventListener("change", notify);
    },
    () => typeof window.matchMedia === "function" && window.matchMedia(query).matches,
    () => false,
  );
}
