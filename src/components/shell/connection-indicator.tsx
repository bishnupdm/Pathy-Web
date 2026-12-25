"use client";

import { useEffect, useState } from "react";

import { StatusBadge } from "@/components/status-badge";

/**
 * Whether the application can reach anything — docs/DESIGN.md §7, §50,
 * docs/UI_UX.md §13.
 *
 * ## It reports only what it can observe
 *
 * Phase 13 has not happened. There is no service worker, no IndexedDB, no
 * outbox and no sync cursor, so there is nothing to count and nothing to
 * synchronise. The only states knowable in the browser today are **online**
 * and **offline**, and those are the only two rendered.
 *
 * A pending count, a sync progress bar, or a message promising that
 * "changes will sync when you reconnect" would all be fabricated: there is
 * no queue behind them. `docs/PRD.md` §9 forbids exactly that, and §84
 * lists it as an anti-pattern.
 *
 * So, before Phase 13, **offline means the application cannot currently do
 * anything**, and the copy says so rather than implying otherwise.
 *
 * ## What UI-11 adds
 *
 * Distinguishing "the laboratory server is unreachable" from "you are
 * offline" needs `api-client` to tell a network failure from an HTTP error,
 * and the five Phase 13 / 14 states need the outbox. Both belong to UI-11
 * and neither is faked here.
 *
 * It uses the **sync** palette, never the business-status one: "Order:
 * Completed" and "Sync: Synced" must never read as the same kind of fact
 * (docs/DESIGN.md §7).
 */
export function useOnline(): boolean {
  // Optimistic until proven otherwise: `navigator` is absent during the
  // server render, and starting "offline" would flash a false warning on
  // every first paint.
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();

    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  return online;
}

/**
 * The header's badge, and the rail's foot — a dot alone when collapsed.
 *
 * `rail` is for the dark surface, where online is a dot and a quiet word:
 * it is the ordinary state, and its ink is only legible there. Offline
 * keeps the filled badge: the loud treatment is spent on the state that
 * needs somebody to notice it.
 */
export function ConnectionIndicator({ collapsed, rail }: { collapsed?: boolean; rail?: boolean }) {
  const online = useOnline();

  if (collapsed) {
    return (
      <p className="flex h-6 items-center justify-center" title={online ? "Online" : "Offline"}>
        <span
          aria-hidden="true"
          className={"size-2 rounded-pill " + (online ? "bg-sidebar-online" : "bg-warning-fill")}
        />
        <span className="sr-only-label">{online ? "Online" : "Offline"}</span>
      </p>
    );
  }

  if (rail && online) {
    return (
      <p className="flex items-center gap-sm text-caption text-sidebar-ink-muted">
        <span aria-hidden="true" className="size-2 rounded-pill bg-sidebar-online" />
        Online
      </p>
    );
  }

  return (
    <StatusBadge syncTone={online ? "synced" : "offline"} size="sm">
      {online ? "Online" : "Offline"}
    </StatusBadge>
  );
}

/**
 * The full-width strip shown while offline.
 *
 * A strip rather than a toast, because this is not an event that happened
 * once — it is a condition that persists, and §46 reserves toasts for things
 * that have already succeeded.
 */
export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;

  return (
    <div
      role="status"
      className="no-print flex items-center gap-sm bg-sync-offline-bg px-xxl py-sm text-small text-sync-offline-fg"
    >
      <span aria-hidden="true">●</span>
      {/* Pre-Phase-13 wording. It must not promise synchronisation that does
          not exist — see the note at the top of this file. */}
      <span>You are offline. The application needs a connection to continue.</span>
    </div>
  );
}
