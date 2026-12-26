import { QueryClient } from "@tanstack/react-query";

/**
 * What the server last said, for every screen that reads (TanStack Query).
 *
 * In memory only: closing the page or signing out ends it. Read it through
 * `useApi`, never from an entry sheet: a value typed over an old one is a
 * conflict.
 *
 * `api-client.ts` stays the only thing that talks to the server, and it already
 * repeats what is safe to repeat and knows when the server is away. So retries
 * are off here, or a lost request would be asked for nine times, and
 * `networkMode` is "always", or a request made offline would wait silently
 * instead of saying so.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      networkMode: "always",
      refetchOnReconnect: false,
      refetchOnWindowFocus: false,
      staleTime: 0,
      gcTime: 5 * 60_000,
    },
  },
});

/** Long enough for the steps of one save, a bill being four, to be one refresh. */
const AFTER_SAVE_MS = 300;
let refresh: ReturnType<typeof setTimeout> | null = null;

/**
 * Something was saved, so nothing kept may be shown again: a balance from before
 * a payment is wrong rather than old.
 *
 * Screens that are closed are forgotten. What is open is asked again, unless the
 * screen that saved has already done so.
 */
export function answersChanged(): void {
  // Asked before the save, so the answer may be from before it too.
  void queryClient.cancelQueries();
  queryClient.removeQueries({ type: "inactive" });
  void queryClient.invalidateQueries({ refetchType: "none" });

  if (refresh !== null) clearTimeout(refresh);
  refresh = setTimeout(() => {
    refresh = null;
    void queryClient.refetchQueries({
      type: "active",
      predicate: ({ state }) => state.isInvalidated && state.fetchStatus === "idle",
    });
  }, AFTER_SAVE_MS);
}

/** Somebody else may be signing in. */
export function forgetAnswers(): void {
  if (refresh !== null) clearTimeout(refresh);
  refresh = null;
  queryClient.clear();
}
