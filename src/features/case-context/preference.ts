"use client";

import { collapsedStore, useCollapsed } from "@/lib/collapsed-preference";
import { mediaQuery } from "@/styles/breakpoints";

/**
 * Whether the case sidebar is minimised, remembered per browser —
 * docs/UI_IMPLEMENTATION_PLAN.md §AC.
 *
 * ## One key for every screen
 *
 * There were three of these — the bill's, the report's and the result
 * sheets' — so minimising the rail on a bill and then opening that
 * patient's result produced it again, open, as if it were a different
 * sidebar. It is not a different sidebar, and the preference is now one
 * key for all of them: minimise it once and it stays minimised as you move
 * between the screens of the same case.
 *
 * ## Why it starts open on a desktop and minimised below one
 *
 * The rail is read *while* the main column is read — the age the ranges
 * were resolved from, who referred the patient, whether anything is still
 * owed — rather than looked up afterwards. Below the desktop breakpoint it
 * starts minimised, and that is arithmetic rather than preference: the
 * shell's right sidebar is `flex-none` and never stacks, so 300px of rail
 * beside a 390px viewport leaves 90px of page.
 *
 * `fallback` is consulted only while nothing has been stored. Once the
 * reader has chosen, that is the answer at every width: resizing a window
 * is not a change of mind.
 */
const STORE = collapsedStore("labman.caseContext.collapsed", () => {
  // `matchMedia` is missing in some test environments, and its absence is
  // not a width — treat it as the narrow case, which is the one that cannot
  // afford an open rail.
  if (typeof window.matchMedia !== "function") return true;
  return !window.matchMedia(mediaQuery.desktop).matches;
});

/** The remembered state, and a way to flip it. */
export function useCaseContextCollapsed(): [boolean, () => void] {
  return useCollapsed(STORE);
}
