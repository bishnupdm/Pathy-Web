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

/**
 * How long answers are taking.
 *
 * Kept apart from `Connection`: a slow server still saves, so nothing may be
 * held back because of this.
 */
const SLOW_MS = 5_000;
const QUICK_MS = 1_500;
const FORGET_SLOW_MS = 10_000;
const SETTLE_MS = 1_000;

let waiting = 0;
let slow = false;
let settled = false;
let idle: ReturnType<typeof setTimeout> | null = null;

/** Call what it returns when the request ends, saying whether it was answered. */
export function requestStarted(): (answered: boolean) => void {
  const at = Date.now();
  waiting += 1;
  if (idle !== null) clearTimeout(idle);
  idle = null;
  const late = setTimeout(() => {
    slow = true;
    changed();
  }, SLOW_MS);
  changed();

  return (answered) => {
    clearTimeout(late);
    waiting -= 1;
    if (answered && Date.now() - at < QUICK_MS) slow = false;
    if (waiting === 0) becomeIdle();
    changed();
  };
}

function becomeIdle(): void {
  idle = setTimeout(
    () => {
      settled = true;
      slow = false;
      changed();
    },
    slow ? FORGET_SLOW_MS : SETTLE_MS,
  );
}

const no = () => false;

/** Something has been asked and not answered yet. */
export const useWaiting = (): boolean => useSyncExternalStore(subscribe, () => waiting > 0, no);

export const useSlow = (): boolean => useSyncExternalStore(subscribe, () => slow, no);

/** The first page has its data, so there is room to fetch what may come next. */
export const useSettled = (): boolean =>
  useSyncExternalStore(subscribe, () => settled && !savingData(), no);

/** Set by the person, in the browser or the phone. */
const savingData = (): boolean =>
  (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;
