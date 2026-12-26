"use client";

import { useSyncExternalStore } from "react";

function watchHash(notify: () => void): () => void {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

/**
 * The token in an emailed link: null until the page is alive, empty when the
 * link was cut short. It is after the `#`, so it is never sent in a URL.
 */
export function useLinkToken(): string | null {
  return useSyncExternalStore(
    watchHash,
    () => window.location.hash.slice(1),
    () => null,
  );
}
