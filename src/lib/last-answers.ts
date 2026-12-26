import type { ApiResult } from "./api-client";

/**
 * What the server last said, so a screen opened again shows something at once
 * and is corrected when the new answer arrives.
 *
 * In memory only: closing the page or signing out ends it. Anything saved
 * empties it, because a balance from before a payment is wrong rather than old.
 * Entry sheets do not read it: a value typed over an old one is a conflict.
 */
const answers = new Map<string, { result: ApiResult<unknown>; at: number }>();
const MOST = 80;
const FRESH_MS = 5 * 60_000;

export type Query = Record<string, string | number | undefined>;

const keyOf = (path: string, query: Query = {}): string =>
  `${path}?${Object.entries(query)
    .filter(([, value]) => value !== undefined && value !== "")
    .map(([key, value]) => `${key}=${String(value)}`)
    .sort()
    .join("&")}`;

export function remember(path: string, query: Query | undefined, result: ApiResult<unknown>): void {
  const key = keyOf(path, query);
  answers.delete(key);
  answers.set(key, { result, at: Date.now() });
  const [oldest] = answers.keys();
  if (answers.size > MOST && oldest !== undefined) answers.delete(oldest);
}

export function recall<T>(path: string, query?: Query): ApiResult<T> | undefined {
  const kept = answers.get(keyOf(path, query));
  return kept && Date.now() - kept.at < FRESH_MS ? (kept.result as ApiResult<T>) : undefined;
}

export const recallData = <T>(path: string, query?: Query): T | undefined =>
  recall<T>(path, query)?.data;

export const forgetAnswers = (): void => answers.clear();
