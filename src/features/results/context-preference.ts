"use client";

import { collapsedStore, useCollapsed } from "@/lib/collapsed-preference";
import { mediaQuery } from "@/styles/breakpoints";

/**
 * Whether the result sheet's context rail is minimised, remembered per
 * browser — docs/UI_IMPLEMENTATION_PLAN.md §Z.2.
 *
 * ## Why it starts open on a desktop and minimised below one
 *
 * The bill's rail starts minimised because a cashier asks its questions
 * *sometimes* (`features/billing/context-preference.ts`). This one is the
 * opposite case: the age and sex it states are what the reference range in
 * the next column was resolved from, so they are read *while* the values
 * are typed rather than looked up afterwards. A rail that had to be opened
 * before it could be useful would hide the thing it was added to show.
 *
 * Below the desktop breakpoint it starts minimised all the same, and that
 * is not a preference — it is arithmetic. The shell's right sidebar is
 * `flex-none` and never stacks, so 300px of rail beside a 390px viewport
 * leaves 90px of sheet. Minimised it is a 56px strip of labelled tiles,
 * which is a rail somebody can open when they want it rather than one that
 * has eaten the screen.
 *
 * ## The viewport decides the default, never the state
 *
 * `fallback` is consulted only while nothing has been stored. Once the
 * reader has opened or minimised it, that is the answer at every width:
 * resizing a window is not a change of mind, and a rail that reverted
 * because somebody docked a laptop would be a rail nobody could rely on.
 */
const STORE = collapsedStore("labman.results.contextCollapsed", () => {
  // `matchMedia` is missing in some test environments, and its absence is
  // not a width — treat it as the narrow case, which is the one that cannot
  // afford an open rail.
  if (typeof window.matchMedia !== "function") return true;
  return !window.matchMedia(mediaQuery.desktop).matches;
});

/** The remembered state, and a way to flip it. */
export function useSheetContextCollapsed(): [boolean, () => void] {
  return useCollapsed(STORE);
}
