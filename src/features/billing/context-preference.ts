"use client";

import { useCallback, useSyncExternalStore } from "react";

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
 * ## `useSyncExternalStore`, not an effect
 *
 * The server has no `localStorage`, so `getServerSnapshot` returns the
 * default and the first paint always agrees with the markup. An effect that
 * called `setState` instead would render the rail open and then shut it in
 * front of the reader.
 */

/** Minimised. The rail opens because somebody asked it to. */
const DEFAULT_COLLAPSED = true;

const STORAGE_KEY = "labman.bill.contextCollapsed";

function read(): boolean {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === null ? DEFAULT_COLLAPSED : stored === "1";
  } catch {
    return DEFAULT_COLLAPSED;
  }
}

/** The last value read, so `getSnapshot` is stable and cheap. */
let cached: boolean | null = null;

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  // Another tab toggling it fires `storage` here, as it does for the page
  // size: two bills open on one machine should agree about that machine.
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

function getSnapshot(): boolean {
  cached ??= read();
  return cached;
}

function getServerSnapshot(): boolean {
  return DEFAULT_COLLAPSED;
}

/** The remembered state, and a way to flip it. */
export function useBillContextCollapsed(): [boolean, () => void] {
  const collapsed = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const toggle = useCallback(() => {
    const next = !(cached ?? read());
    cached = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    } catch {
      // It still applies to this page; it simply will not be remembered.
    }
    for (const listener of listeners) listener();
  }, []);

  return [collapsed, toggle];
}
