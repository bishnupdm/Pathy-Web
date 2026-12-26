"use client";

import { useCallback, useEffect, useState } from "react";

import { apiData } from "./api-client";
import { recallData } from "./last-answers";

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
  const [answer, setAnswer] = useState<{ path: string; part: Part<T> } | null>(null);
  const [token, setToken] = useState(0);
  const reload = useCallback(() => setToken((current) => current + 1), []);

  useEffect(() => {
    if (path === null) return;
    const controller = new AbortController();
    apiData<T>(path, { signal: controller.signal }).then(
      (data) => {
        if (!controller.signal.aborted) setAnswer({ path, part: { state: "ready", data } });
      },
      () => {
        if (!controller.signal.aborted) setAnswer({ path, part: { state: "failed", data: null } });
      },
    );
    return () => controller.abort();
  }, [path, token]);

  if (path === null) return [{ state: "off", data: null }, reload];
  // The last answer stays up while it is asked again.
  if (answer?.path === path) return [answer.part, reload];
  const data = recallData<T>(path);
  return [data === undefined ? { state: "loading", data: null } : { state: "ready", data }, reload];
}
