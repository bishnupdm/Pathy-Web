"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * What the printer at this counter is loaded with
 * (docs/UI_IMPLEMENTATION_PLAN.md §T.5).
 *
 * ## Why this lives in the browser
 *
 * The stock in the tray is a property of **the machine in front of the
 * cashier**, not of the laboratory, the branch or the invoice. Two desks in
 * one branch routinely have different paper, so a per-branch setting would
 * be wrong for one of them and a per-user one would follow a cashier to a
 * machine it does not describe. The browser is the only scope that is
 * actually the printer's.
 *
 * `localStorage`, not IndexedDB — and that is not a contradiction of
 * `AGENTS.md`'s rule. That rule is about the **offline database**: the
 * records a laboratory works from while disconnected are Phase 13's
 * problem and IndexedDB's. This is a two-value display preference that the
 * page can render perfectly well without.
 *
 * It is also not a secret. The access token stays in a module variable
 * because anything script can read, injected script can read; a page size
 * is of no interest to anyone.
 *
 * ## Every access is guarded
 *
 * A private window, cleared site data or a browser configured to block
 * storage makes the accessor itself throw, so both reads and writes are
 * wrapped and the default stands when either fails. A print preference is
 * never worth a blank screen.
 *
 * ## Portrait only
 *
 * A bill in landscape is not something anybody asks for, and an
 * orientation control nobody turns makes a screen look configurable rather
 * than being configurable (§P's honesty rule, applied to a setting).
 */

export const BILL_PAGE_SIZES = ["A5", "A4"] as const;
export type BillPageSize = (typeof BILL_PAGE_SIZES)[number];

/** The stock the layout is designed around. */
const DEFAULT_PAGE_SIZE: BillPageSize = "A5";

const STORAGE_KEY = "labman.bill.pageSize";

function isPageSize(value: unknown): value is BillPageSize {
  return value === "A5" || value === "A4";
}

function read(): BillPageSize {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isPageSize(stored) ? stored : DEFAULT_PAGE_SIZE;
  } catch {
    return DEFAULT_PAGE_SIZE;
  }
}

/**
 * The last value read, so `getSnapshot` is cheap and stable.
 *
 * `useSyncExternalStore` calls the snapshot on every render pass and
 * compares with `Object.is`. A `BillPageSize` is a string, so an uncached
 * read would still compare equal — but it would also touch `localStorage`
 * on every pass, which is a synchronous call into the browser's storage
 * for a value that changes when somebody picks a menu item.
 */
let cached: BillPageSize | null = null;

/** Subscribers in this tab, so one menu updates every component reading it. */
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  // Another tab changing it fires `storage` here. Two bills open on one
  // machine should agree about what that machine's printer holds.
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

function getSnapshot(): BillPageSize {
  cached ??= read();
  return cached;
}

/**
 * What the server renders with.
 *
 * The default, always — there is no `localStorage` on the server, and a
 * snapshot that guessed would make the first paint disagree with the
 * server's and produce a hydration mismatch on a screen whose whole job is
 * to look like a printed page.
 */
function getServerSnapshot(): BillPageSize {
  return DEFAULT_PAGE_SIZE;
}

/**
 * The remembered page size, and a way to change it.
 *
 * `useSyncExternalStore` rather than an effect that calls `setState`:
 * `localStorage` is an external store, this is the API React provides for
 * reading one, and it is the only one that gets the server snapshot right
 * without a cascading render.
 */
export function useBillPageSize(): [BillPageSize, (next: BillPageSize) => void] {
  const pageSize = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const choose = useCallback((next: BillPageSize) => {
    cached = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // The choice still applies to this page; it simply will not be
      // remembered. Not worth telling anybody about.
    }
    emit();
  }, []);

  return [pageSize, choose];
}
