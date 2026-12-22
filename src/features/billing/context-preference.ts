"use client";

import { collapsedStore, useCollapsed } from "@/lib/collapsed-preference";

/**
 * Whether the bill's context rail is minimised, remembered per browser.
 *
 * ## Why it is minimised by default
 *
 * The rail answers questions a cashier asks *sometimes* — is this the right
 * person, who sent them, do they owe anything else, is the report ready —
 * while the questions they ask *every time* are the balance and what to
 * print. Four open panels beside those pushed the operational column
 * narrower at every width for a reader who, most visits, never looks right.
 * Minimised, the four are still one click away and still **named**, which is
 * the difference between a closed drawer and a hidden feature.
 *
 * It is a per-browser preference for the same reason the page size is one
 * (`print-preference.ts` carries the full argument, which is not repeated
 * here): it describes the machine at this counter, every access to
 * `localStorage` is guarded because the accessor itself throws in a private
 * window, and it is a display preference the page renders perfectly well
 * without.
 *
 * ## The mechanism is shared; the policy is not
 *
 * The store, the `storage` listener and the guarded reads live in
 * `lib/collapsed-preference.ts`, because the result sheets' rail needs the
 * same machinery (§Z.2). What stays here is the only thing that is a
 * decision rather than a mechanism: this rail starts **minimised**, where
 * the result sheets' starts open on a desktop, and the two defaults are
 * different because the questions behind them are asked at different
 * frequencies.
 */

/** Minimised. The rail opens because somebody asked it to. */
const STORE = collapsedStore("labman.bill.contextCollapsed", () => true);

/** The remembered state, and a way to flip it. */
export function useBillContextCollapsed(): [boolean, () => void] {
  return useCollapsed(STORE);
}
