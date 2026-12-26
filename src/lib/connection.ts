import { useSyncExternalStore } from "react";

/**
 * Whether the laboratory's server can be reached (docs/UI_UX.md §13.2).
 *
 * `navigator.onLine` only says a network cable or Wi-Fi is connected. A
 * computer on Wi-Fi with no internet behind it reports itself online, so the
 * real answer comes from requests: one that gets any reply at all, even an
 * error, proves the server is there, and one that gets none proves it is not.
 *
 * Nothing is asked while all is well. After a request goes unanswered the
 * server is asked again, slower each time, until it replies.
 */
export type Connection = "online" | "offline" | "unreachable";

const FIRST_RETRY_MS = 3_000;
const LONGEST_RETRY_MS = 30_000;

let reachable = true;
let timer: ReturnType<typeof setTimeout> | null = null;
let wait = FIRST_RETRY_MS;
const listeners = new Set<() => void>();
/** How to ask the server whether it is well. `api-client` knows its address. */
let isWell: () => Promise<boolean> = () => Promise.resolve(false);

export function setHealthCheck(check: () => Promise<boolean>): void {
  isWell = check;
}

const deviceOnline = (): boolean => typeof navigator === "undefined" || navigator.onLine;

export function connection(): Connection {
  if (!deviceOnline()) return "offline";
  return reachable ? "online" : "unreachable";
}

function changed(): void {
  for (const listener of listeners) listener();
}

/** The server replied, whatever it said. */
export function serverAnswered(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  wait = FIRST_RETRY_MS;
  if (reachable) return;
  reachable = true;
  changed();
}

/** A request got no reply. */
export function serverSilent(): void {
  if (reachable) {
    reachable = false;
    changed();
  }
  timer ??= setTimeout(() => void ask(), wait);
}

async function ask(): Promise<void> {
  timer = null;
  wait = Math.min(wait * 2, LONGEST_RETRY_MS);
  if (await isWell().catch(() => false)) serverAnswered();
  else serverSilent();
}

/** The network is back, so there is no reason to sit out the wait. */
function onDeviceOnline(): void {
  if (!reachable) {
    if (timer !== null) clearTimeout(timer);
    wait = FIRST_RETRY_MS;
    void ask();
  }
  changed();
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    window.addEventListener("online", onDeviceOnline);
    window.addEventListener("offline", changed);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener("online", onDeviceOnline);
      window.removeEventListener("offline", changed);
    }
  };
}

/** Online until shown otherwise, so the first paint never flashes a warning. */
export const useConnection = (): Connection =>
  useSyncExternalStore(subscribe, connection, () => "online");
