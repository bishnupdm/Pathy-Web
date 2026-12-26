"use client";

import { useApi } from "./use-api";

/**
 * One part of a page that loads on its own.
 *
 * `failed` and `ready` are told apart because an empty answer and no answer
 * call for different things: a case whose bill could not be read is not a
 * case with no bill.
 */
export type Part<T> =
  { state: "off" | "loading" | "failed"; data: null } | { state: "ready"; data: T };

/** `path` is null for a caller who may not read it, and nothing is asked. */
export function usePart<T>(path: string | null): [Part<T>, () => void] {
  const { data, error, reload } = useApi<T>(path);

  if (path === null) return [{ state: "off", data: null }, reload];
  if (error !== null) return [{ state: "failed", data: null }, reload];
  // The last answer stays up while it is asked again.
  return [data === undefined ? { state: "loading", data: null } : { state: "ready", data }, reload];
}
