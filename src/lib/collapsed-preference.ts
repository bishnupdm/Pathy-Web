"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Whether a context sidebar is minimised, remembered per browser.
 *
 * ## Why this is a store and a hook rather than one hook per screen
 *
 * The bill screen wrote this first (`features/billing/context-preference.ts`,
 * docs/UI_IMPLEMENTATION_PLAN.md §T.8) and the result sheets needed exactly
 * the same thing with a different key and a different default. The parts
 * that could drift are the parts that matter — reading `localStorage`
 * through a `try`, answering a `storage` event from another tab, and
 * never calling `setState` from an effect — so they live here once and the
 * screen supplies only what is genuinely its own: the key, and what to do
 * when nothing has been stored yet.
 *
 * ## `useSyncExternalStore`, not an effect
 *
 * The server has no `localStorage`, so `getServerSnapshot` returns the
 * conservative value and the first paint always agrees with the markup. An
 * effect that called `setState` instead would render the rail in one state
 * and then flip it in front of the reader.
 *
 * ## Every access is guarded
 *
 * In a private window the accessor itself throws, not merely the read. A
 * display preference the page renders perfectly well without must never be
 * the reason a screen fails to paint — so a throw means "not remembered",
 * on the way in and on the way out.
 */

export interface CollapsedStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => boolean;
  getServerSnapshot: () => boolean;
  toggle: () => void;
}

/**
 * One remembered flag, under `key`.
 *
 * `fallback` answers "nothing has been stored yet" and is called in the
 * browser only, so it may read the viewport. It is **not** consulted once
 * the reader has made a choice: a preference describes the machine at this
 * counter, and resizing a window is not a change of mind.
 */
export function collapsedStore(key: string, fallback: () => boolean): CollapsedStore {
  /** The last value read, so `getSnapshot` is stable and cheap. */
  let cached: boolean | null = null;
  const listeners = new Set<() => void>();

  function read(): boolean {
    try {
      const stored = window.localStorage.getItem(key);
      return stored === null ? fallback() : stored === "1";
    } catch {
      return fallback();
    }
  }

  function announce() {
    for (const listener of listeners) listener();
  }

  return {
    subscribe(listener) {
      listeners.add(listener);

      // Another tab toggling it fires `storage` here: two of these screens
      // open on one machine should agree about that machine.
      const onStorage = (event: StorageEvent) => {
        if (event.key !== null && event.key !== key) return;
        cached = null;
        listener();
      };
      window.addEventListener("storage", onStorage);

      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", onStorage);
      };
    },

    getSnapshot() {
      cached ??= read();
      return cached;
    },

    /**
     * Minimised, on the server.
     *
     * There is no viewport to measure and no storage to read, and a rail
     * that hydrates open on a phone would cover the screen it is beside.
     * The client's first snapshot corrects it; on these screens the rail is
     * not painted until the sheet has loaded, which is after hydration.
     */
    getServerSnapshot() {
      return true;
    },

    toggle() {
      const next = !(cached ?? read());
      cached = next;

      try {
        window.localStorage.setItem(key, next ? "1" : "0");
      } catch {
        // It still applies to this page; it simply will not be remembered.
      }

      announce();
    },
  };
}

/** The remembered state of one store, and a way to flip it. */
export function useCollapsed(store: CollapsedStore): [boolean, () => void] {
  const collapsed = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot,
  );

  const toggle = useCallback(() => {
    store.toggle();
  }, [store]);

  return [collapsed, toggle];
}
