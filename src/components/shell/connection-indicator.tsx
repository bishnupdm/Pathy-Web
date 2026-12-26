"use client";

import { useConnection, useSlow, useWaiting } from "@/lib/connection";
import type { Connection } from "@/lib/connection";
import { StatusBadge } from "@/components/status-badge";

/**
 * Whether the application can reach anything — docs/DESIGN.md §7, §50,
 * docs/UI_UX.md §13.
 *
 * It reports only what it can observe: online, offline, or a server that does
 * not answer (`lib/connection.ts`). Nothing is stored for later yet, so there
 * is nothing to count and nothing to promise (docs/OFFLINE_PLAN.md).
 *
 * It uses the **sync** palette, never the business-status one: "Order:
 * Completed" and "Sync: Synced" must never read as the same kind of fact
 * (docs/DESIGN.md §7).
 */
const LABEL: Record<Connection, string> = {
  online: "Online",
  offline: "Offline",
  unreachable: "Server unreachable",
};

/**
 * The header's badge, and the rail's foot — a dot alone when collapsed.
 *
 * `rail` is for the dark surface, where online is a dot and a quiet word:
 * it is the ordinary state, and its ink is only legible there. Offline
 * keeps the filled badge: the loud treatment is spent on the state that
 * needs somebody to notice it.
 */
export function ConnectionIndicator({ collapsed, rail }: { collapsed?: boolean; rail?: boolean }) {
  const state = useConnection();
  const slow = useSlow() && state === "online";
  const online = state === "online" && !slow;
  const label = slow ? "Slow connection" : LABEL[state];

  if (collapsed) {
    return (
      <p className="flex h-6 items-center justify-center" title={label}>
        <span
          aria-hidden="true"
          className={"size-2 rounded-pill " + (online ? "bg-sidebar-online" : "bg-warning-fill")}
        />
        <span className="sr-only-label">{label}</span>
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
      {label}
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
  const state = useConnection();
  const slow = useSlow();
  if (state === "online" && !slow) return null;

  return (
    <div
      role="status"
      className="no-print flex items-center gap-sm bg-sync-offline-bg px-xxl py-sm text-small text-sync-offline-fg"
    >
      <span aria-hidden="true">●</span>
      <span>
        {state === "online"
          ? "Slow connection. Pages may take longer to load. You can keep working."
          : state === "offline"
            ? "You are offline. Nothing can be saved until the internet is back."
            : "Cannot reach the server. Nothing can be saved until it answers. Trying again…"}
      </span>
    </div>
  );
}

/**
 * A thin line under the header while something is being fetched.
 *
 * Rows and figures from a moment ago may be on the screen, so this is what says
 * newer ones are coming. The delay in `globals.css` keeps it out of sight on an
 * ordinary connection. Hidden from screen readers: each page announces its own
 * loading.
 */
export function WaitingBar() {
  return useWaiting() ? <div aria-hidden="true" className="waiting-bar no-print" /> : null;
}
